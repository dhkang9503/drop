#!/usr/bin/env bash
set -euo pipefail

bundle=${1:?Usage: verify-upload-signature.sh <release.aab>}
pin=${DROP_ANDROID_UPLOAD_CERT_SHA256:?Configure the upload certificate SHA-256 pin}
[[ "$pin" =~ ^[a-fA-F0-9]{64}$ ]] || { echo 'Invalid upload certificate pin.' >&2; exit 1; }
umask 077
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
export DROP_CERT_TRUST_PASSWORD
DROP_CERT_TRUST_PASSWORD=$(openssl rand -hex 24)
LC_ALL=C keytool -printcert -jarfile "$bundle" > "$scratch/signers.txt"
[[ $(grep -Ec '^Signer #[0-9]+:$' "$scratch/signers.txt") == 1 ]] || {
  echo 'Expected a single Play upload certificate.' >&2; exit 1;
}
keytool -printcert -rfc -jarfile "$bundle" > "$scratch/chain.pem"
openssl x509 -in "$scratch/chain.pem" -out "$scratch/signer.pem"
actual=$(openssl x509 -in "$scratch/signer.pem" -outform DER | sha256sum)
actual=${actual%% *}
[[ "$actual" == "${pin,,}" ]] || { echo 'Upload certificate SHA-256 mismatch.' >&2; exit 1; }
debug_pin=${DROP_ANDROID_DEBUG_CERT_SHA256:-}
[[ -z "$debug_pin" || "$actual" != "${debug_pin,,}" ]] || {
  echo 'The Play upload key matches the Debug key.' >&2; exit 1;
}
keytool -importcert -noprompt -alias drop-upload -file "$scratch/signer.pem" \
  -keystore "$scratch/trust.p12" -storetype PKCS12 -storepass:env DROP_CERT_TRUST_PASSWORD >/dev/null 2>&1
jarsigner -verify -strict -keystore "$scratch/trust.p12" \
  -storepass:env DROP_CERT_TRUST_PASSWORD "$bundle"
printf 'Upload certificate SHA-256 %s\n' "$actual"
