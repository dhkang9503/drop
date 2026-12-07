# DROP v0.11 수익화 검증 및 출시 설정

이 문서는 v0.11의 보관 기록이다. v0.13.0의 배너 전용 정책과 운영 절차는 [출시 체크리스트](../RELEASE-CHECKLIST.md)를 따른다.

Android는 Google Mobile Ads SDK 25.5.0, UMP 4.0.0, Google Play Billing 9.1.0을 최소 API 24의 Capacitor 앱에 작은 네이티브 브리지로 연결한다. 웹은 기존 임시 배너를 사용한다. 앱 ID와 광고 단위는 Debug의 Google 공식 데모 설정과 Release의 게시자 설정으로 분리한다. [Google SDK 설치](https://developers.google.com/admob/android/quick-start) · [고정 크기 배너](https://developers.google.com/admob/android/banner/fixed-size) · [테스트 광고](https://developers.google.com/admob/android/test-ads) · [UMP](https://developers.google.com/admob/android/privacy) · [Play Billing](https://developer.android.com/google/play/billing/integrate)

## 배너와 게임 입력

- Android의 배너는 320×50dp 네이티브 뷰다. 화면 아래 안전 영역에 고정하고, 광고 위에 32dp 비활성 영역을 둔다. 플레이와 결과 사이에는 동일 배너를 유지한다. 앱이 백그라운드에 있거나 광고가 보이지 않을 때 뷰를 일시정지한다.
- Android 루트는 한 번 시작된 제스처를 초기 터치를 받은 뷰에 유지한다. 게임에서 시작한 제스처는 광고로 전달되지 않고, 광고 영역에서 시작한 입력은 Canvas에 전달되지 않는다.
- 로드·동의·네트워크 상태는 플레이 공간의 크기를 바꾸지 않는다. 표시 가능한 네이티브 배너가 없을 때 영역을 비워 둔다. SDK가 광고 단위의 자동 갱신을 처리하며, 연결이 실제로 복구됐을 때 네트워크 오류로 실패했던 요청만 다시 시작한다.
- 네이티브 광고로 외부 화면이 열리면 게임을 일시정지한다. 구매가 확인되면 광고 뷰를 닫고, 플레이 중 확보한 공간은 다음 플레이에서 해제한다.
- **실제 송출 전 PM 확인.** Google은 사용자가 지속적으로 조작하는 게임 화면과 버튼에 가까운 배너에서 우발 클릭이 생길 수 있다고 안내한다. 위 구현은 고정 배치, 네이티브 입력 분리, 비활성 여백을 적용했다. 여러 화면 크기에서 재도전 버튼과 배너의 실제 간격, 빠른 스와이프, 시스템 제스처, 광고 터치가 오클릭을 유발하지 않는지 확인하고, 필요하면 AdMob 지원을 통해 배치를 검토한다. 허용 여부 또는 여백 변경이 필요한 경우 PM과 결정한다. [배너 배치 가이드](https://support.google.com/admob/answer/6128877?hl=en) · [권장 배치](https://support.google.com/admob/answer/6275335?hl=en)

## 광고 동의 및 개인정보

UMP가 광고 요청 가능 상태를 제공하며, 필요한 초기 동의 양식은 홈에서 표시한다. 개인정보 옵션이 필요하다고 UMP가 보고할 때 설정에서 **Privacy options**를 제공한다. SDK 초기화와 광고 요청에는 동의 상태를 적용한다. 개발자와 연락처, 효력일 및 데이터 처리는 공식 영·한 방침에 기록한다. [DROP 개인정보 처리방침](https://drop.dhkang9503.workers.dev/privacy.html) · [UMP 설정](https://developers.google.com/admob/android/privacy) · [SDK Data safety 공개 안내](https://developers.google.com/admob/android/privacy/play-data-disclosure)

## 구매 상태

`remove_ads`는 비소모성 일회성 상품이다. 구매 가격은 Play ProductDetails의 현지 가격을 표시한다. 결제 완료 후 상품·서명·패키지를 확인하고 Play의 구매 확인을 마친 뒤 광고를 제거한다. 결제 대기 상태는 권한을 부여하지 않는다. 성공적으로 조회한 권한 목록을 복원·재개 시 적용한다. 통신 오류에는 마지막으로 검증한 영수증을 유지한다.

이 버전은 서버 없이 Play의 서명된 영수증을 기기에서 확인한다. 루팅이나 수정된 클라이언트의 상태 변경을 막거나 오프라인 상태의 계정 변경·환불을 즉시 파악할 수는 없다. 환불은 Play에 연결해 성공적으로 구매 목록을 조회할 때 반영된다. 출시 환경에서 더 신속한 권한 회수가 필요하면 최소 백엔드에서 Play Developer API로 구매 토큰을 검증·확인하고 RTDN 또는 Voided Purchases API를 처리한다. 서버 자격 증명은 앱에 포함하지 않는다. [Google 구매 보안 권장사항](https://developer.android.com/google/play/billing/security)

## PM이 설정할 항목

1. **AdMob**에 정식 앱의 Android App ID와 320×50 배너 단위를 등록한다. 자동 갱신과 필요한 지역의 UMP 메시지를 구성한다. 정식 APK의 Gradle 설정에 `dropAdMobAppId`와 `dropAdMobBannerId`를 넣는다. 출시 빌드의 검사에서 Google 데모 ID를 거부한다.
2. **Play Console**에 정식 패키지 `com.draftlabs.drop`을 사용하고, `remove_ads`라는 비소모성 일회성 상품 **Remove Ads**를 활성화한다. 한국 목표가는 ₩3,300이며 실제 가격은 Console에서 지정한다. Play의 RSA 공개 키를 Gradle의 `dropPlayBillingPublicKey`에 설정한다. 내부 테스트 트랙과 라이선스 테스터를 준비하고 동일한 Play 계정으로 설치한다. `.debug` 패키지는 모의 결제를 사용하므로 정식 상품과 연결되지 않는다.
3. **App content**에서 광고 포함 여부, 대상 연령, 콘텐츠 등급, Data safety를 직접 결정해 제출한다. 아동 또는 혼합 연령을 선택하면 Families 요구사항과 SDK 광고 정책을 별도로 적용한 뒤 출시한다. [Play 앱 콘텐츠 설정](https://support.google.com/googleplay/android-developer/answer/9859455)
4. **웹**에 승인된 `/privacy.html`을 제공한다. AdMob이 안내한 판매자 레코드로 `public/app-ads.txt`를 만들어 도메인 루트에 배포하고 Play 스토어 개발자 웹사이트를 그 도메인으로 등록한다. 이 저장소의 예제는 입력 형식 확인용이다. [AdMob app-ads.txt 설정](https://support.google.com/admob/answer/9363762)
5. **고정 테스트 서명**은 [Android v0.10.1 서명 가이드](../ANDROID-POLISH-V0101.md)에 따라 등록한다. 동일 `.debug` 패키지와 인증서에서 versionCode `1100`으로 올린다. 기존 키를 확보하지 못해 인증서가 다르면 처음 한 번 재설치가 필요할 수 있다.

## 테스트 방법

- `npm run test:monetization`은 Android 모드의 모바일 Chromium에서 배너 공간, Mock Billing, 광고 해제 후 좌표, 복원·환불 및 오프라인 권한을 검증한다. 개발 브라우저에서만 `?mockBilling=success` 등의 시나리오를 선택할 수 있다.
- Android Debug의 네이티브 Mock은 앱을 종료한 기기에서 `adb shell am start -n com.draftlabs.drop.debug/com.draftlabs.drop.MainActivity --es drop_mock_billing success`로 선택한다. `success`, `failed`, `cancelled`, `pending`, `restore`, `refund`, `offline`을 사용할 수 있다. 영구 보유 상태는 같은 Debug 설치의 모의 결제 전용 저장소에 유지한다.
- `DROP Android`의 고정 서명 기본 정책은 기존과 같다. 고정 설정이 아직 없으면 명시적 수동 입력 `allow_temporary_signing`으로 신규 설치 전용 Artifact를 만들 수 있다. CI 런 간 업데이트 증명에는 고정 인증서와 `previous_run_id`가 필요하다.
- 정식 Play 결제, 환불, UMP 지역별 메시지, 실제 네트워크 로그와 실제 배너의 터치 검증은 기기·계정 테스트를 통해 확인한다.
