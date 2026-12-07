package com.draftlabs.drop;

import androidx.lifecycle.Lifecycle;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "DropAds")
public final class DropAdsPlugin extends Plugin {
    private DropBanner banner;

    @Override public void load() {
        getActivity().runOnUiThread(() -> {
            // Old versions stored receipts in dedicated preferences, separate from game data and consent.
            getActivity().deleteSharedPreferences("drop.billing.v1");
            getActivity().deleteSharedPreferences("drop.billing.mock");
            banner = new DropBanner(getActivity(), this::changed, () -> notifyListeners("adOpened", new JSObject()));
            if (getActivity().getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.RESUMED)) handleOnResume();
        });
    }

    private void changed() {
        notifyListeners("stateChanged", snapshot(), true);
    }

    private JSObject snapshot() {
        return new JSObject().put("privacyRequired", banner.needsPrivacyOptions()).put("bannerLoaded", banner.loaded());
    }

    @PluginMethod public void getState(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (banner == null) call.reject("Ads unavailable.");
            else call.resolve(snapshot());
        });
    }

    @PluginMethod public void setScreen(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (banner != null) banner.screen(call.getBoolean("showBanner", false), call.getBoolean("canPresentConsent", false));
            call.resolve();
        });
    }

    @PluginMethod public void privacy(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (banner != null) banner.privacy();
            call.resolve();
        });
    }

    @Override protected void handleOnResume() {
        if (banner != null) banner.resume();
    }

    @Override protected void handleOnPause() {
        if (banner != null) banner.pause();
    }

    @Override protected void handleOnDestroy() {
        if (banner != null) banner.close();
    }
}
