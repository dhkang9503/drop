# DROP

한 블록씩 조준하고 떨어뜨려 탑을 쌓는 모바일 웹 게임입니다. [Share & Final Polish v0.9.1](docs/SHARE-POLISH-V091.md) · [Beyond the Sky v0.9](docs/BEYOND-THE-SKY-V9.md) · [기준 명세](docs/PRD.md)

## 실행

```sh
npm ci
npm run dev
```

게임 화면을 좌우로 스와이프하면 블록이 움직이고, 탭하면 낙하합니다.

- **PLAY**는 0층에서 시작하는 무한 플레이입니다. 10층마다 풍경이 바뀌고 190층부터 COSMOS가 이어집니다. 홈의 기록에서 현지 날짜별 최고 점수를 확인할 수 있습니다.
- 매 게임 첫 블록의 화살표와 손가락이 조작을 알려 줍니다. 최초 플레이의 첫 블록은 직접 떨어뜨릴 때까지 기다립니다. 설정에서 다음 바람 안내와 앱 버전을 확인할 수 있습니다.
- 결과의 공유 버튼으로 4:5 PNG 카드를 전송할 수 있습니다. 파일 공유가 없는 브라우저에서는 PNG 저장과 게임 링크 복사를 사용할 수 있습니다.
- 첫 온라인 방문으로 서비스 워커를 설치하면 오프라인 플레이, 날짜 기록, 결과 카드 생성을 사용할 수 있습니다.
- 음악과 바람은 브라우저에서 합성됩니다. 68 BPM의 피아노 선율을 여섯 환경의 패드와 음색으로 변주합니다. 음악과 효과음의 음량과 음소거는 설정에서 따로 조절할 수 있습니다.

## 하단 테스트 배너

게임과 결과에서 하단의 320×50px 가상 배너를 확인할 수 있습니다. 화면이 작으면 자동으로 숨깁니다. 개발 서버 또는 빌드에 `VITE_DROP_TEST_BANNER=false`를 지정하면 배너를 끌 수 있습니다.

## 검증과 콘텐츠

```sh
npx playwright install --with-deps chromium webkit
npm run lint
npm run typecheck
npm test
npm run test:e2e
npx playwright test --config playwright.mobile.config.ts
npm run build
npm run test:production
npm run stress
npm run sim:endless
```

- 브라우저 테스트는 Playwright와 Chromium 터치 에뮬레이션으로 실행합니다. 로컬 Chromium을 지정하려면 `DROP_CHROMIUM`에 실행 파일 경로를 설정합니다.
- `npm run stress -- --soak`는 동일한 엔진에 60초간 부하를 걸고 메모리를 기록합니다. 시뮬레이션과 스트레스 결과는 `work/reports/`에 저장됩니다.
- 모바일 검증은 Chromium과 WebKit 터치 에뮬레이션을 사용하며 영상 녹화 설정은 꺼져 있습니다. 홍보 영상 생성 코드는 출시 준비에 사용하도록 보존합니다.

## 구현 구조

- `src/engine/`은 상태 전이, 해석적 자유낙하, 착지 규칙 및 점수를 관리합니다. 논리 단위의 월드 좌표와 프레임 경과 시간을 사용합니다.
- `src/input/`, `src/render/`, `src/audio/`, `src/ui/`는 포인터 입력, 2.5D Canvas, 합성음과 진동, 화면을 담당합니다.
- `src/storage/`는 현지 날짜의 최고 기록과 설정을 저장합니다. `src/replay/`는 기록 당시의 규칙 버전으로 시간순 조작을 재현합니다.
- `src/bots/`의 자동 플레이 봇과 `scripts/promo/` 렌더러는 플레이와 동일한 엔진을 사용합니다. 배경과 입자는 별도의 절차적 시드를 사용합니다.

## 배포

GitHub Actions는 회귀 테스트, 홍보 영상, Cloudflare 배포용 워크플로를 제공합니다. Cloudflare Workers Static Assets 설정 파일은 `wrangler.jsonc`입니다. 로컬 배포 설정은 `npm run build && npx wrangler deploy --dry-run`으로 검증할 수 있습니다.

공개 사이트는 Cloudflare Workers Builds의 `main` 연동으로 배포됩니다. 별도의 GitHub Actions 배포를 사용할 때는 운영 환경의 `CLOUDFLARE_API_TOKEN` 및 `CLOUDFLARE_ACCOUNT_ID` 시크릿과 저장소 변수 `DROP_AUTODEPLOY=true`를 구성합니다.

Android QA APK, Play 업로드 AAB, 스토어 등록 자료와 필요한 서명·계정 설정은 [출시 체크리스트](docs/RELEASE-CHECKLIST.md)를 참고하세요.
