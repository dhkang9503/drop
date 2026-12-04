package com.dhkang9503.drop;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.PublicKey;
import java.security.Signature;

final class PlaySignature {
    private PlaySignature() {}

    static boolean verify(PublicKey key, String raw, byte[] signed) {
        try {
            Signature verifier = Signature.getInstance("SHA1withRSA");
            verifier.initVerify(key);
            verifier.update(raw.getBytes(StandardCharsets.UTF_8));
            return verifier.verify(signed);
        } catch (GeneralSecurityException ignored) {
            return false;
        }
    }
}
