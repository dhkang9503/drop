package com.dhkang9503.drop;

import android.app.Activity;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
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
import com.google.android.ump.ConsentForm;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;

final class DropBanner {
    private final Activity activity;
    private final FrameLayout root;
    private final ConnectivityManager connectivity;
    private final ConsentInformation consent;
    private final Runnable changed;
    private final Runnable opened;
    private final Runnable connectivityChanged;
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
    private boolean foreground;
    private boolean show;
    private boolean consentScreen;
    private boolean adFree;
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

    DropBanner(Activity activity, Runnable changed, Runnable opened, Runnable connectivityChanged) {
        this.activity = activity;
        this.changed = changed;
        this.opened = opened;
        this.connectivityChanged = connectivityChanged;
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
        } catch (RuntimeException ignored) { /* Recheck the active network when the Activity resumes. */ }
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

    void setAdFree(boolean value) {
        if (adFree == value) return;
        adFree = value;
        if (adFree) destroyView();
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
        UserMessagingPlatform.showPrivacyOptionsForm(activity, error -> {
            if (closed) return;
            privacyShowing = false;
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
            boolean available = isOnline();
            if (available && !online) {
                retryConsent();
                if (retryAfterReconnect) destroyView();
            }
            online = available;
            NetworkCapabilities active = capabilities();
            boolean validatedNow = active != null && active.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
            if (validated != validatedNow) {
                validated = validatedNow;
                if (foreground) connectivityChanged.run();
            }
            update();
        });
    }

    private void retryConsent() {
        if (consentFailed) consentUpdated = false;
        formFailed = false;
    }

    private void update() {
        if (closed || !foreground) return;
        if (online && (consentScreen || show) && !adFree) {
            requestConsent();
            presentRequiredConsent();
        }
        Insets safe = safeInsets();
        int width = AdSize.BANNER.getWidthInPixels(activity);
        boolean visible = show && !adFree && !privacyShowing && online && consent.canRequestAds() &&
            root.getWidth() - safe.left - safe.right >= width;
        if (!visible) { hide(); return; }
        if (!initialized) {
            if (!initializing) {
                initializing = true;
                new Thread(() -> MobileAds.initialize(activity.getApplicationContext(), status -> activity.runOnUiThread(() -> {
                    if (closed) return;
                    initialized = true;
                    initializing = false;
                    update();
                })), "drop-mobile-ads").start();
            }
            return;
        }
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

    private void requestConsent() {
        if (updatingConsent || consentUpdated) return;
        updatingConsent = true;
        consent.requestConsentInfoUpdate(activity, new ConsentRequestParameters.Builder().build(), () -> {
            if (closed) return;
            updatingConsent = false;
            consentUpdated = true;
            consentFailed = false;
            changed.run();
            update();
        }, error -> {
            if (closed) return;
            updatingConsent = false;
            // Wait for a later foreground session or an actual reconnect.
            consentUpdated = true;
            consentFailed = true;
            changed.run();
        });
    }

    private void presentRequiredConsent() {
        if (!consentScreen || privacyShowing || loadingForm || formFailed ||
            consent.getConsentStatus() != ConsentInformation.ConsentStatus.REQUIRED || !consent.isConsentFormAvailable()) return;
        if (waitingForm == null) {
            loadingForm = true;
            UserMessagingPlatform.loadConsentForm(activity, form -> {
                if (closed) return;
                waitingForm = form;
                loadingForm = false;
                update();
            }, error -> {
                if (closed) return;
                loadingForm = false;
                formFailed = true;
                changed.run();
            });
            return;
        }
        var form = waitingForm;
        waitingForm = null;
        privacyShowing = true;
        hide();
        form.show(activity, error -> {
            if (closed) return;
            privacyShowing = false;
            if (error != null) formFailed = true;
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
                retryAfterReconnect = false;
                changed.run();
            }
            @Override public void onAdFailedToLoad(LoadAdError error) {
                if (ad != banner) return;
                loaded = false;
                retryAfterReconnect = error.getCode() == AdRequest.ERROR_CODE_NETWORK_ERROR;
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
