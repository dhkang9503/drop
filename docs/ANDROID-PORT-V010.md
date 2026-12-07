# DROP v0.10.0 Android

이 문서는 v0.10.0 당시의 패키지와 빌드를 기록한다. 현재 Android 패키지와 출시 절차는 [출시 체크리스트](RELEASE-CHECKLIST.md)를 따른다.

## 실행 구조

웹의 v0.9.1 엔진과 Canvas, 입력, 난이도, 합성 음악, 공유 카드를 Android에서 재사용한다. Vite의 Android 모드는 영어 문자열과 Capacitor 어댑터를 선택하고 `dist-android/`를 앱에 복사한다. 앱은 내장 리소스를 Capacitor의 로컬 오리진에서 읽는다. Android 패키지에는 웹 서비스 워커와 인터넷 접근 권한이 없다. 기존 웹 모드는 한국어 UI, 웹 저장, 브라우저 공유와 Cloudflare 서비스 워커를 계속 사용한다.

Android에서는 Preferences에 버전이 있는 스냅샷을 순차 저장한다. 최근 착지 저널과 확정 기록을 같은 저장 단위로 기록해 중간 저장 상태에서도 점수를 복구할 수 있다. 새 프로세스는 홈부터 시작하고 웹 브라우저와 앱의 데이터는 독립적이다.

네이티브 공유는 결과 화면에서 공유를 누르면 1080×1350 PNG를 생성해 캐시에 저장하고 FileProvider로 공유 시트에 전달한다. 수신 앱이 읽을 수 있도록 최근 파일을 남기고 24시간 이상 지난 파일을 캐시 정리 때 제거한다. 파일 저장 대체 경로는 Android 문서 선택기를 사용한다. Android 생명주기와 오디오 포커스 변화를 게임 일시정지에 연결하고, 시스템 뒤로가기와 햅틱은 앱 어댑터에서 처리한다.

## 빌드

| 항목 | 값 |
| --- | --- |
| Application ID | `com.dhkang9503.drop` |
| 테스트 APK ID | `com.dhkang9503.drop.debug` |
| 버전과 코드 | `0.10.0` / `1000` |
| Capacitor / AGP / Gradle | 8.6.3 / 8.13.0 / 8.14.3 |
| JDK / Android SDK | JDK 21 / 컴파일 및 타깃 API 36 |
| 최소 Android | Android 7.0 / API 24와 업데이트된 시스템 WebView |

API 36은 2026년 8월부터 적용된 Google Play 신규 앱·업데이트 기준을 따른다. API 24는 Capacitor 8의 지원 하한이다. 오래된 Android에서 시스템 WebView도 업데이트되어 있어야 한다. 공식 기준은 [Google Play 타깃 SDK](https://developer.android.com/google/play/requirements/target-sdk)와 [Capacitor 8](https://capacitorjs.com/docs/updating/8-0)에서 확인할 수 있다.

```sh
npm ci
sdkmanager 'platform-tools' 'platforms;android-36' 'build-tools;35.0.0'
npm run android:sync
(cd android && ./gradlew assembleDebug)
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

GitHub Actions의 **DROP Android → Artifacts**에서 `DROP-0.10.0-<commit>-debug`를 내려받은 뒤 압축을 풀고 `.apk`를 Android 기기에서 연다. 필요한 경우 APK를 연 앱에만 Android의 설치 권한을 부여한다. USB 디버깅을 켠 기기에서는 `adb install -r DROP-0.10.0-<commit>-debug.apk`로도 설치할 수 있다. 아티팩트에는 패키지 메타데이터, 서명 지문, SHA-256이 함께 들어 있다.

### 반복 설치에 쓰는 서명

설치된 APK의 업데이트에는 같은 `.debug` ID와 같은 서명 인증서가 필요하다. 테스트 전용 키스토어와 별도 백업을 관리하고, GitHub Actions의 `DROP_ANDROID_DEBUG_KEYSTORE_B64`, `DROP_ANDROID_DEBUG_STORE_PASSWORD`, `DROP_ANDROID_DEBUG_KEY_ALIAS`, `DROP_ANDROID_DEBUG_KEY_PASSWORD`에 설정하면 이후에도 같은 인증서로 서명된다. 로컬 빌드는 첫 번째 값 대신 `DROP_ANDROID_DEBUG_KEYSTORE`에 키스토어 파일의 절대 경로를 설정한다.

이 시크릿을 설정하지 않은 워크플로는 해당 러너의 기본 디버그 키를 사용한다. 이 APK는 신규 설치할 수 있다. 다른 CI 실행에서 생성된 키로 바꿀 경우 기존 APK 위에 설치되지 않을 수 있으므로, 데이터를 보존하려면 설치 전 `signature.txt`의 인증서 SHA-256을 비교한다. Google Play용 키스토어는 이 구성과 분리한다.

## 검증 경로

- 웹 회귀는 기존 Vitest, Playwright Chromium·WebKit, 프로덕션 스모크 스위트를 사용한다.
- Android 스모크에서 APK를 비행기 모드 에뮬레이터에 설치한다. 실제 Android 터치로 10층 FOREST까지 플레이하고, PERFECT 보상, 뒤로가기, 백그라운드와 타이머, 네이티브 공유 시트, PNG 규격, 기록·설정 저장을 확인한다. 같은 서명의 APK를 `adb install -r`로 다시 설치해 데이터 보존을 확인한다.
- 물리 기기에서는 카메라 홀과 일시적으로 드러나는 시스템 바, 3버튼과 제스처 내비게이션, 60·90·120Hz 렌더링, 전화와 블루투스 오디오 전환, 햅틱 강도와 카카오톡·SNS 수신을 확인한다. 소프트웨어 에뮬레이터의 프레임률과 실행 시간은 실제 스마트폰 성능을 대표하지 않는다.
