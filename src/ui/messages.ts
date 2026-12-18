export const androidBuild = import.meta.env.MODE === 'android'

const ko = {
  gameArea: 'DROP 게임 영역', settings: '설정', records: '기록', playArea: '플레이',
  score: '현재 점수', aimTime: '조준 시간', pause: '일시정지', completedTower: '완성된 탑',
  finalScore: '최종 블록 수', bestStreak: '최대 연속', retry: '다시 플레이', share: '공유',
  home: '홈으로', shareTitle: '결과 공유', saveImage: 'PNG 이미지 저장', address: '게임 주소',
  copyLink: '링크 복사', close: '닫기', resume: '계속하기', restart: '다시 시작',
  music: '배경음악', musicVolume: '음악 음량', sound: '효과음', effectsVolume: '효과음 음량',
  reduceMotion: '모션 감소', vibration: '진동', windTutorial: '다음 바람 안내',
  buildInfo: '앱 버전과 빌드', imageError: '이미지를 만들 수 없어요. 링크를 복사할 수 있어요.',
  newBest: '새 최고 기록', aimReady: '조준 준비', timeLeft: (seconds: number) => `${seconds}초 남음`,
  closeRecords: '기록 닫기', allTimeBest: '전체 최고', monthlyBest: '월간 최고',
  prevMonth: '이전 달', nextMonth: '다음 달', weekdays: ['일', '월', '화', '수', '목', '금', '토'],
  monthLabel: (date: Date) => `${date.getUTCFullYear()}년 ${date.getUTCMonth() + 1}월`,
  recordLabel: (day: string, score: number, scenery: string) => `${day} · ${score}층 · ${scenery}`,
  swipe: '밀어서 움직이세요', drop: '탭해서 떨어뜨리세요', wind: '낙하 중 바람 방향으로 밀려요',
  aimCountdown: '게이지는 남은 조준 시간이고, 0이 되면 블록이 자동으로 떨어져요.',
  testAd: '테스트 광고', adName: '고요한 산책', adDescription: '바쁜 하루에 작은 쉼표',
  linkCopied: '게임 링크를 복사했어요.', copyManually: '주소를 길게 눌러 복사하세요.',
  saveRequested: 'PNG 이미지 저장을 요청했어요.', saveFailed: '이미지를 저장할 수 없어요.',
}

const monthFormat = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

const en: typeof ko = {
  gameArea: 'DROP play area', settings: 'Settings', records: 'Records', playArea: 'Playing',
  score: 'Current score', aimTime: 'Time to aim', pause: 'Pause', completedTower: 'Tower complete',
  finalScore: 'Final score', bestStreak: 'Best streak', retry: 'Play again', share: 'Share',
  home: 'Home', shareTitle: 'Share result', saveImage: 'Save PNG', address: 'Game link',
  copyLink: 'Copy link', close: 'Close', resume: 'Resume', restart: 'Restart',
  music: 'Music', musicVolume: 'Music volume', sound: 'Sound effects', effectsVolume: 'Effects volume',
  reduceMotion: 'Reduce motion', vibration: 'Haptics', windTutorial: 'Show next wind tip',
  buildInfo: 'App version and build', imageError: 'The image is unavailable. You can still copy the link.',
  newBest: 'New best', aimReady: 'Ready to aim', timeLeft: seconds => `${seconds}s left`,
  closeRecords: 'Close records', allTimeBest: 'All-time best', monthlyBest: 'Monthly best',
  prevMonth: 'Previous month', nextMonth: 'Next month', weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  monthLabel: date => monthFormat.format(date),
  recordLabel: (day, score, scenery) => `${day} · ${score} ${blockUnit(score).toLowerCase()} · ${scenery}`,
  swipe: 'Swipe to move', drop: 'Tap to drop', wind: 'Wind moves the block as it falls',
  aimCountdown: 'The bar shows time left to aim, and the block drops automatically at zero.',
  testAd: 'Test ad', adName: 'Quiet Walk', adDescription: 'A pause in a busy day',
  linkCopied: 'Game link copied.', copyManually: 'Press and hold the address to copy it.',
  saveRequested: 'PNG save requested.', saveFailed: 'Could not save the image.',
}

export const messages = androidBuild ? en : ko
export const blockUnit = (score: number) => score === 1 ? 'BLOCK' : 'BLOCKS'
