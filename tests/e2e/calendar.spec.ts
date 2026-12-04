import { devices, expect, test } from '@playwright/test'
import { TouchGame } from './touch'

test('a time-zone change preserves existing days and assigns new plays to the device date', async ({ browser }, info) => {
  test.skip(info.project.name !== 'tall-touch', 'The time-zone transfer exercises one Chromium profile pair')
  const instant = new Date('2028-03-01T07:05:00Z')
  const baseURL = String(info.project.use.baseURL)
  const initial = await browser.newContext({ ...devices['Pixel 7'], baseURL, timezoneId: 'Asia/Seoul' })
  try {
    const page = await initial.newPage()
    await page.clock.setFixedTime(instant)
    await page.goto('/')
    await page.getByRole('button', { name: 'PLAY', exact: true }).tap()
    await (await TouchGame.attach(page)).place(1, 180)
    await page.getByRole('button', { name: '일시정지' }).tap()
    await page.getByRole('button', { name: '홈으로' }).tap()
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('drop.records.v5') ?? '{}').days?.length === 1)
    const fromSeoul = await initial.storageState()
    const moved = await browser.newContext({ ...devices['Pixel 7'], baseURL, timezoneId: 'America/Los_Angeles', storageState: fromSeoul })
    try {
      const local = await moved.newPage()
      await local.clock.setFixedTime(instant)
      await local.goto('/')
      await local.getByRole('button', { name: 'PLAY', exact: true }).tap()
      const touch = await TouchGame.attach(local)
      await touch.place(1, 180)
      await touch.place(2, 180)
      await local.getByRole('button', { name: '일시정지' }).tap()
      await local.getByRole('button', { name: '홈으로' }).tap()
      await local.getByRole('button', { name: '기록', exact: true }).tap()
      await expect(local.locator('#calendar-month')).toHaveText('2028년 2월')
      await expect(local.locator('li[aria-current="date"]')).toHaveAccessibleName('2028-02-29 · 2층 · GROUND')
      await expect.poll(() => local.evaluate(() => JSON.parse(localStorage.getItem('drop.records.v5') ?? '{}').days))
        .toMatchObject([{ day: '2028-03-01', score: 1 }, { day: '2028-02-29', score: 2 }])
    } finally { await moved.close() }
  } finally { await initial.close() }
})

test('opening records in another tab leaves the live game journal with its original tab', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'tall-touch', 'One Chromium origin is sufficient for the locking check')
  await page.goto('/')
  await page.getByRole('button', { name: 'PLAY', exact: true }).tap()
  await (await TouchGame.attach(page)).place(1, 180)
  const second = await context.newPage()
  try {
    await second.goto('/')
    await second.getByRole('button', { name: '기록', exact: true }).tap()
    await expect(second.locator('#all-best')).toHaveText('—')
  } finally { await second.close() }
  await page.bringToFront()
  if (!(await page.getByRole('dialog', { name: '일시정지' }).isVisible())) await page.getByRole('button', { name: '일시정지' }).tap()
  await page.getByRole('button', { name: '홈으로' }).tap()
  await page.getByRole('button', { name: '기록', exact: true }).tap()
  await expect(page.locator('#all-best')).toHaveText('1')
})
