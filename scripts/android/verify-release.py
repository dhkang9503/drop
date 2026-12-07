"""Inspect package metadata and the code actually shipped inside the Play bundle."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
from xml.etree import ElementTree
from zipfile import ZipFile

ANDROID = "{http://schemas.android.com/apk/res/android}"
PACKAGE = "com.draftlabs.drop"
PERMISSIONS = {
    "android.permission.ACCESS_NETWORK_STATE",
    "android.permission.INTERNET",
    "android.permission.VIBRATE",
    "android.permission.WAKE_LOCK",
    "android.permission.FOREGROUND_SERVICE",
    "android.permission.ACCESS_ADSERVICES_AD_ID",
    "android.permission.ACCESS_ADSERVICES_ATTRIBUTION",
    "android.permission.ACCESS_ADSERVICES_TOPICS",
    "com.google.android.gms.permission.AD_ID",
    f"{PACKAGE}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION",
}
REQUIRED_PERMISSIONS = {
    "android.permission.ACCESS_NETWORK_STATE",
    "android.permission.INTERNET",
    "android.permission.VIBRATE",
}


def require(condition, message):
    if not condition:
        sys.exit(message)


def bundletool(jar, *args):
    return subprocess.check_output(["java", "-jar", jar, *args], text=True)


def verify_manifest(jar, bundle, release):
    manifest = ElementTree.fromstring(bundletool(jar, "dump", "manifest", f"--bundle={bundle}", "--module=base"))
    require(manifest.get("package") == PACKAGE, "Unexpected Play application ID")
    require(manifest.get(ANDROID + "versionName") == release["version"], "Unexpected versionName")
    require(manifest.get(ANDROID + "versionCode") == str(release["versionCode"]), "Unexpected versionCode")
    sdk = manifest.find("uses-sdk")
    require(sdk is not None and sdk.get(ANDROID + "minSdkVersion") == "24", "Unexpected min SDK")
    require(sdk.get(ANDROID + "targetSdkVersion") == "36", "Unexpected target SDK")
    app = manifest.find("application")
    require(app is not None and app.get(ANDROID + "debuggable", "false") == "false", "Debuggable application")
    require(app.get(ANDROID + "testOnly", "false") == "false", "Test-only application")
    require(any(activity.get(ANDROID + "name") == f"{PACKAGE}.MainActivity" for activity in app.findall("activity")),
            "Unexpected Android activity")
    providers = {entry.get(ANDROID + "name"): entry.get(ANDROID + "authorities") for entry in app.findall("provider")}
    require(providers.get("androidx.core.content.FileProvider") == f"{PACKAGE}.fileprovider",
            "Unexpected Android FileProvider authority")
    meta = {entry.get(ANDROID + "name"): entry.get(ANDROID + "value") for entry in app.findall("meta-data")}
    require(meta.get("com.google.android.gms.ads.APPLICATION_ID") == os.environ["DROP_ADMOB_APP_ID"],
            "Unexpected AdMob application ID")
    require(not any("billing" in value.lower() for entry in manifest.iter() for value in entry.attrib.values()),
            "Billing configuration or permission in the Play manifest")
    permissions = {entry.get(ANDROID + "name") for entry in manifest if entry.tag.startswith("uses-permission")}
    require(REQUIRED_PERMISSIONS <= permissions <= PERMISSIONS, "Unexpected manifest permissions")
    return sorted(permissions)


def verify_code(archive):
    names = archive.namelist()
    web = "base/assets/public/"
    capacitor = json.loads(archive.read("base/assets/capacitor.config.json"))
    require(capacitor.get("appId") == PACKAGE, "Unexpected Capacitor application ID")
    require(web + "sw.js" not in names, "Web service worker packaged in Android")
    require(b'lang="en"' in archive.read(web + "index.html"), "Android assets must use English")
    scripts = [name for name in names if name.startswith(web) and name.endswith(".js")]
    require(scripts, "Missing Android JavaScript assets")
    for name in scripts:
        code = archive.read(name)
        require(not any(marker in code for marker in (
            b"mockBilling", b"drop:test-ad-screen", b"drop:test-ad-privacy", b"Restore Purchases", b"buy-ads",
        )), "Debug ad scaffolding or purchase UI in Android web assets")
    dex = [name for name in names if re.fullmatch(r"[^/]+/dex/classes\d*\.dex", name)]
    require(dex, "Missing Android bytecode")
    bytecode = b"".join(archive.read(name) for name in dex)
    for marker in (
        b"Lcom/android/billingclient/", b"Lcom/android/vending/billing/",
        b"Lcom/draftlabs/drop/DropBilling;", b"Lcom/draftlabs/drop/PlaySignature;",
        b"PLAY_BILLING_KEY", b"drop_mock_billing",
    ):
        require(marker not in bytecode, f"Billing code in the Play bundle: {marker.decode()}")
    require(os.environ["DROP_ADMOB_BANNER_ID"].encode() in bytecode, "Release banner ID missing from Android code")
    require(b"ca-app-pub-3940256099942544/6300978111" not in bytecode, "Debug banner ID in Android code")


def verify_native_libraries(jar, bundle, archive):
    libraries = [name for name in archive.namelist() if re.fullmatch(r"[^/]+/lib/[^/]+/[^/]+\.so", name)]
    if not libraries:
        return "No packaged native libraries (16 KB ELF and ZIP alignment not applicable)"
    config = bundletool(jar, "dump", "config", f"--bundle={bundle}")
    require("PAGE_ALIGNMENT_16K" in config, "The bundle must request 16 KB ZIP alignment")
    with TemporaryDirectory() as directory:
        elf = Path(directory, "library.so")
        for entry in libraries:
            if entry.split("/")[2] not in {"arm64-v8a", "x86_64"}:
                continue
            elf.write_bytes(archive.read(entry))
            segments = subprocess.check_output(["readelf", "-lW", elf], text=True)
            alignments = [line.split()[-1] for line in segments.splitlines() if line.lstrip().startswith("LOAD ")]
            require(alignments and all(int(alignment, 16) >= 0x4000 for alignment in alignments),
                    f"Incompatible 16 KB ELF alignment: {entry}")
    return f"16 KB ZIP alignment and 64-bit ELF load segments checked ({len(libraries)} native libraries)"


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("Usage: verify-release.py <bundletool.jar> <release.aab>")
    jar, bundle = sys.argv[1:]
    release = json.loads((Path(__file__).resolve().parents[2] / "android-release.json").read_text())
    permissions = verify_manifest(jar, bundle, release)
    with ZipFile(bundle) as archive:
        verify_code(archive)
        native = verify_native_libraries(jar, bundle, archive)
    print(f"{PACKAGE} {release['version']} ({release['versionCode']}) minimum API 24, target API 36")
    print("Android activity, FileProvider and Capacitor application ID verified")
    print("Configured AdMob app and banner IDs verified")
    print("No Billing permission, SDK, public key field, or purchase UI in the Play bundle")
    print(native)
    print("Permissions")
    print("\n".join(permissions))
