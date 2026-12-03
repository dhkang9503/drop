type Point = { x: number; y: number }
type Gesture = { start: Point; since: number; lastX: number; mode: 'pending' | 'horizontal' | 'vertical' }
type Controls = { sync?: (at: number) => void; touch?: () => void; canAim: () => boolean; move: (dx: number) => void; drop: () => void; scale: () => number }
const THRESHOLD = 8
const TAP_MS = 250

export class PointerInput {
  private pointers = new Set<number>()
  private gesture?: Gesture

  constructor(private readonly surface: HTMLElement, private readonly controls: Controls) {
    surface.addEventListener('pointerdown', this.down)
    surface.addEventListener('pointermove', this.move)
    surface.addEventListener('pointerup', this.up)
    surface.addEventListener('pointercancel', this.cancel)
    surface.addEventListener('lostpointercapture', this.cancel)
  }

  reset() {
    this.gesture = undefined
    for (const id of this.pointers) {
      if (this.surface.hasPointerCapture(id)) this.surface.releasePointerCapture(id)
    }
    this.pointers.clear()
  }

  private point(event: PointerEvent): Point {
    const scale = this.controls.scale()
    return { x: event.clientX / scale, y: event.clientY / scale }
  }

  private down = (event: PointerEvent) => {
    if (event.button !== 0) return
    this.controls.sync?.(event.timeStamp)
    this.pointers.add(event.pointerId)
    this.surface.setPointerCapture(event.pointerId)
    if (this.pointers.size !== 1 || !event.isPrimary || !this.controls.canAim()) {
      this.gesture = undefined
      return
    }
    this.controls.touch?.()
    const point = this.point(event)
    this.gesture = { start: point, lastX: point.x, since: event.timeStamp, mode: 'pending' }
  }

  private applyPoint(point: Point) {
    const gesture = this.gesture
    if (!gesture || !this.controls.canAim()) return
    const dx = point.x - gesture.start.x
    const dy = point.y - gesture.start.y
    if (gesture.mode === 'pending' && Math.hypot(dx, dy) >= THRESHOLD) {
      gesture.mode = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical'
    }
    if (gesture.mode === 'horizontal') {
      this.controls.move(point.x - gesture.lastX)
      gesture.lastX = point.x
    }
  }

  private move = (event: PointerEvent) => {
    this.controls.sync?.(event.timeStamp)
    if (!this.pointers.has(event.pointerId) || this.pointers.size !== 1) return
    for (const sample of event.getCoalescedEvents?.() ?? []) this.applyPoint(this.point(sample))
    this.applyPoint(this.point(event))
  }

  private up = (event: PointerEvent) => {
    this.controls.sync?.(event.timeStamp)
    if (!this.pointers.has(event.pointerId)) return
    if (this.pointers.size === 1) this.applyPoint(this.point(event))
    const gesture = this.gesture
    this.cancel(event)
    if (gesture?.mode === 'pending' && event.timeStamp - gesture.since <= TAP_MS && this.controls.canAim()) {
      this.controls.drop()
    }
  }

  private cancel = (event: PointerEvent) => {
    if (this.pointers.delete(event.pointerId)) this.gesture = undefined
  }
}
