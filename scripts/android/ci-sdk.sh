#!/usr/bin/env bash
set -euo pipefail

sdk="${ANDROID_HOME:-$RUNNER_TEMP/drop-android-sdk}"
tools="$sdk/cmdline-tools/latest/bin"
if [[ ! -x "$tools/sdkmanager" ]]; then
  archive="$RUNNER_TEMP/drop-android-cli.zip"
  mkdir -p "$sdk/cmdline-tools"
  curl --fail --location --silent --show-error --retry 3 \
    https://dl.google.com/android/repository/commandlinetools-linux-13114758_latest.zip -o "$archive"
  printf '%s  %s\n' 7ec965280a073311c339e571cd5de778b9975026cfcbe79f2b1cdcb1e15317ee "$archive" | sha256sum -c
  staging=$(mktemp -d "$RUNNER_TEMP/drop-sdk-tools.XXXXXX")
  unzip -q "$archive" -d "$staging"
  mv "$staging/cmdline-tools" "$sdk/cmdline-tools/latest"
fi
export ANDROID_HOME="$sdk"
(set +o pipefail; yes | "$tools/sdkmanager" --sdk_root="$sdk" --licenses >/dev/null)
"$tools/sdkmanager" --sdk_root="$sdk" "$@"
printf 'ANDROID_HOME=%s\n' "$sdk" >> "$GITHUB_ENV"
printf '%s\n' "$tools" "$sdk/platform-tools" "$sdk/emulator" >> "$GITHUB_PATH"
