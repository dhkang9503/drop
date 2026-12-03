# DROP

한 블록씩 조준하고 떨어뜨려 탑을 쌓는 모바일 웹 게임입니다. [기준 명세](docs/PRD.md)와 [JOURNEY v0.3](docs/JOURNEY-V3.md)를 참고하세요.

## 실행

```sh
npm ci
npm run dev
```

게임 화면을 좌우로 스와이프하면 블록이 움직이고, 탭하면 낙하합니다.

- **JOURNEY**에서 8층씩 쌓아 여섯 풍경을 발견합니다. 스테이지 완료 시 체크포인트가 저장되며, 시작 화면의 스테이지 목록에서 이전 환경을 다시 플레이할 수 있습니다.
- **CLASSIC**은 무한 모드입니다. **DAILY**의 시드는 UTC 날짜로 결정됩니다. 두 모드는 v0.2 규칙과 기록을 유지합니다.
- 최초 온라인 방문 후 서비스 워커가 설치되면 세 모드와 풍경 컬렉션, 탑 갤러리를 오프라인에서 사용할 수 있습니다. 설정에서 로컬 플레이 데이터를 JSON 파일로 내보낼 수 있습니다.

## 타이머 비교

출시 기본값은 Standard입니다. 개발 및 PM 비교는 `/?pressure=control&seed=107`처럼 URL을 사용합니다. `control`, `relaxed`, `standard`, `intense`에 같은 숫자 Seed를 지정하면 같은 블록 조건을 비교할 수 있습니다. 실험 모드·시드의 저장 공간은 출시 기록과 분리됩니다. DAILY는 UTC 날짜의 Seed를 계속 사용합니다.

## 검증과 콘텐츠

```sh
npx playwright install --with-deps chromium
npm run lint
npm run typecheck
npm test
npm run test:e2e
npm run build
npm run test:production
npm run stress
npm run sim
npm run sim:journey
npm run sim:pressure
npm run promo:render
```

- 브라우저 테스트는 Playwright와 Chromium 터치 에뮬레이션으로 실행합니다. 로컬 Chromium을 지정하려면 `DROP_CHROMIUM`에 실행 파일 경로를 설정합니다.
- `npm run stress -- --soak`는 동일한 엔진에 60초간 부하를 걸고 메모리를 기록합니다. 시뮬레이션과 스트레스 결과는 `work/reports/`에 저장됩니다.
- FFmpeg이 설치되어 있으면 `npm run promo:render`로 자동 플레이 리플레이에서 세로 MP4, 한국어·영어 게시 문구, 리플레이 JSON을 생성합니다. 기본으로 TIME PRESSURE 영상 세 편을 생성하며, 결과는 `work/promo/`에 저장됩니다. 특정 영상만 만들려면 `npm run promo:render -- journey-orbit`처럼 이름을 지정합니다.
- 로컬에서 `npm run build` 후 `npm run preview -- --port 3000`을 실행하면 `npm run capture:mobile`과 `npm run measure`로 모바일 에뮬레이션 녹화 및 성능 측정을 재현할 수 있습니다. 다른 주소는 `DROP_TEST_URL`로 지정합니다.

## 구현 구조

- `src/engine/`은 상태 전이, 해석적 자유낙하, 착지 규칙 및 점수를 관리합니다. 논리 단위의 월드 좌표와 프레임 경과 시간을 사용합니다.
- `src/input/`, `src/render/`, `src/audio/`, `src/ui/`는 포인터 입력, 2.5D Canvas, 합성음과 진동, 화면을 담당합니다.
- `src/storage/`는 CLASSIC과 DAILY의 확정 착지, JOURNEY 스테이지 체크포인트와 컬렉션을 각기 저장합니다. `src/replay/`는 시간순 조작과 블록 선택을 해당 버전의 엔진으로 재현합니다.
- `src/bots/`의 자동 플레이 봇과 `scripts/promo/` 렌더러는 플레이와 동일한 엔진을 사용합니다. 배경과 입자는 별도의 절차적 시드를 사용합니다.

## 배포

GitHub Actions는 회귀 테스트, 홍보 영상, Cloudflare 배포용 워크플로를 제공합니다. Cloudflare Workers Static Assets 설정 파일은 `wrangler.jsonc`입니다. 로컬 배포 설정은 `npm run build && npx wrangler deploy --dry-run`으로 검증할 수 있습니다.

자동 배포를 사용하려면 운영 환경의 `CLOUDFLARE_API_TOKEN` 및 `CLOUDFLARE_ACCOUNT_ID` 시크릿과 저장소 변수 `DROP_AUTODEPLOY=true`를 구성합니다. `main`의 배포 작업은 빌드와 프로덕션 스모크 테스트 통과 후 실행됩니다.
