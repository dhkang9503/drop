import { spawnSync } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium, devices, expect } from '@playwright/test'
import { seedPlay } from '../tests/e2e/seed'
import { TouchGame } from '../tests/e2e/touch'

const root = resolve(process.env.DROP_CAPTURE_DIR ?? 'work/mobile')
const temp = resolve('work/mobile-intermediate')
const url = process.env.DROP_TEST_URL ?? 'http://localhost:3000'
const width = 412
const height = 840
await Promise.all([mkdir(root, { recursive: true }), mkdir(temp, { recursive: true })])
const browser = await chromium.launch({ executablePath: process.env.DROP_CHROMIUM })
const context = await browser.newContext({
  ...devices['Pixel 7'], viewport: { width, height }, recordVideo: { dir: temp, size: { width, height } },
})
try {
  const page = await context.newPage()
  const video = page.video()!
  await seedPlay(page)
  const canvas = await TouchGame.attach(page)
  await page.goto(url)
  const snap = (id: string) => page.screenshot({ path: resolve(root, `${id}.png`), scale: 'css' })
  await page.getByRole('heading', { name: 'DROP' }).waitFor()
  await page.waitForTimeout(1400)
  await snap('home')
  await page.getByRole('button', { name: 'PLAY', exact: true }).tap()
  await expect(page.locator('#aim-timer')).toBeVisible()
  await snap('aiming')
  await page.waitForTimeout(650)
  await canvas.swipe(60)
  await page.waitForTimeout(450)
  await canvas.place(1, 180)
  for (let n = 2; n <= 8; n++) await canvas.place(n, 180)
  await expect(page.locator('#hud-zone')).toHaveText('CITY')
  await expect(page.locator('#landing-combo')).toHaveText('COMBO ×7')
  await snap('transition')
  await page.waitForTimeout(850)
  await canvas.aim(9, 285)
  await canvas.tap()
  await expect(page.locator('#result')).toBeVisible()
  await expect(page.locator('#result-score')).toHaveText('8')
  await snap('result')
  await page.waitForTimeout(1300)
  await page.getByRole('button', { name: '다시 플레이' }).tap()
  await canvas.score(0)
  await page.waitForTimeout(700)
  await page.getByRole('button', { name: '일시정지' }).tap()
  await page.getByRole('button', { name: '홈으로' }).tap()
  await page.getByRole('button', { name: '기록', exact: true }).tap()
  await expect(page.locator('#all-best')).toHaveText('8')
  await snap('calendar')
  await page.waitForTimeout(2000)
  await context.close()
  const source = await video.path()
  const target = resolve(root, 'mobile-play.mp4')
  const ffmpeg = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', source, '-vf', 'fps=30',
    '-c:v', 'libx264', '-crf', '19', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', target], { stdio: 'inherit' })
  if (ffmpeg.status !== 0) throw new Error('Could not encode the mobile capture', { cause: ffmpeg.error })
  console.log(target)
} finally { await browser.close() }
