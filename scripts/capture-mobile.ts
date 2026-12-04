import { spawnSync } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium, devices, expect } from '@playwright/test'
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
  const canvas = await TouchGame.attach(page)
  await page.goto(url)
  const snap = (id: string) => page.screenshot({ path: resolve(root, `${id}.png`), scale: 'css' })
  await page.getByRole('heading', { name: 'DROP' }).waitFor()
  await page.waitForTimeout(1400)
  await snap('home')
  await page.getByRole('button', { name: 'CLASSIC', exact: true }).tap()
  await expect(page.locator('#hint')).toBeVisible()
  await snap('aiming')
  await page.waitForTimeout(1100)
  await canvas.aim(1, 224)
  await page.waitForTimeout(450)
  await canvas.aim(1, 180)
  await canvas.tap()
  await canvas.score(1)
  await canvas.place(2, 180)
  await canvas.place(3, 180)
  await canvas.place(4, 180)
  await expect(page.locator('#landing-combo')).toHaveText('COMBO ×3')
  await snap('perfect')
  await canvas.place(5, 230)
  await expect(page.locator('#feedback')).toHaveText('CLOSE CALL')
  await snap('close-call')
  await canvas.aim(6, 68)
  await canvas.tap()
  await expect(page.locator('#result-score')).toHaveText('5')
  await expect(page.locator('#result')).toBeVisible()
  await snap('result')
  await page.waitForTimeout(1300)
  await page.getByRole('button', { name: '다시 플레이' }).tap()
  await canvas.score(0)
  await page.waitForTimeout(850)
  await context.close()
  const source = await video.path()
  const target = resolve(root, 'mobile-play.mp4')
  const ffmpeg = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', source, '-vf', 'fps=30',
    '-c:v', 'libx264', '-crf', '19', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', target], { stdio: 'inherit' })
  if (ffmpeg.status !== 0) throw new Error('Could not encode the mobile capture', { cause: ffmpeg.error })
  console.log(target)
} finally { await browser.close() }
