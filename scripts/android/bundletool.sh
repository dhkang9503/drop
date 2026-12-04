#!/usr/bin/env bash
set -euo pipefail

destination=${1:?Usage: bundletool.sh <destination.jar>}
version=1.18.3
digest=a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29
temporary=$(mktemp)
trap 'rm -f -- "$temporary"' EXIT
curl --fail --silent --show-error --location --retry 2 \
  "https://github.com/google/bundletool/releases/download/$version/bundletool-all-$version.jar" \
  --output "$temporary"
printf '%s  %s\n' "$digest" "$temporary" | sha256sum --status -c -
mkdir -p "$(dirname "$destination")"
mv "$temporary" "$destination"
