# Android v0.10.1 테스트 빌드

v0.10.1 당시 테스트 패키지는 `com.dhkang9503.drop.debug`였고 버전은 `0.10.1`, versionCode는 `1001`이었다. 현재 패키지는 [출시 체크리스트](RELEASE-CHECKLIST.md)에서 확인한다. 앱 버전을 올릴 때 `android-release.json`의 두 값을 함께 올린다.

## 테스트 서명 등록

1. 기존 설치본을 이어 쓰려면 해당 APK를 `apksigner verify --print-certs`로 확인하고 같은 인증서의 원본 키스토어를 찾아 사용한다. APK와 인증서 지문으로는 개인 키를 복원할 수 없다.
2. 원본 키가 없으면 별도의 테스트 키스토어를 만든다. 예를 들어 로컬의 접근이 제한된 디렉터리에서 `keytool -genkeypair -keystore drop-test.p12 -storetype PKCS12 -alias drop-debug -keyalg RSA -keysize 3072 -validity 10000`을 실행하면 암호를 대화형으로 입력할 수 있다. 키스토어와 암호는 접근이 제한된 별도 백업에 보관한다.
3. 저장소 **Settings → Secrets and variables → Actions**에서 다음 값을 등록한다.

| 종류 | 이름 | 값 |
| --- | --- | --- |
| Secret | `DROP_ANDROID_DEBUG_KEYSTORE_B64` | 키스토어의 Base64. 권한 있는 로컬 GitHub CLI에서는 `base64 -w0 drop-test.p12 \| gh secret set DROP_ANDROID_DEBUG_KEYSTORE_B64 -R dhkang9503/drop`으로 출력 없이 등록한다. |
| Secret | `DROP_ANDROID_DEBUG_STORE_PASSWORD` | 키스토어 암호 |
| Secret | `DROP_ANDROID_DEBUG_KEY_ALIAS` | 테스트 키 별칭 |
| Secret | `DROP_ANDROID_DEBUG_KEY_PASSWORD` | 테스트 키 암호. PKCS12로 생성한 경우 일반적으로 키스토어 암호와 같다. |
| Variable | `DROP_ANDROID_DEBUG_CERT_SHA256` | 공개 인증서의 SHA-256 지문. `keytool -list -v -keystore drop-test.p12 -alias drop-debug` 출력의 SHA256에서 콜론을 제거한 64자리 16진수. |

과거 CI에서 러너별 디버그 키로 빌드한 APK들은 서로 다른 인증서를 사용했다. 그 APK의 원본 키를 확보하지 못하면 고정 키 적용 시 한 번의 재설치가 필요하다. 이 과정에서 기존 기록과 설정이 지워질 수 있으므로 데이터를 유지해야 하는 기기는 현재 APK와 새 APK의 인증서를 먼저 비교한다.

## 빌드와 업데이트 검증

- **Actions → DROP Android → Run workflow**에서 원하는 브랜치를 선택한다. 자동 빌드와 기본 수동 빌드는 모두 등록된 고정 키를 요구한다.
- Secret과 공개 지문 중 일부만 존재하거나 실제 APK의 인증서가 공개 지문과 다르면 빌드가 실패한다. 서명 설정이 전혀 없을 때 신규 설치 전용 검증본이 필요하면 수동 실행에서 `allow_temporary_signing`을 선택한다. Artifact 이름의 `-temporary-signing`으로 구별한다.
- 결과 ZIP에는 `DROP-0.10.1-<commit>-debug.apk`, `SHA256SUMS`, `signature.txt`, 패키지 및 서명 유형 메타데이터가 들어 있다. `sha256sum -c SHA256SUMS`로 파일을 확인한다.
- 서로 다른 커밋에서 고정 서명 CI를 두 번 실행한다. 두 번째 수동 실행에 첫 번째 실행의 숫자 ID를 `previous_run_id`로 입력한다. 에뮬레이터는 이전 APK로 기록과 음소거·햅틱 설정 및 캐릭터 쿨다운을 저장한 뒤, 서로 다른 바이너리와 동일한 패키지·인증서를 확인하고 `adb install -r`로 업데이트한다.

## 캐릭터 확인

웹과 Android 모두 자격이 있는 착지 실패에 5% 확률로 등장한다. 이후 10번의 착지 실패 동안 쉬며, 해당 값은 웹 LocalStorage와 Android Preferences에 저장한다. 기록 경신에서는 등장하지 않으며, 홈 이동이나 강제 종료는 쿨다운을 소모하지 않는다. Vite 개발 서버에서 `/?cameo=always`를 열면 기록과 쿨다운 규칙을 적용하면서 자격 있는 실패의 등장 확률만 100%로 확인할 수 있다.

신규 APK를 실기기에서 확인할 때는 카메라 홀, 화면 끝 입력, 제스처·3버튼 내비게이션, 화면 잠금 후 복귀, 공유 취소 및 카카오톡 PNG 수신, 발열과 배터리 소모, 햅틱 체감, 60·120Hz 성능을 확인한다.
