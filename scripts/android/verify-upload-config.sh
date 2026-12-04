#!/usr/bin/env bash
set -euo pipefail

: "${DROP_ANDROID_UPLOAD_KEYSTORE_B64:?Configure DROP_ANDROID_UPLOAD_KEYSTORE_B64}"
: "${DROP_ANDROID_UPLOAD_STORE_PASSWORD:?Configure DROP_ANDROID_UPLOAD_STORE_PASSWORD}"
: "${DROP_ANDROID_UPLOAD_KEY_ALIAS:?Configure DROP_ANDROID_UPLOAD_KEY_ALIAS}"
: "${DROP_ANDROID_UPLOAD_KEY_PASSWORD:?Configure DROP_ANDROID_UPLOAD_KEY_PASSWORD}"
: "${DROP_ADMOB_APP_ID:?Configure DROP_ADMOB_APP_ID}"
: "${DROP_ADMOB_BANNER_ID:?Configure DROP_ADMOB_BANNER_ID}"
upload_pin=${DROP_ANDROID_UPLOAD_CERT_SHA256:-}
qa_pin=${DROP_ANDROID_DEBUG_CERT_SHA256:-}

fail() { printf '%s\n' "$1" >&2; exit 1; }

[[ "$upload_pin" =~ ^[a-fA-F0-9]{64}$ && "$qa_pin" =~ ^[a-fA-F0-9]{64}$ ]] ||
  fail 'Configure the upload and QA certificate SHA-256 pins as 64 hexadecimal characters.'
[[ "${upload_pin,,}" != "${qa_pin,,}" ]] || fail 'The upload and QA pins must differ.'
[[ "$DROP_ADMOB_APP_ID" =~ ^ca-app-pub-[0-9]{16}~[0-9]{10}$ &&
   "$DROP_ADMOB_BANNER_ID" =~ ^ca-app-pub-[0-9]{16}/[0-9]{10}$ ]] ||
  fail 'Configure production AdMob app and banner IDs in their expected formats.'
publisher=${DROP_ADMOB_APP_ID%%~*}
[[ "$publisher" == "${DROP_ADMOB_BANNER_ID%%/*}" && "$publisher" != ca-app-pub-3940256099942544 ]] ||
  fail 'The AdMob app and banner must use the same production publisher.'
awk -F ',[[:blank:]]*' -v publisher="${publisher#ca-app-}" '
  $1 == "google.com" && $2 == publisher && $3 == "DIRECT" { found = 1 }
  END { exit !found }
' public/app-ads.txt || fail 'The AdMob publisher does not match public/app-ads.txt.'

if [[ -n "${EXPECTED_ADMOB_APP_ID:-}${EXPECTED_ADMOB_BANNER_ID:-}" ]]; then
  [[ "$DROP_ADMOB_APP_ID" == "${EXPECTED_ADMOB_APP_ID:-}" &&
     "$DROP_ADMOB_BANNER_ID" == "${EXPECTED_ADMOB_BANNER_ID:-}" ]] ||
    fail 'The configured AdMob IDs do not match the expected app and banner IDs.'
fi
printf 'AdMob ID format and published publisher verified.\n'
if [[ -n "${EXPECTED_ADMOB_APP_ID:-}" ]]; then printf 'Both AdMob IDs match the supplied values.\n'; fi

umask 077
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
printf '%s' "$DROP_ANDROID_UPLOAD_KEYSTORE_B64" | base64 --decode > "$scratch/upload.keystore" ||
  fail 'The configured upload keystore is not valid base64.'
unset DROP_ANDROID_UPLOAD_KEYSTORE_B64

keytool -exportcert -keystore "$scratch/upload.keystore" -storepass:env DROP_ANDROID_UPLOAD_STORE_PASSWORD \
  -alias "$DROP_ANDROID_UPLOAD_KEY_ALIAS" -file "$scratch/cert.der" > /dev/null 2>&1 ||
  fail 'Could not read the upload certificate with the configured store password and alias.'
actual=$(sha256sum "$scratch/cert.der")
[[ "${actual%% *}" == "${upload_pin,,}" ]] ||
  fail 'The configured upload certificate does not match its SHA-256 pin.'
keytool -certreq -keystore "$scratch/upload.keystore" -storepass:env DROP_ANDROID_UPLOAD_STORE_PASSWORD \
  -alias "$DROP_ANDROID_UPLOAD_KEY_ALIAS" -keypass:env DROP_ANDROID_UPLOAD_KEY_PASSWORD \
  -file "$scratch/proof.csr" > /dev/null 2>&1 ||
  fail 'Could not sign a certificate request with the configured upload private key.'
openssl req -in "$scratch/proof.csr" -verify -noout > /dev/null 2>&1 ||
  fail 'The upload key signature could not be verified.'
printf 'Upload certificate pin, separate QA pin and private signing access verified.\n'
