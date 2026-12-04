package com.dhkang9503.drop;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.util.Base64;
import com.android.billingclient.api.*;
import com.getcapacitor.JSObject;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.spec.X509EncodedKeySpec;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.function.BooleanSupplier;
import java.util.List;
import org.json.JSONException;
import org.json.JSONObject;

final class DropBilling {
    private static final String PRODUCT = "remove_ads";
    private static final QueryPurchasesParams OWNERSHIP =
        QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build();
    private static final QueryProductDetailsParams CATALOG = QueryProductDetailsParams.newBuilder()
        .setProductList(Collections.singletonList(QueryProductDetailsParams.Product.newBuilder()
            .setProductId(PRODUCT).setProductType(BillingClient.ProductType.INAPP).build())).build();

    private final Activity activity;
    private final Runnable changed;
    private final BooleanSupplier mayBuy;
    private final SharedPreferences saved;
    private final BillingClient client;
    private final PublicKey key;
    private final String mock;
    private final ArrayList<Runnable> waiters = new ArrayList<>();
    private boolean connecting;
    private boolean closed;
    private boolean owned;
    private boolean pending;
    private boolean busy;
    private long ownershipGeneration;
    private String price;
    private String message = "";

    DropBilling(Activity activity, Runnable changed, BooleanSupplier mayBuy) {
        this.activity = activity;
        this.changed = changed;
        this.mayBuy = mayBuy;
        if (BuildConfig.DEBUG) {
            String requested = activity.getIntent().getStringExtra("drop_mock_billing");
            mock = requested != null && Arrays.asList("success", "failed", "cancelled", "pending", "restore", "refund", "offline").contains(requested)
                ? requested : null;
            saved = activity.getSharedPreferences("drop.billing.mock", Context.MODE_PRIVATE);
            owned = mock != null && saved.getBoolean("owned", false);
            price = mock == null || mock.equals("offline") ? null : "Test purchase";
            key = null;
            client = null;
            return;
        }
        mock = null;
        saved = activity.getSharedPreferences("drop.billing.v1", Context.MODE_PRIVATE);
        key = loadKey(BuildConfig.PLAY_BILLING_KEY);
        owned = hasSavedPurchase();
        client = BillingClient.newBuilder(activity.getApplicationContext())
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection()
            .setListener((result, purchases) -> onUi(() -> purchaseUpdate(result, purchases)))
            .build();
    }

    boolean adFree() { return owned; }

    JSObject state() {
        return new JSObject().put("adFree", owned).put("price", price == null ? JSONObject.NULL : price)
            .put("busy", busy).put("pending", pending).put("message", message).put("mock", mock != null);
    }

    void refresh() {
        if (BuildConfig.DEBUG) return;
        if (busy) return;
        if (!online()) {
            price = null;
            changed.run();
            return;
        }
        ready(() -> {
            product((details, offer) -> {});
            queryOwnership(false);
        });
    }

    void buy() {
        if (busy || owned || pending || price == null || !mayBuy.getAsBoolean()) return;
        if (BuildConfig.DEBUG) {
            if (mock == null) return;
            switch (mock) {
                case "success" -> mockOwnership(true, false, "Ads removed.");
                case "pending" -> mockOwnership(false, true, "Payment pending.");
                case "cancelled" -> complete("Purchase cancelled.");
                default -> complete("Purchase failed.");
            }
            return;
        }
        busy = true;
        ownershipGeneration++;
        message = "";
        changed.run();
        ready(() -> product((details, offer) -> {
            if (!mayBuy.getAsBoolean() || !activity.hasWindowFocus()) { complete(""); return; }
            if (details == null || offer == null || key == null) {
                complete("Remove Ads is unavailable.");
                return;
            }
            // Use fresh localized ProductDetails for the offer shown by Play.
            var item = BillingFlowParams.ProductDetailsParams.newBuilder()
                .setProductDetails(details).setOfferToken(offer.getOfferToken()).build();
            BillingResult result = client.launchBillingFlow(activity,
                BillingFlowParams.newBuilder().setProductDetailsParamsList(Collections.singletonList(item)).build());
            if (result.getResponseCode() == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) queryOwnership(true);
            else if (!ok(result)) complete(messageFor(result));
        }));
    }

    void restore() {
        if (busy) return;
        if (BuildConfig.DEBUG) {
            if (mock == null || mock.equals("offline")) complete("Play Store unavailable.");
            else if (mock.equals("refund")) mockOwnership(false, false, "No purchases to restore.");
            else if (mock.equals("pending")) mockOwnership(false, true, "Payment pending.");
            else if (mock.equals("restore") || owned) mockOwnership(true, false, "Purchase restored.");
            else complete("No purchases to restore.");
            return;
        }
        busy = true;
        ownershipGeneration++;
        message = "";
        changed.run();
        ready(() -> queryOwnership(true));
    }

    private void mockOwnership(boolean owned, boolean pending, String message) {
        this.owned = owned;
        this.pending = pending;
        saved.edit().putBoolean("owned", owned).apply();
        complete(message);
    }

    private void ready(Runnable action) {
        if (client == null || key == null || !online()) {
            price = null;
            complete("Play Store unavailable.");
            return;
        }
        if (client.isReady()) { action.run(); return; }
        waiters.add(action);
        if (connecting) return;
        connecting = true;
        client.startConnection(new BillingClientStateListener() {
            @Override public void onBillingSetupFinished(BillingResult result) {
                onUi(() -> {
                    connecting = false;
                    var actions = new ArrayList<>(waiters);
                    waiters.clear();
                    if (ok(result)) actions.forEach(Runnable::run);
                    else {
                        price = null;
                        complete("Play Store unavailable.");
                    }
                });
            }
            @Override public void onBillingServiceDisconnected() {
                onUi(() -> {
                    connecting = false;
                    waiters.clear();
                    price = null;
                    complete("Play Store unavailable.");
                });
            }
        });
    }

    private interface ProductAnswer {
        void accept(ProductDetails details, ProductDetails.OneTimePurchaseOfferDetails offer);
    }

    private void product(ProductAnswer answer) {
        client.queryProductDetailsAsync(CATALOG, (result, details) -> onUi(() -> {
            ProductDetails item = ok(result) ? details.getProductDetailsList().stream()
                .filter(product -> PRODUCT.equals(product.getProductId())).findFirst().orElse(null) : null;
            var offers = item == null ? null : item.getOneTimePurchaseOfferDetailsList();
            var offer = offers == null ? null : offers.stream()
                .filter(candidate -> candidate.getOfferId() == null && !candidate.getOfferToken().isEmpty())
                .findFirst().orElse(null);
            price = offer == null ? null : offer.getFormattedPrice();
            changed.run();
            answer.accept(item, offer);
        }));
    }

    private void purchaseUpdate(BillingResult result, List<Purchase> purchases) {
        if (ok(result) && purchases != null && !purchases.isEmpty()) {
            reconcile(purchases, false, true, ++ownershipGeneration);
        } else if (result.getResponseCode() == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED || ok(result)) {
            queryOwnership(true);
        } else complete(messageFor(result));
    }

    private void queryOwnership(boolean userRequested) {
        long generation = ++ownershipGeneration;
        client.queryPurchasesAsync(OWNERSHIP, (result, purchases) -> onUi(() -> {
            if (ownershipGeneration != generation) return;
            if (ok(result) && online()) reconcile(purchases, true, userRequested, generation);
            else if (userRequested) complete("Play Store unavailable. Try again later.");
            // Transient failures must never revoke an entitlement.
        }));
    }

    private void reconcile(List<Purchase> purchases, boolean authoritative, boolean userRequested, long generation) {
        Purchase purchased = null;
        boolean waiting = false;
        boolean invalid = false;
        for (Purchase purchase : purchases) {
            if (!purchase.getProducts().contains(PRODUCT)) continue;
            if (!validReceipt(purchase)) { invalid = true; continue; }
            if (purchase.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
                purchased = purchase;
                if (purchase.isAcknowledged()) break;
            } else if (purchase.getPurchaseState() == Purchase.PurchaseState.PENDING) waiting = true;
        }
        if (purchased == null) {
            if (authoritative && !invalid) {
                owned = false;
                pending = waiting;
                saved.edit().clear().apply();
            } else pending = waiting;
            String status = waiting ? "Payment pending." : invalid ? "Unable to verify purchase." : "No purchases to restore.";
            complete(userRequested ? status : "");
            return;
        }
        pending = false;
        Purchase verified = purchased;
        if (purchased.isAcknowledged()) {
            grant(purchased, userRequested, authoritative);
        } else {
            client.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder()
                .setPurchaseToken(purchased.getPurchaseToken()).build(), result -> onUi(() -> {
                    if (ownershipGeneration != generation) return;
                    if (ok(result)) grant(verified, userRequested, authoritative);
                    else complete(userRequested ? "Purchase confirmation pending. Try restoring purchases." : "");
                }));
        }
    }

    private void grant(Purchase purchase, boolean userRequested, boolean restored) {
        owned = true;
        pending = false;
        saved.edit().putString("receipt", purchase.getOriginalJson()).putString("signature", purchase.getSignature()).apply();
        complete(userRequested ? (restored ? "Purchase restored." : "Ads removed.") : "");
    }

    private boolean hasSavedPurchase() {
        try {
            Purchase purchase = new Purchase(saved.getString("receipt", ""), saved.getString("signature", ""));
            return purchase.getPurchaseState() == Purchase.PurchaseState.PURCHASED && validReceipt(purchase);
        } catch (JSONException | IllegalArgumentException ignored) { return false; }
    }

    private boolean validReceipt(Purchase purchase) {
        if (key == null || !purchase.getProducts().contains(PRODUCT) || purchase.getPurchaseToken().isEmpty()) return false;
        try {
            String raw = purchase.getOriginalJson();
            if (!activity.getPackageName().equals(new JSONObject(raw).optString("packageName"))) return false;
            return PlaySignature.verify(key, raw, Base64.decode(purchase.getSignature(), Base64.DEFAULT));
        } catch (JSONException | IllegalArgumentException ignored) { return false; }
    }

    private boolean online() {
        ConnectivityManager manager = activity.getSystemService(ConnectivityManager.class);
        Network network = manager == null ? null : manager.getActiveNetwork();
        NetworkCapabilities capabilities = network == null ? null : manager.getNetworkCapabilities(network);
        return capabilities != null && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }

    private static PublicKey loadKey(String text) {
        try { return KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(Base64.decode(text, Base64.DEFAULT))); }
        catch (GeneralSecurityException | IllegalArgumentException ignored) { return null; }
    }

    private static boolean ok(BillingResult result) { return result.getResponseCode() == BillingClient.BillingResponseCode.OK; }

    private static String messageFor(BillingResult result) {
        return result.getResponseCode() == BillingClient.BillingResponseCode.USER_CANCELED ? "Purchase cancelled." : "Purchase failed. Try again later.";
    }

    private void complete(String status) {
        busy = false;
        message = status;
        changed.run();
    }

    private void onUi(Runnable action) { activity.runOnUiThread(() -> { if (!closed) action.run(); }); }

    void close() {
        closed = true;
        waiters.clear();
        if (client != null) client.endConnection();
    }
}
