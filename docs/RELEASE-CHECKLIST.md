# DROP v0.13.0 출시 체크리스트

기준일 2026-12-07. Android 후보 버전은 **0.13.0 / 1300**이다. Play Console에 등록한 정식 패키지는 `com.draftlabs.drop`, QA 패키지는 `com.draftlabs.drop.debug`다. 개발자 표시명은 **DraftLabs Studio**, 공개 지원 주소는 **draftlabs.dev@gmail.com**이다. v0.13.0은 무료 Android 게임이며 플레이와 결과에 320×50dp 배너를 표시한다.

Android는 패키지마다 앱과 데이터를 분리한다. 기존 `com.dhkang9503.drop.debug`와 새 QA APK는 같은 QA 키를 사용해도 별도로 설치된다. 기존 설치에 남은 로컬 점수와 설정은 새 패키지로 자동 이전되지 않는다. 정식 Play 패키지와 QA 패키지도 각각의 저장공간을 사용한다.

## 상태

| 항목 | 상태 | 증거 또는 완료 조건 |
| --- | --- | --- |
| 캐릭터 PR #15 | 완료 | 웹 CI를 통과하고 `ecb5813b00bbcf3368fab72b3d8f37ffb8a3eac4`로 병합했다. Cloudflare 및 공개 번들의 빌드 SHA를 확인했다. |
| 고정 QA APK 서명 | 완료 | GitHub Actions에 네 Secret과 인증서 지문 Variable을 등록했다. [#16 고정 서명 검사](https://github.com/dhkang9503/drop/actions/runs/47332279152)와 [v0.11.0 기준 APK 검사](https://github.com/dhkang9503/drop/actions/runs/47332369476)에서 APK의 실제 SHA-256 인증서 지문이 등록값과 일치했다. |
| Android PR #16 | 완료 | Android 및 웹 CI를 통과하고 `6517c01589c04e64c9ef82a036b80c1c30ecd274`로 병합했다. 빠른 화면 잠금에서도 게임과 타이머가 일시정지되도록 화면 꺼짐 이벤트를 처리한다. |
| 고정 QA APK 업데이트 | 이전 패키지 검증 완료 | API 36 에뮬레이터에서 같은 레거시 패키지의 v0.11.0 (1100)에서 v0.12.0 (1200)으로 업데이트하고 기록·설정·캐릭터 쿨다운을 확인했다. v0.13.0은 동일한 `com.draftlabs.drop.debug` 패키지의 고정 서명 v0.12.1 APK를 기준으로 검증한다. [교차 업데이트 검사](https://github.com/dhkang9503/drop/actions/runs/47355323319) |
| 0.12의 QA APK, 그래픽과 등록 문구 | 완료 | QA APK는 파일 체크섬과 서명을 확인한다. [영어·한국어 등록 문구](play-store/LISTING.md)와 [그래픽](play-store/images)을 함께 사용한다. |
| Play 업로드 서명·AdMob 설정 | 완료 | `play-upload`에서 실제 업로드 키로 인증서 요청을 서명해 검증했다. 업로드 인증서의 SHA-256은 등록한 지문과 일치했고 QA 인증서와 달랐다. 두 광고 ID는 제공받은 값 및 공개 게시자 레코드와 일치했다. [등록 설정 검사](https://github.com/dhkang9503/drop/actions/runs/47365158979) |
| Google Play 개발자 확인·앱 등록 | 등록 완료 | 정식 Play 앱은 `com.draftlabs.drop`이다. PM은 기존 `remove_ads` 구매 옵션을 비활성화했다. |
| 정식 패키지와 AAB 검증 자동화 | 완료 | 수동 `DROP Play Bundle`이 업로드 서명과 지문, 무결성, 정식 패키지, 권한, 광고 ID, Billing 코드·권한 부재 및 페이지 정렬을 검사한다. 성공한 실행에서 AAB와 보고서를 내려받는다. |
| 공식 사이트·법적 문서·지원 | 완료 | 앱 소개, 지원, 영·한 개인정보 처리방침과 이용약관을 준비했다. Android 설정에서 공식 URL을 외부 브라우저로 연다. |
| app-ads.txt와 Search Console | PM 확인 필요 | 실제 게시자 레코드를 제공한다. AdMob 스니펫 대조와 크롤링 상태 확인, Search Console의 실제 인증 파일 발급은 계정에서 진행한다. |
| AdMob 운영 배너와 UMP | 실제 계정 테스트 필요 | Galaxy S25 Ultra의 Play 빌드에서 UMP 경로와 배너 송출 상태를 확인한다. |
| App content 선언과 테스트 트랙 | PM 설정 필요 | 실제 운영 정보와 정책 선택을 확인하고 트랙에 직접 제출한다. |
| 플레이 중 배너 정책 | 출시 차단 문제 | 수익 광고 활성화에 앞서 다양한 실기기에서 오클릭 검증과 배치 정책 검토를 완료한다. |

## 서명과 GitHub Actions

### 고정 QA APK

1. 이전에 설치한 APK의 인증서는 `apksigner verify --print-certs previous.apk`로 확인한다. 연결된 Android 기기에서는 `adb shell pm path com.draftlabs.drop.debug`가 표시한 `base.apk`를 `adb pull <base.apk 경로> previous.apk`로 꺼낼 수 있다.
2. 같은 인증서의 원본 키를 확보할 수 있으면 그 키를 사용한다. 과거에 임시 CI 키로 배포했고 원본 키를 복구할 수 없다면 새 고정 QA 키를 생성한다. 기존 설치와 인증서가 다르면 Android 업데이트가 거부된다. 앱 삭제 후 설치할 경우 기존 로컬 기록과 설정이 사라질 수 있다. Play 패키지는 QA 패키지의 데이터를 이어받지 않는다.
3. 저장소 관리자 계정으로 아래 명령을 실행한다. 키스토어는 저장소 바깥의 개인 보호 디렉터리에 둔다. 비밀번호는 터미널 프롬프트에 입력한다. Gradle 로그, 채팅, 작업 산출물에는 키와 비밀번호를 남기지 않는다.

```bash
set -euo pipefail
umask 077
DROP_REPO=dhkang9503/drop
# 기존 키를 재사용할 경우 이 경로와 별칭을 그 키에 맞춘다.
DROP_TEST_STORE=/absolute/private/path/drop-test.p12
DROP_TEST_ALIAS=drop-test
# 최초 생성 시에만 실행한다.
keytool -genkeypair -storetype PKCS12 -keystore "$DROP_TEST_STORE" \
  -alias "$DROP_TEST_ALIAS" -keyalg RSA -keysize 2048 -validity 10000

DROP_TEST_PIN=$(keytool -exportcert -keystore "$DROP_TEST_STORE" -alias "$DROP_TEST_ALIAS" |
  openssl dgst -sha256 -r | cut -d' ' -f1)
test "${#DROP_TEST_PIN}" = 64
base64 < "$DROP_TEST_STORE" | tr -d '\r\n' | gh secret set DROP_ANDROID_DEBUG_KEYSTORE_B64 --repo "$DROP_REPO"
printf '%s' "$DROP_TEST_ALIAS" | gh secret set DROP_ANDROID_DEBUG_KEY_ALIAS --repo "$DROP_REPO"
read -rsp 'QA keystore password: ' DROP_TEST_PASSWORD; printf '\n'
printf '%s' "$DROP_TEST_PASSWORD" | gh secret set DROP_ANDROID_DEBUG_STORE_PASSWORD --repo "$DROP_REPO"
read -rsp 'QA key password: ' DROP_TEST_KEY_PASSWORD; printf '\n'
printf '%s' "$DROP_TEST_KEY_PASSWORD" | gh secret set DROP_ANDROID_DEBUG_KEY_PASSWORD --repo "$DROP_REPO"
unset DROP_TEST_PASSWORD DROP_TEST_KEY_PASSWORD
gh variable set DROP_ANDROID_DEBUG_CERT_SHA256 --repo "$DROP_REPO" --body "$DROP_TEST_PIN"
```

PKCS12로 새로 만든 키는 일반적으로 키 비밀번호와 키스토어 비밀번호가 같다. 웹 UI에서 등록하려면 저장소의 **Settings → Secrets and variables → Actions**에서 네 Secret과 인증서 지문 Variable을 각각 생성한다. GitHub에는 공개 인증서 지문만 Variable로 저장한다.

고정 서명 워크플로는 설치 파일의 SHA-256과 서명 인증서를 따로 검사한다. `apksigner`로 확인한 인증서 지문이 `DROP_ANDROID_DEBUG_CERT_SHA256`과 다르면 APK를 게시하기 전에 실패한다. 새 APK는 결과물의 `SHA256SUMS`와 `signature.txt`로도 검증할 수 있다.

서로 다른 CI 실행 사이의 업데이트는 **DROP Android → Run workflow**에서 이전 `com.draftlabs.drop.debug` 고정 서명 실행 ID를 `previous_run_id`로 지정한다. `allow_temporary_signing`은 끈 상태로 실행한다. 비교 작업은 두 APK의 패키지와 인증서, 파일 해시를 검증하고 이전 버전에서 게임 기록을 만든 뒤 `adb install -r`로 앱과 데이터를 유지하며 설치한다. 최고 기록, 날짜별 기록, 설정 및 장난꾸러기 블록 쿨다운을 설치 전후로 확인한다. 레거시 패키지의 아티팩트는 이전 패키지 검증 기록에서 확인한다.

### Play App Signing과 업로드 서명

1. Play Console의 **App integrity → App signing**에서 Play App Signing을 설정한다. 앱 서명 키는 Google 관리 키를 선택할 수 있다. Google이 단말 배포용 APK를 서명하고, 별도의 업로드 키로 개발자가 AAB를 서명한다. 기존 앱을 이미 등록했다면 기존 업로드 인증서를 재사용한다.
2. GitHub에서 **Settings → Environments → New environment**로 `play-upload`를 만든다. 승인된 코드에서만 실행할 수 있도록 저장소의 환경 보호 기능을 적용한다.
3. 출시용 업로드 키는 QA 키와 별도로 생성한다. 공개 인증서 PEM만 Play Console에 등록한다. 업로드 키 원본과 비밀번호는 복구 가능한 보호 저장소에 백업한다.

```bash
set -euo pipefail
umask 077
DROP_REPO=dhkang9503/drop
DROP_UPLOAD_STORE=/absolute/private/path/drop-play-upload.p12
DROP_UPLOAD_ALIAS=drop-play-upload
keytool -genkeypair -storetype PKCS12 -keystore "$DROP_UPLOAD_STORE" \
  -alias "$DROP_UPLOAD_ALIAS" -keyalg RSA -keysize 2048 -validity 10000
keytool -exportcert -rfc -keystore "$DROP_UPLOAD_STORE" -alias "$DROP_UPLOAD_ALIAS" \
  -file drop-play-upload-certificate.pem

DROP_UPLOAD_PIN=$(openssl x509 -in drop-play-upload-certificate.pem -outform DER |
  openssl dgst -sha256 -r | cut -d' ' -f1)
test "${#DROP_UPLOAD_PIN}" = 64
base64 < "$DROP_UPLOAD_STORE" | tr -d '\r\n' |
  gh secret set DROP_ANDROID_UPLOAD_KEYSTORE_B64 --repo "$DROP_REPO" --env play-upload
printf '%s' "$DROP_UPLOAD_ALIAS" |
  gh secret set DROP_ANDROID_UPLOAD_KEY_ALIAS --repo "$DROP_REPO" --env play-upload
read -rsp 'Play upload keystore password: ' DROP_UPLOAD_PASSWORD; printf '\n'
printf '%s' "$DROP_UPLOAD_PASSWORD" |
  gh secret set DROP_ANDROID_UPLOAD_STORE_PASSWORD --repo "$DROP_REPO" --env play-upload
read -rsp 'Play upload key password: ' DROP_UPLOAD_KEY_PASSWORD; printf '\n'
printf '%s' "$DROP_UPLOAD_KEY_PASSWORD" |
  gh secret set DROP_ANDROID_UPLOAD_KEY_PASSWORD --repo "$DROP_REPO" --env play-upload
unset DROP_UPLOAD_PASSWORD DROP_UPLOAD_KEY_PASSWORD
gh variable set DROP_ANDROID_UPLOAD_CERT_SHA256 --repo "$DROP_REPO" --env play-upload --body "$DROP_UPLOAD_PIN"
```

4. **Settings → Environments → play-upload → Environment variables**에 등록한 `DROP_ADMOB_APP_ID`는 `ca-app-pub-9209199149355545~1849097152`, `DROP_ADMOB_BANNER_ID`는 `ca-app-pub-9209199149355545/7460129440`이다. **Actions → DROP Play Bundle → Run workflow**에서 `operation=preflight`를 선택하면 업로드 인증서 지문, 실제 개인 키 서명, QA 키와의 분리, 광고 ID 요건을 검사한다. 두 비교 입력에 위 광고 ID를 넣으면 등록값과 정확히 일치하는지도 확인한다. 검사는 AAB를 생성하지 않고 실행한다.
5. **Actions → DROP Play Bundle → Run workflow**에서 승인된 `main`과 `operation=bundle`을 선택한다. 성공 Artifact의 AAB와 `SHA256SUMS`, 인증서·권한 보고서를 함께 내려받아 `sha256sum -c SHA256SUMS`를 실행한다. 기존 업로드 인증서와 Play의 단말 배포용 인증서는 각각 확인한다. `DROP_PLAY_BILLING_PUBLIC_KEY`는 빌드에서 사용하지 않으며 이후 GitHub 환경 설정에서 정리할 수 있다.
6. Console에 이미 사용된 최대 versionCode를 확인한다. 더 높은 값이 필요하면 `android-release.json`을 올리고 새 번들을 만든다. 같은 번들은 변경 없이 한 트랙에서 다음 트랙으로 승격할 수 있다. [Play App Signing](https://support.google.com/googleplay/android-developer/answer/9842756?hl=en) · [Android App Bundle](https://developer.android.com/guide/app-bundle)

| 빌드 | 광고 | 용도 |
| --- | --- | --- |
| Debug | Google 공식 데모 앱 및 배너 | `.debug` 설치, QA 서명, APK |
| Release, 내부·비공개 | 정식 ID 및 AdMob의 테스트 모드 | 정식 패키지, 업로드 서명, Play App Signing으로 배포 |
| Release, 프로덕션 | 승인 후 활성화한 정식 광고 | 검증한 번들 승격 또는 증가한 versionCode의 새 번들 |

내부 테스트 트랙은 AdMob 테스트 모드를 자동으로 활성화하지 않는다. AdMob에서 앱 버전 또는 기기를 테스트 대상으로 등록하고 `Test Ad` 표시를 확인한다. [AdMob 테스트 광고](https://developers.google.com/admob/android/test-ads)

## Google Play 및 AdMob 정책 검토

| 항목 | 상태 | DROP에 적용할 검토 |
| --- | --- | --- |
| Target API | 완료 | API 36을 적용했다. Console의 최신 경고를 업로드 때 확인한다. [Target API](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en) |
| AAB와 16KB | 완료 | AGP 8.13.0이다. 검사한 Debug 패키지에서 네이티브 `.so`가 발견되지 않았다. 실제 Release 번들의 네이티브 인벤토리를 다시 검증한다. 라이브러리가 추가되면 CI가 16KB ZIP 정렬 설정과 64비트 ELF `LOAD` 정렬을 검사하며 16KB 시스템에서도 실행한다. [16KB 지원](https://developer.android.com/guide/practices/page-sizes) |
| 권한 | 완료 | 직접 사용은 인터넷, 네트워크 상태, 진동이다. 병합 Manifest에는 Google 광고 ID와 Android AdServices, SDK의 백그라운드 보조 권한 등이 포함된다. AAB 검사에서 합의된 권한 목록과 실제 Manifest를 대조한다. 사진 선택·공유는 시스템 Sharesheet와 FileProvider를 사용한다. [SDK 데이터 공개](https://developers.google.com/admob/android/privacy/play-data-disclosure) |
| 광고 배치 | 출시 차단 문제 | Google은 사용자가 계속 조작하는 게임 화면의 광고와 조작 요소에 바로 인접한 배너를 특히 경고한다. DROP은 하단 고정 위치, 32dp 비활성 여백, Android 네이티브 입력 분리를 적용한다. 실제 단위의 수익 광고 활성화 전 작은 화면과 큰 화면에서 양방향 영역 횡단 제스처, 재도전 및 접근성을 검토한다. AdMob 정책 지원을 통해 배치 검토가 필요한지 PM이 결정하고 요구되는 변경은 PM 승인을 받는다. [Google 배너 안내](https://support.google.com/admob/answer/6128877) · [광고 간섭 정책](https://support.google.com/publisherpolicies/answer/11035030) |
| 개인정보 및 Data safety | PM 설정 필요 | 공개 방침을 바탕으로 실제 사용 지역, SDK 설정, 광고 파트너와 데이터 흐름에 맞춰 수집·공유·목적을 선언한다. Android 광고 ID, 대략적 위치, 상호작용, 진단과 기기에만 남는 기록을 구분한다. v0.13.0에서 없어지는 구매 내역은 다른 활성 배포 빌드의 데이터 흐름까지 확인한 뒤 선언에 반영한다. 공개 등록 내용은 배포 전 앱과 대조한다. [User Data](https://support.google.com/googleplay/android-developer/answer/10144311) · [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469) · [Google SDK 데이터](https://developers.google.com/admob/android/privacy/play-data-disclosure) |
| 광고 선언, 대상 연령, 등급 | PM 설정 필요 | **Ads → Contains ads**와 **App access**를 실제 앱으로 확인한다. 연령 그룹을 확정하고 IARC 콘텐츠 설문에 실제 콘텐츠, 온라인 기능, 인앱 구매 제공 여부를 반영한다. 아동을 포함하는 선택에는 Families 광고 SDK 적격성, 연령 확인 및 아동·미상 사용자에 대한 처리 검토가 필요하다. 코드와 문서만으로 대상 연령 또는 등급을 선언하지 않는다. [App content](https://support.google.com/googleplay/android-developer/answer/9859455) · [대상 연령](https://support.google.com/googleplay/android-developer/answer/9867159) |
| UMP | 실제 계정 테스트 필요 | AdMob Privacy & messaging에서 적용 지역의 메시지를 구성한다. EEA·영국·스위스, 정책이 요구되는 미국 주 등 실제 대상 지역과 테스트 설정을 확인한다. 수락, 거부, Privacy options에서 재변경, 동의 조회 실패, 비행기 모드의 게임 진행을 관찰한다. [UMP](https://developers.google.com/admob/android/privacy) · [유럽 지역 안내](https://developers.google.com/admob/android/privacy/gdpr) |
| 비공개 테스트 자격 | PM 설정 필요 | 2023-11-13 이후 만든 신규 개인 개발자 계정은 해당되는 경우 12명 이상이 14일 이상 연속으로 opt-in한 비공개 테스트를 마친 뒤 프로덕션 접근 권한을 신청한다. 대시보드의 적용 요건과 테스트 참여·피드백을 직접 확인한다. [신규 개인 계정 요건](https://support.google.com/googleplay/android-developer/answer/14151465) |

### v0.13.0 업데이트 및 배너 진단

- 같은 패키지·동일 서명의 v0.12.1에 v0.13.0을 덮어쓴다. 최고 기록, 일별 점수, 설정과 광고 동의 상태를 유지한다. 과거 구매 권한 전용 저장소만 정리한다. 출시 후보의 QA 비교 실행은 `previous_run_id=47736532579`, `verify_test_banner=true`로 실행한다. 온라인 테스트는 기존 Debug 앱에서 실제 모의 구매를 수행하고 업데이트한 뒤 테스트 배너가 요청·로드됐는지 확인한다.
- Play에서 업데이트한 Galaxy S25 Ultra에서도 먼저 홈에서 정상적인 UMP 절차를 마친 뒤 플레이와 결과를 확인한다. 과거 테스트 구매 기기에서도 동일하게 실행한다. `adb logcat -v threadtime -s DropAds:I`로 네트워크 상태, UMP, SDK 초기화, 요청·응답과 로딩 오류 코드를 확인할 수 있다. DROP의 진단 메시지는 SDK 원문 오류, 광고·기기 ID, IP, 요청·응답 본문을 기록하지 않는다.
- 운영 광고 미노출이 이어지면 UMP `canRequestAds`, `Banner request started`와 로딩 코드, AdMob의 현재 패키지 연결 및 앱 승인 상태를 대조한다. [Google 광고 요청 오류](https://developers.google.com/admob/android/ad-load-errors)

## 공식 웹페이지와 앱 스토어 자료

- 공식 URL은 [웹 게임](https://drop.dhkang9503.workers.dev/), [앱 소개](https://drop.dhkang9503.workers.dev/app.html), [개인정보 처리방침](https://drop.dhkang9503.workers.dev/privacy.html), [서비스 이용약관](https://drop.dhkang9503.workers.dev/terms.html), [고객 지원](https://drop.dhkang9503.workers.dev/support.html)이다. 법적 문서는 영어를 기본으로 하고 같은 페이지에 한국어판을 제공한다. 승인된 스토어 주소는 공개 후 `public/app.html`에 추가한다.
- [app-ads.txt](https://drop.dhkang9503.workers.dev/app-ads.txt)는 등록된 게시자 `pub-9209199149355545`의 Google DIRECT 레코드를 제공한다. PM은 AdMob에서 복사한 스니펫과 줄 전체를 대조하고 Play 스토어 개발자 웹사이트에 이 주소의 호스트를 등록한다. AdMob 도움말은 크롤러가 등록 도메인 또는 첫 번째 하위 도메인을 확인한다고 안내한다. [Public Suffix List](https://publicsuffix.org/list/public_suffix_list.dat) 기준으로 `workers.dev`가 공개 접미사이므로 `drop.dhkang9503.workers.dev`는 `dhkang9503.workers.dev`의 첫 번째 하위 도메인에 해당한다. 이 해석은 실제 계정 확인과 별개다. 사이트 연결 후 AdMob의 확인 상태와 크롤링 URL을 점검하고, 해당 호스트가 거부되는 경우 소유 도메인 또는 지원되는 공식 호스트를 선택한다. [AdMob 크롤러 규칙](https://support.google.com/admob/answer/9363762)
- `src/share-link.ts`에서 공유 주소와 Android 설정의 공식 링크를 관리한다. 앱 소개의 이미지는 아래 Android 캡처에서 제작한 경량 웹용 이미지다.
- PM은 출시 지역별 개인정보 및 개발자 표시 요건을 검토한다. 개인 Play 계정은 법적 이름·국가·개발자 이메일이 스토어에 표시될 수 있으며, 수익화 시 Google이 전체 주소를 표시한다고 안내한다. 일부 배포 지역은 주소·전화 또는 거래자 고지가 추가로 필요하다. 해당 지역과 계정 유형을 확인한 뒤 Play Console에서 처리한다. [Play 개발자 표시 정보](https://support.google.com/googleplay/android-developer/answer/13628312?hl=en)
- 제출 그래픽은 512×512 32비트 PNG 앱 아이콘, 1024×500 24비트 불투명 PNG Feature graphic, 실제 Android 앱의 세로 캡처다. Play Store용 스크린샷은 RGB PNG로 색상 모드만 변환한다. 게임 화면에 홍보 문구, 기기 프레임 또는 합성된 UI를 추가하지 않는다. [Play 그래픽 규격](https://support.google.com/googleplay/android-developer/answer/9866151?hl=en)
- [전화 스크린샷 6장](play-store/images/phone)은 v0.12.0을 실행한 API 36 에뮬레이터의 1080×1920 캡처다. 홈, 첫 블록 안내, 노을에서의 플레이, 숲에서의 플레이와 가장자리 조준, 결과 화면 순이다. 여섯 화면에 구매 UI가 없어 등록용으로 유지한다. [Android 원본 캡처](https://github.com/dhkang9503/drop/actions/runs/47329839472/artifacts/15839768767)

### Search Console URL-prefix 인증

1. Search Console의 **속성 추가 → URL 접두어**에 `https://drop.dhkang9503.workers.dev/`를 입력한다. **HTML 파일** 방법을 펼치고 해당 화면에서 발급한 파일을 다운로드한다.
2. 발급 파일의 이름과 내용을 그대로 유지해 `public/`에 추가하고 main에 반영한다. Cloudflare 배포 후 인증 화면의 파일 URL을 로그인하지 않은 브라우저에서 열어 리디렉션 없는 HTTP 200과 원본 내용을 확인한다. Wrangler는 이름이 일치하는 HTML 파일을 직접 응답하고 게임 서비스 워커는 이 경로를 캐시하지 않는다.
3. Search Console에서 **확인**을 눌러 소유권을 확인한다. 확인 후에도 해당 파일을 루트에서 계속 제공한다. [Google HTML 파일 인증](https://support.google.com/webmasters/answer/9008080?hl=ko)

## Play Console 진행 순서

1. **개발자 등록과 앱 생성**, 계정 확인 후 Play Console의 **Create app**에서 DROP, Game, Free, 기본 언어를 입력한다. 등록 언어별 문구와 자료를 준비한다. 테스트 트랙 제출과 법적 선언은 PM이 승인 후 수행한다.
2. **Play App Signing과 등록 정보**, 업로드 인증서와 정식 Application ID를 확인한다. 승인된 개인정보 처리방침 URL, 앱 지원 정보, 설명과 그래픽을 입력한다. **App content**의 광고, 앱 액세스, 대상 연령, 등급, Data safety를 실제 내용대로 작성한다.
3. **내부 테스트**, **Testing → Internal testing**에서 이메일 목록과 테스터 참여 주소를 관리한다. 내부 테스트는 앱당 최대 100명이다. 승인된 AAB를 올리고 다운로드·설치, 지역별 UMP, 기존 기록과 설정 보존, 테스트 배너를 확인한다. 스토어 리뷰나 정식 판매를 시작하는 작업과 구분한다.
4. **비공개 테스트**, **Testing → Closed testing**에서 트랙, 대상 국가, 테스트 그룹 또는 목록을 확정한다. 테스터가 참여 링크로 직접 opt-in하도록 하고 동의와 비공개 피드백을 관리한다. 설치·세션·충돌·광고 오클릭·접근성 피드백을 모아 수정 내역을 남긴다.
5. **프로덕션 권한**, 계정에 해당되는 테스트 요건을 충족하면 실제 참여와 피드백을 근거로 Console 대시보드에서 신청한다. 승인된 뒤에도 실제 출시와 수익 광고 활성화는 별도의 PM 결정에 따른다. [트랙 설정](https://support.google.com/googleplay/android-developer/answer/9845334?hl=en) · [출시 권한 요건](https://support.google.com/googleplay/android-developer/answer/14151465)

### PM이 수정할 선언과 설정

- **Pricing**에서 무료 상태를 확인한다. **Monetize with Play → One-time products**의 `remove_ads` 구매 옵션은 비활성 상태로 유지한다. 과거 유료 주문이 있다면 주문 내역과 기존 구매자 안내를 별도로 확인한다.
- **Store settings / App content**에서 **Contains ads**를 유지한다. 등록 문구와 출시 노트에서 구매·복원 안내를 제거한다. 콘텐츠 등급 설문에 앱 내 구매 관련 응답이 있다면 새 버전과 일치하도록 수정한다.
- **Data safety**와 개인정보처리방침 URL을 점검한다. 구매 정보 항목은 이전 버전을 포함한 현재 배포 범위를 기준으로 갱신하고, AdMob·UMP의 데이터 수집·공유 선언과 광고 ID 관련 선언을 유지한다. **App access**, 대상 연령 및 배포 지역은 실제 운영과 대조한다. [데이터 보안](https://support.google.com/googleplay/android-developer/answer/10787469) · [앱 콘텐츠](https://support.google.com/googleplay/android-developer/answer/9859455)
- **AdMob**의 기존 앱 ID·단위 ID, UMP 메시지, 앱 준비 상태 및 `app-ads.txt` 크롤링 상태를 점검한다. Play Console에서 테스트 트랙에 AAB를 올린 뒤 실기기로 검증한다.

## 검증 기록

회귀 결과, 스크린샷 출처와 APK 확인 링크는 해당 PR과 CI Artifact에 연결한다. 코드와 QA 디바이스로 검증할 수 있는 항목의 범위는 초기 실행, 화면 안전 영역, 터치와 타이머, 오프라인, 음악·햅틱 호출, 날짜별 기록, 이미지 공유·취소, 테스트 배너와 구 구매 상태 업데이트, 백그라운드 전환 및 반복 실행이다. 실기기와 실제 계정으로 확인할 세부 항목은 위 표를 따른다.

- 56개 단위 테스트, Vite 프로덕션 빌드, Cloudflare 드라이런, 모바일 화면에서 공식 웹페이지의 링크 동작을 로컬에서 확인했다.
- 고정 서명 v0.11.0을 비행기 모드에서 설치하고 10점을 기록했다. 다른 CI 실행의 고정 서명 v0.12.0으로 덮어쓴 후 기록·설정·쿨다운이 유지됐다. [기준 빌드](https://github.com/dhkang9503/drop/actions/runs/47332369476) · [검증 빌드](https://github.com/dhkang9503/drop/actions/runs/47355323319) 앱 서명이 다른 과거 테스트 APK와 실제 Play 배포 APK의 업데이트는 각 설치의 인증서와 배포 경로에서 확인한다.
- Google 테스트 배너 검사에서 광고 로딩 대기 중 타이머가 먼저 진행됐고, 같은 에뮬레이터의 비행기 모드 시험 뒤 네이티브 광고 로딩이 불안정했다. `verify_test_banner`를 켜면 오프라인 AOSP 검사와 온라인 Google APIs 검사를 별도 에뮬레이터에서 함께 실행한다. 온라인 검사는 네트워크와 실제 SDK 로딩을 기다리고, 착지 및 광고 경계 제스처를 확인할 때 WebView 게임 시계를 제어한다. 두 환경에서 DROP 프로세스의 충돌과 ANR을 별도로 검사한다.
- 로컬 엔진 부하 시험은 60초를 완료했다. 플랫폼의 실제 기기 성능과 배터리 사용량은 이 결과에 포함되지 않는다.
- v0.13.0 AAB 검증은 업로드 서명, 패키지·버전, 두 운영 광고 ID의 일치와 Billing 권한·SDK·공개키 필드·구매 UI 부재를 검사한다. 네이티브 라이브러리가 들어가면 16KB 정렬도 검사한다.
