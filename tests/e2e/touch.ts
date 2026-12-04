import { expect, type Page } from '@playwright/test'
import { HEIGHT, WIDTH, distanceFor, heightFor, type Weight } from '../../src/engine/rules'
import { material } from '../../src/render/palette'

type Point = { x: number; y: number }
type TouchType = 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel'
type TouchSource = (type: TouchType, points: Point[]) => Promise<unknown>

function webkitTouch(page: Page): TouchSource {
  // Playwright's public WebKit touchscreen currently exposes tap only. Use its
  // in-process WebKit page proxy to send the trusted native swipe sequence.
  type Session = { send: (method: string, params: unknown) => Promise<unknown> }
  type LocalPage = { _connection: { toImpl: (page: Page) => { delegate: { _pageProxySession: Session } } } }
  const session = (page as unknown as LocalPage)._connection.toImpl(page).delegate._pageProxySession
  let last: Point[] = []
  return (type, points) => {
    const touchPoints = (points.length ? points : last).map(({ x, y }, id) => ({ x: Math.round(x), y: Math.round(y), id }))
    last = points
    return session.send('Input.dispatchTouchEvent', { type, touchPoints })
  }
}

export class TouchGame {
  private constructor(readonly page: Page, private readonly send: TouchSource) {}

  static async attach(page: Page) {
    if (page.context().browser()?.browserType().name() === 'webkit') return new TouchGame(page, webkitTouch(page))
    const session = await page.context().newCDPSession(page)
    return new TouchGame(page, (type, points) => session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map((point, id) => ({ ...point, id, radiusX: 2, radiusY: 2 })),
    }))
  }

  async stagePoint(x: number, y: number): Promise<Point> {
    return (await this.stagePoints())(x, y)
  }

  private async stagePoints() {
    const box = (await this.page.locator('.stage').boundingBox())!
    return (x: number, y: number): Point => ({
      x: box.x + x * box.width / WIDTH,
      y: box.y + y * box.height / HEIGHT,
    })
  }

  async event(type: TouchType, points: Point[] = []) {
    await this.send(type, points)
  }

  async tap(x = 180, y = 350) {
    const point = await this.stagePoint(x, y)
    await this.page.touchscreen.tap(point.x, point.y)
  }

  async swipe(dx: number, dy = 0) {
    const x = dx < 0 ? 345 : 15
    const y = dy < 0 ? 402 : 290
    const point = await this.stagePoints()
    await this.event('touchStart', [point(x, y)])
    for (const step of [.35, .65, 1]) {
      await this.event('touchMove', [point(x + dx * step, y + dy * step)])
    }
    await this.event('touchEnd')
  }

  private async sampleAt(n: number, y: number, weight?: Weight) {
    const color = material(n, weight).face.match(/\d+/g)!.map(Number)
    return this.page.locator('canvas.scene').evaluate((canvas: HTMLCanvasElement, { y, color, width, height }) => {
      const viewport = canvas.getBoundingClientRect()
      const stage = document.querySelector('.stage')!.getBoundingClientRect()
      const ratioX = canvas.width / viewport.width
      const ratioY = canvas.height / viewport.height
      const left = (stage.left - viewport.left) * ratioX
      const origin = Math.round(left)
      const length = Math.round(stage.width * ratioX)
      const row = Math.floor((stage.top - viewport.top + y * stage.height / height) * ratioY)
      const pixels = canvas.getContext('2d')!.getImageData(origin, row, length, 1).data
      let start = -1
      let last = -1
      for (let x = 0; x < length; x++) {
        const i = x * 4
        if (Math.abs(pixels[i] - color[0]) + Math.abs(pixels[i + 1] - color[1]) + Math.abs(pixels[i + 2] - color[2]) <= 2) {
          if (start < 0) start = x
          last = x
        }
      }
      if (last - start < 3) return null
      const pixelScale = width / (stage.width * ratioX)
      return { center: (origin - left + (start + last + 1) / 2) * pixelScale, span: (last - start + 1) * pixelScale }
    }, { y, color, width: WIDTH, height: HEIGHT })
  }

  async blockAt(n: number, y: number) {
    return (await this.sampleAt(n, y))?.center ?? null
  }

  async aimX(n: number, weight?: Weight) {
    const height = heightFor(n)
    const y = 500 - distanceFor(n) - height / 2
    // The flat face omits the right bevel. Recover its width from the visible span.
    const face = await this.sampleAt(n, y, weight)
    return face ? face.center + Math.min(height * .3, face.span * .15 / .85) / 2 : null
  }

  async aim(n: number, x: number, weight?: Weight) {
    let current: number | null = null
    const sample = async () => {
      current = await this.aimX(n, weight)
      return current
    }
    await expect.poll(sample, { message: `Block ${n} is visible before aiming` }).not.toBeNull()
    const afterPaint = async () => {
      await this.page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      return sample()
    }
    for (let attempt = 0; attempt < 3 && current !== null && Math.abs(x - current) > 1.5; attempt++) {
      if (Math.abs(x - current) < 24) {
        // Make short adjustments measurable through native touch coalescing.
        await this.swipe(x > 180 ? -52 : 52)
        const moved = await afterPaint()
        if (moved === null || Math.abs(x - moved) < 24) continue
      }
      await this.swipe(x - current)
      await afterPaint()
    }
    await expect.poll(async () => Math.abs((await sample() ?? Infinity) - x), {
      message: `Block ${n} is aligned after the swipe`,
    }).toBeLessThan(1.6)
  }

  async score(n: number) {
    await expect(this.page.locator('#score')).toHaveText(String(n))
  }

  async place(n: number, x: number) {
    await this.aim(n, x)
    await this.tap()
    await this.score(n)
  }
}
