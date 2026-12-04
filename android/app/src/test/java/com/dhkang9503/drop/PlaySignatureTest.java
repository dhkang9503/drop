package com.dhkang9503.drop;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.security.Signature;
import org.junit.Test;

public class PlaySignatureTest {
    @Test public void aModifiedPurchaseCannotReuseASignature() throws Exception {
        var generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        var keys = generator.generateKeyPair();
        var signer = Signature.getInstance("SHA1withRSA");
        signer.initSign(keys.getPrivate());
        String purchase = "{\"productId\":\"remove_ads\",\"purchaseState\":0}";
        signer.update(purchase.getBytes(StandardCharsets.UTF_8));
        byte[] signature = signer.sign();

        assertTrue(PlaySignature.verify(keys.getPublic(), purchase, signature));
        assertFalse(PlaySignature.verify(keys.getPublic(), purchase.replace("0", "4"), signature));
        assertFalse(PlaySignature.verify(keys.getPublic(), purchase, new byte[0]));
    }
}
