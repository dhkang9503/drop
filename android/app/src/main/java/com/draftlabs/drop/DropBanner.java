package com.draftlabs.drop;

import android.app.Activity;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.google.android.gms.ads.AdListener;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.initialization.AdapterStatus;
import com.google.android.ump.ConsentForm;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;

final class DropBanner {
    private static final String TAG = "DropAds";
    private final Activity activity;
    private final FrameLayout root;
    private final ConnectivityManager connectivity;
    private final ConsentInformation consent;
    private final Runnable changed;
    private final Runnable opened;
    private final View.OnLayoutChangeListener resized = (v, l, t, r, b, ol, ot, or, ob) -> update();
    private final ConnectivityManager.NetworkCallback networkCallback = new ConnectivityManager.NetworkCallback() {
        @Override public void onAvailable(Network network) { networkChanged(); }
        @Override public void onLost(Network network) { networkChanged(); }
        @Override public void onCapabilitiesChanged(Network network, NetworkCapabilities capabilities) { networkChanged(); }
    };
    private AdView ad;
    private ConsentForm waitingForm;
    private boolean registered;
    private boolean online;
    private boolean validated;
    private boolean networkReported;
    private String lastBannerState;
    private boolean foreground;
    private boolean show;
    private boolean consentScreen;
    private boolean closed;
    private boolean updatingConsent;
    private boolean consentUpdated;
    private boolean consentFailed;
    private boolean loadingForm;
    private boolean formFailed;
    private boolean privacyShowing;
    private boolean initializing;
    private boolean initialized;
    private boolean receiving;
    private boolean loaded;
    private boolean retryAfterReconnect;

    DropBanner(Activity activity, Runnable changed, Runnable opened) {
        this.activity = activity;
        this.changed = changed;
        this.opened = opened;
        root = activity.findViewById(android.R.id.content);
        // Android keeps each gesture with the sibling that handled DOWN, even with a second pointer.
        root.setMotionEventSplittingEnabled(false);
        root.addOnLayoutChangeListener(resized);
        connectivity = activity.getSystemService(ConnectivityManager.class);
        consent = UserMessagingPlatform.getConsentInformation(activity);
        online = isOnline();
        try {
            connectivity.registerDefaultNetworkCallback(networkCallback);
            registered = true;
        } catch (RuntimeException ignored) {
            Log.w(TAG, "Network monitor unavailable; checking again when resumed");
        }
    }

    boolean needsPrivacyOptions() {
        return consent.getPrivacyOptionsRequirementStatus() == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
    }

    boolean loaded() { return loaded; }

    void screen(boolean showBanner, boolean canPresentConsent) {
        show = showBanner;
        consentScreen = canPresentConsent;
        update();
    }

    void resume() {
        foreground = true;
        retryConsent();
        networkChanged();
    }

    void pause() {
        foreground = false;
        hide();
    }

    void privacy() {
        if (!foreground || privacyShowing || !needsPrivacyOptions()) return;
        privacyShowing = true;
        hide();
        Log.i(TAG, "UMP privacy options opening");
        UserMessagingPlatform.showPrivacyOptionsForm(activity, error -> {
            if (closed) return;
            privacyShowing = false;
            if (error == null) Log.i(TAG, "UMP privacy options closed; canRequestAds=" + consent.canRequestAds());
            else Log.w(TAG, "UMP privacy options failed code=" + error.getErrorCode());
            if (!consent.canRequestAds()) destroyView();
            changed.run();
            update();
        });
    }

    private NetworkCapabilities capabilities() {
        Network network = connectivity == null ? null : connectivity.getActiveNetwork();
        return network == null ? null : connectivity.getNetworkCapabilities(network);
    }

    private boolean isOnline() {
        NetworkCapabilities active = capabilities();
        return active != null && active.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    private void networkChanged() {
        activity.runOnUiThread(() -> {
            if (closed) return;
            NetworkCapabilities active = capabilities();
            boolean available = active != null && active.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
            boolean validatedNow = active != null && active.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
            if (!networkReported || online != available || validated != validatedNow) {
                Log.i(TAG, "Network internet=" + available + " validated=" + validatedNow);
                networkReported = true;
            }
            if (available && !online) {
                retryConsent();
                if (retryAfterReconnect) {
                    Log.i(TAG, "Banner retry on reconnect");
                    destroyView();
                }
            }
            online = available;
            validated = validatedNow;
            update();
        });
    }

    private void retryConsent() {
        if (consentFailed) consentUpdated = false;
        formFailed = false;
    }

    private void update() {
        if (closed || !foreground) return;
        if (online && (consentScreen || show)) {
            requestConsent();
            presentRequiredConsent();
        }
        Insets safe = safeInsets();
        int width = AdSize.BANNER.getWidthInPixels(activity);
        String blocked = bannerBlockReason(root.getWidth() - safe.left - safe.right, width);
        if (blocked != null) {
            reportBannerState(blocked);
            hide();
            return;
        }
        if (!initialized) {
            reportBannerState("waiting for SDK initialization");
            if (!initializing) {
                initializing = true;
                Log.i(TAG, "Mobile Ads initialization started");
                new Thread(() -> MobileAds.initialize(activity.getApplicationContext(), status -> activity.runOnUiThread(() -> {
                    if (closed) return;
                    var adapters = status.getAdapterStatusMap().values();
                    long ready = adapters.stream().filter(adapter ->
                        adapter.getInitializationState() == AdapterStatus.State.READY).count();
                    Log.i(TAG, "Mobile Ads initialization finished; readyAdapters=" + ready + "/" + adapters.size());
                    initialized = true;
                    initializing = false;
                    update();
                })), "drop-mobile-ads").start();
            }
            return;
        }
        reportBannerState("eligible");
        if (ad == null) attach(width, safe);
        var layout = (FrameLayout.LayoutParams) ad.getLayoutParams();
        if (layout.bottomMargin != safe.bottom || layout.leftMargin != safe.left || layout.rightMargin != safe.right) {
            position(layout, safe);
            ad.setLayoutParams(layout);
        }
        if (!receiving) {
            receiving = true;
            ad.setVisibility(View.VISIBLE);
            ad.resume();
        }
    }

    private String bannerBlockReason(int availableWidth, int requiredWidth) {
        if (!show) return "hidden on this screen";
        if (!online) return "offline";
        if (privacyShowing) return "privacy form open";
        if (!consent.canRequestAds()) return "UMP canRequestAds=false";
        if (availableWidth < requiredWidth) return "insufficient width for 320dp banner";
        return null;
    }

    private void reportBannerState(String state) {
        if (state.equals(lastBannerState)) return;
        lastBannerState = state;
        Log.i(TAG, "Banner state=" + state);
    }

    private void requestConsent() {
        if (updatingConsent || consentUpdated) return;
        updatingConsent = true;
        Log.i(TAG, "UMP update started");
        consent.requestConsentInfoUpdate(activity, new ConsentRequestParameters.Builder().build(), () -> {
            if (closed) return;
            updatingConsent = false;
            consentUpdated = true;
            consentFailed = false;
            Log.i(TAG, "UMP update completed; canRequestAds=" + consent.canRequestAds()
                + " formAvailable=" + consent.isConsentFormAvailable());
            changed.run();
            update();
        }, error -> {
            if (closed) return;
            updatingConsent = false;
            // Wait for a later foreground session or an actual reconnect.
            consentUpdated = true;
            consentFailed = true;
            Log.w(TAG, "UMP update failed code=" + error.getErrorCode() + " canRequestAds=" + consent.canRequestAds());
            changed.run();
        });
    }

    private void presentRequiredConsent() {
        if (!consentScreen || privacyShowing || loadingForm || formFailed ||
            consent.getConsentStatus() != ConsentInformation.ConsentStatus.REQUIRED || !consent.isConsentFormAvailable()) return;
        if (waitingForm == null) {
            loadingForm = true;
            Log.i(TAG, "UMP required form loading");
            UserMessagingPlatform.loadConsentForm(activity, form -> {
                if (closed) return;
                waitingForm = form;
                loadingForm = false;
                update();
            }, error -> {
                if (closed) return;
                loadingForm = false;
                formFailed = true;
                Log.w(TAG, "UMP required form load failed code=" + error.getErrorCode());
                changed.run();
            });
            return;
        }
        var form = waitingForm;
        waitingForm = null;
        privacyShowing = true;
        hide();
        Log.i(TAG, "UMP required form opening");
        form.show(activity, error -> {
            if (closed) return;
            privacyShowing = false;
            if (error == null) Log.i(TAG, "UMP required form closed; canRequestAds=" + consent.canRequestAds());
            else {
                formFailed = true;
                Log.w(TAG, "UMP required form failed code=" + error.getErrorCode());
            }
            if (!consent.canRequestAds()) destroyView();
            changed.run();
            update();
        });
    }

    private void attach(int width, Insets safe) {
        var banner = new AdView(activity);
        ad = banner;
        banner.setAdSize(AdSize.BANNER);
        banner.setAdUnitId(BuildConfig.BANNER_UNIT);
        banner.setAdListener(new AdListener() {
            @Override public void onAdLoaded() {
                if (ad != banner) return;
                loaded = true;
                Log.i(TAG, "Banner loaded");
                retryAfterReconnect = false;
                changed.run();
            }
            @Override public void onAdFailedToLoad(LoadAdError error) {
                if (ad != banner) return;
                loaded = false;
                retryAfterReconnect = error.getCode() == AdRequest.ERROR_CODE_NETWORK_ERROR;
                // SDK error messages, causes and response details can contain identifiers.
                String domain = MobileAds.ERROR_DOMAIN.equals(error.getDomain()) ? "google-mobile-ads" : "other";
                Log.w(TAG, "Banner load failed domain=" + domain + " code=" + error.getCode()
                    + " responseInfoAvailable=" + (error.getResponseInfo() != null)
                    + " retryOnReconnect=" + retryAfterReconnect);
                changed.run();
            }
            @Override public void onAdOpened() {
                if (ad == banner) opened.run();
            }
        });
        var layout = new FrameLayout.LayoutParams(width, AdSize.BANNER.getHeightInPixels(activity),
            Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        position(layout, safe);
        root.addView(banner, layout);
        receiving = true;
        Log.i(TAG, "Banner request started size=320x50dp");
        banner.loadAd(new AdRequest.Builder().build());
    }

    private static void position(FrameLayout.LayoutParams layout, Insets safe) {
        layout.bottomMargin = safe.bottom;
        layout.leftMargin = safe.left;
        layout.rightMargin = safe.right;
    }

    private Insets safeInsets() {
        var insets = ViewCompat.getRootWindowInsets(root);
        return insets == null ? Insets.NONE : insets.getInsetsIgnoringVisibility(
            WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
    }

    private void hide() {
        if (ad == null || !receiving) return;
        receiving = false;
        ad.setVisibility(View.GONE);
        ad.pause();
    }

    private void destroyView() {
        if (ad == null) return;
        var old = ad;
        ad = null;
        receiving = loaded = retryAfterReconnect = false;
        old.setAdListener(null);
        root.removeView(old);
        old.destroy();
    }

    void close() {
        closed = true;
        root.removeOnLayoutChangeListener(resized);
        if (registered) connectivity.unregisterNetworkCallback(networkCallback);
        destroyView();
    }
}
