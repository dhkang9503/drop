package com.dhkang9503.drop;

import androidx.lifecycle.Lifecycle;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "DropMonetization")
public final class DropMonetizationPlugin extends Plugin {
    private DropBilling billing;
    private DropBanner banner;
    private boolean canPurchase;

    @Override public void load() {
        getActivity().runOnUiThread(() -> {
            billing = new DropBilling(getActivity(), this::changed, () -> canPurchase);
            banner = new DropBanner(getActivity(), this::changed, () -> notifyListeners("adOpened", new JSObject()), billing::refresh);
            banner.setAdFree(billing.adFree());
            if (getActivity().getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.RESUMED)) handleOnResume();
        });
    }

    private void changed() {
        if (billing == null || banner == null) return;
        banner.setAdFree(billing.adFree());
        notifyListeners("stateChanged", snapshot(), true);
    }

    private JSObject snapshot() {
        return billing.state().put("privacyRequired", banner.needsPrivacyOptions()).put("bannerLoaded", banner.loaded());
    }

    @PluginMethod public void getState(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (billing == null || banner == null) call.reject("Monetization unavailable.");
            else call.resolve(snapshot());
        });
    }

    @PluginMethod public void setScreen(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            canPurchase = call.getBoolean("canPurchase", false);
            if (banner != null) banner.screen(call.getBoolean("showBanner", false), call.getBoolean("canPresentConsent", false));
            call.resolve();
        });
    }

    @PluginMethod public void buy(PluginCall call) { act(call, () -> billing.buy()); }
    @PluginMethod public void restore(PluginCall call) { act(call, () -> billing.restore()); }
    @PluginMethod public void privacy(PluginCall call) { act(call, () -> banner.privacy()); }

    private void act(PluginCall call, Runnable action) {
        getActivity().runOnUiThread(() -> {
            if (canPurchase && billing != null && banner != null) action.run();
            call.resolve();
        });
    }

    @Override protected void handleOnResume() {
        if (banner != null) banner.resume();
        if (billing != null) billing.refresh();
    }

    @Override protected void handleOnPause() {
        if (banner != null) banner.pause();
    }

    @Override protected void handleOnDestroy() {
        if (banner != null) banner.close();
        if (billing != null) billing.close();
    }
}
