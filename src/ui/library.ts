import { WORLDS } from '../engine/journey'
import { postcard } from '../render/background'
import { material } from '../render/palette'
import { Scene } from '../render/scene'
import type { JourneyStore, Tower } from '../storage/journey'

type Page = 'stages' | 'collection' | 'gallery' | 'help'
const headings: Record<Page, string> = { stages: '여정의 스테이지', collection: '풍경 컬렉션', gallery: '탑 갤러리', help: '환경과 블록' }
const button = (label: string, action: string, style = 'secondary') =>
  `<button type="button" class="${style}" data-library="${action}">${label}</button>`

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}

export class Library {
  private readonly panel: HTMLElement
  private page?: Page
  private world?: number
  private tower?: Tower
  private paging = 0
  private detail = false
  private focus?: HTMLElement

  constructor(parent: HTMLElement, private readonly store: JourneyStore, private readonly launch: (stage: number) => void) {
    this.panel = document.createElement('section')
    this.panel.className = 'modal library'
    this.panel.hidden = true
    this.panel.setAttribute('role', 'dialog')
    this.panel.setAttribute('aria-modal', 'true')
    this.panel.setAttribute('aria-labelledby', 'library-title')
    parent.append(this.panel)
    this.panel.addEventListener('click', event => this.clicked((event.target as HTMLElement).closest('button')?.dataset.library))
    this.panel.addEventListener('keydown', event => {
      if (event.key === 'Escape') this.close()
      if (event.key === 'Tab') {
        const controls = [...this.panel.querySelectorAll<HTMLElement>('button:not(:disabled), input')]
        const edge = event.shiftKey ? controls[0] : controls.at(-1)
        if (document.activeElement === edge) {
          event.preventDefault()
          const opposite = event.shiftKey ? controls.at(-1) : controls[0]
          opposite?.focus()
        }
      }
    })
  }

  get openNow() { return !this.panel.hidden }
  open(page: Page) {
    this.focus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    this.page = page
    this.world = this.tower = undefined
    this.paging = 0
    this.panel.hidden = false
    this.render()
  }

  close() {
    this.panel.hidden = true
    this.panel.replaceChildren()
    this.page = undefined
    requestAnimationFrame(() => this.focus?.focus({ preventScroll: true }))
  }

  private render() {
    if (!this.page) return
    const world = this.world === undefined ? undefined : WORLDS[this.world]
    const back = Boolean(world || this.tower)
    const title = world?.postcard ?? (this.tower ? `${this.tower.tower.length}층의 탑` : headings[this.page])
    this.panel.innerHTML = `${world ? '<canvas class="postcard-full" aria-hidden="true"></canvas>' : ''}
      <div class="sheet"><header><h2 id="library-title">${title}</h2>
      <button type="button" class="icon close-library" data-library="${back ? 'back' : 'close'}" aria-label="${back ? '목록으로' : '닫기'}">${back ? '‹' : '×'}</button></header>
      ${this.content()}</div>`
    if (this.page === 'collection') {
      if (this.world !== undefined) postcard(this.panel.querySelector('canvas')!, this.world, 1080)
      else for (const canvas of this.panel.querySelectorAll<HTMLCanvasElement>('canvas[data-world]')) {
        postcard(canvas, Number(canvas.dataset.world), 144)
      }
    }
    if (this.tower) {
      const tower = this.tower
      const scene = new Scene(this.panel.querySelector('canvas')!)
      scene.resize(.6, devicePixelRatio)
      const range = this.panel.querySelector('input')!
      const redraw = () => scene.drawTower(tower.tower, tower.zone, this.detail ? Number(range.value) / 100 : undefined)
      range.addEventListener('input', redraw)
      redraw()
    }
    this.panel.querySelector<HTMLButtonElement>('.close-library')?.focus({ preventScroll: true })
  }

  private content() {
    if (this.world !== undefined) return `<div class="library-actions">${button('이미지 공유', 'share', 'primary')}</div>`
    if (this.tower) {
      const tower = this.tower
      return `<canvas class="tower-preview" aria-label="저장한 탑"></canvas>
        <div class="tower-meta">
          <span>${WORLDS[tower.zone].label} · 높이 ${tower.height} · PERFECT ${tower.perfect}</span>
          <span>${tower.mode === 'journey' ? 'JOURNEY' : tower.mode === 'daily' ? 'DAILY' : 'CLASSIC'} · ${new Date(tower.date).toLocaleDateString('ko-KR')}</span>
        </div>
        <label class="tower-range" ${this.detail ? '' : 'hidden'}>탑의 위치 <input type="range" min="0" max="100" value="61" aria-label="확대된 탑의 높이"></label>
        <div class="library-actions">${button(this.detail ? '전체 보기' : '확대 보기', 'detail', 'primary')}${button('탑 삭제', 'remove')}</div>`
    }
    if (this.page === 'stages') return `<div class="stage-list">${WORLDS.map((world, i) =>
      `<button type="button" class="secondary" data-library="stage-${i}" ${i && !this.store.checkpoints[i] ? 'disabled' : ''}>
        <span>${i + 1}</span><strong>${world.label}</strong><small>${'★'.repeat(this.store.stars[i]) + '☆'.repeat(3 - this.store.stars[i])}</small></button>`).join('')}</div>`
    if (this.page === 'collection') return `<div class="postcards">${WORLDS.map((world, i) => {
      const unlocked = this.store.stars[i] > 0
      return `<button type="button" class="secondary" data-library="world-${i}" ${unlocked ? '' : 'disabled'} aria-label="${world.postcard}${unlocked ? '' : ' 잠김'}">
        ${unlocked ? `<canvas data-world="${i}" aria-hidden="true"></canvas>` : '<i class="postcard-cover"></i>'}
        <strong>${world.postcard}</strong></button>`
    }).join('')}</div>`
    if (this.page === 'gallery') {
      if (!this.store.gallery.length) return '<p class="empty">플레이 결과에서 탑을 저장할 수 있어요.</p>'
      return `<div class="tower-list">${this.store.gallery.slice(this.paging * 6, (this.paging + 1) * 6).map((tower, i) =>
        button(`<strong>${tower.tower.length}층</strong><small>${WORLDS[tower.zone].label}</small>`, `tower-${this.paging * 6 + i}`)).join('')}</div>
        <div class="library-actions">${this.paging ? button('이전', 'prev') : ''}${this.store.gallery.length > (this.paging + 1) * 6 ? button('다음', 'next') : ''}</div>`
    }
    return `<ul class="help-worlds">${WORLDS.map(w => `<li><b>${w.label}</b>${w.hint}</li>`).join('')}</ul>
      <div class="help-materials">${(['normal', 'heavy', 'light'] as const).map((weight, i) => {
        const color = material(26, weight)
        return `<div><i class="material-sample ${weight}" style="--material:${color.face};--lip:${color.lip};--side:${color.dark}"></i>${['일반', '무거운 돌', '가벼운 유리'][i]}</div>`
      }).join('')}</div>
      <p class="help-note">화살표는 바람 방향을, 1~3개의 표시와 입자 속도는 세기를 알려줘요. 가벼운 유리는 바람에 더 밀리고, 무거운 돌은 더 빠르게 떨어져요.</p>`
  }

  private clicked(action?: string) {
    if (!action) return
    const [kind, value] = action.split('-')
    const index = Number(value)
    switch (kind) {
      case 'close': this.close(); return
      case 'stage': this.close(); this.launch(index); return
      case 'back': this.world = this.tower = undefined; break
      case 'world': if (this.store.stars[index]) this.world = index; break
      case 'tower': this.tower = this.store.gallery[index]; this.detail = false; break
      case 'detail': this.detail = !this.detail; break
      case 'prev': this.paging--; break
      case 'next': this.paging++; break
      case 'remove':
        if (this.tower && window.confirm('이 탑을 갤러리에서 삭제할까요?')) {
          this.store.removeTower(this.tower.id)
          this.tower = undefined
          this.paging = Math.min(this.paging, Math.max(0, Math.ceil(this.store.gallery.length / 6) - 1))
        }
        break
      case 'share': void this.share(); return
    }
    this.render()
  }

  private async share() {
    if (this.world === undefined) return
    const canvas = this.panel.querySelector('canvas')!
    const name = `DROP-${WORLDS[this.world].postcard.replaceAll(' ', '-')}.png`
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
    if (!blob) return
    const file = new File([blob], name, { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'DROP' }); return }
      catch (error) { if (error instanceof DOMException && error.name === 'AbortError') return }
    }
    download(blob, name)
  }
}
