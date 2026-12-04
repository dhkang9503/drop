import { messages as m } from './messages'
import { sceneryAt } from '../render/scenery'
import { localDay, type Records } from '../storage/records'

// Calendar arithmetic uses UTC fields; only the current day comes from the device's time zone.
function monthStart(month: string, offset = 0) {
  const [year, index] = month.split('-').map(Number)
  const date = new Date(0)
  date.setUTCFullYear(year, index - 1 + offset, 1)
  return date
}

export const moveMonth = (month: string, offset: number) => monthStart(month, offset).toISOString().slice(0, 7)

export function calendarDays(month: string) {
  const start = monthStart(month)
  const end = monthStart(month, 1)
  const count = Math.round((end.getTime() - start.getTime()) / 86_400_000)
  return { leading: start.getUTCDay(), days: Array.from({ length: count }, (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`) }
}

export class Calendar {
  private readonly panel: HTMLElement
  private readonly grid: HTMLElement
  private readonly title: HTMLElement
  private readonly previous: HTMLButtonElement
  private readonly next: HTMLButtonElement
  private month = ''
  private revision = -1
  private day = ''
  private checkDateAt = 0
  private focus?: HTMLElement

  constructor(stage: HTMLElement, private readonly records: Records, private readonly now = () => new Date()) {
    this.panel = document.createElement('section')
    this.panel.className = 'modal calendar'
    this.panel.hidden = true
    this.panel.setAttribute('role', 'dialog')
    this.panel.setAttribute('aria-modal', 'true')
    this.panel.setAttribute('aria-labelledby', 'records-heading')
    this.panel.innerHTML = `<div class="card record-card">
      <header><h2 id="records-heading">${m.records}</h2><button type="button" class="icon" data-month="close" aria-label="${m.closeRecords}">×</button></header>
      <dl class="record-summary"><div><dt>${m.allTimeBest}</dt><dd id="all-best"></dd></div><div><dt>${m.monthlyBest}</dt><dd id="month-best"></dd></div></dl>
      <div class="month-header"><button type="button" class="utility" data-month="prev" aria-label="${m.prevMonth}">‹</button>
        <h3 id="calendar-month" aria-live="polite"></h3><button type="button" class="utility" data-month="next" aria-label="${m.nextMonth}">›</button></div>
      <div class="weekday-row" aria-hidden="true">${m.weekdays.map(day => `<span>${day}</span>`).join('')}</div>
      <ol class="month-grid" aria-labelledby="calendar-month"></ol>
    </div>`
    this.grid = this.panel.querySelector('.month-grid')!
    this.title = this.panel.querySelector('#calendar-month')!
    this.previous = this.panel.querySelector('[data-month="prev"]')!
    this.next = this.panel.querySelector('[data-month="next"]')!
    stage.append(this.panel)
    this.panel.addEventListener('click', event => {
      const action = (event.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.month
      if (action === 'close') this.close()
      else if (action === 'prev' || action === 'next') {
        const next = moveMonth(this.month, action === 'prev' ? -1 : 1)
        if (next <= localDay(this.now()).slice(0, 7)) { this.month = next; this.render() }
      }
    })
    this.panel.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); this.close() }
      if (event.key !== 'Tab') return
      const buttons = [...this.panel.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
      if (document.activeElement === (event.shiftKey ? buttons[0] : buttons.at(-1))) {
        event.preventDefault()
        const opposite = event.shiftKey ? buttons.at(-1) : buttons[0]
        opposite?.focus()
      }
    })
  }

  get openNow() { return !this.panel.hidden }

  open() {
    this.records.refresh()
    this.focus = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    this.month = localDay(this.now()).slice(0, 7)
    this.panel.hidden = false
    this.render()
    this.panel.querySelector<HTMLButtonElement>('[data-month="close"]')?.focus({ preventScroll: true })
  }

  close() {
    this.panel.hidden = true
    requestAnimationFrame(() => this.focus?.focus({ preventScroll: true }))
  }

  update(now: number) {
    if (!this.openNow) return
    if (this.records.revision !== this.revision) this.render()
    else if (now >= this.checkDateAt) {
      this.checkDateAt = now + 1000
      if (localDay(this.now()) !== this.day) this.render()
    }
  }

  private render() {
    this.revision = this.records.revision
    const today = localDay(this.now())
    this.day = today
    const current = today.slice(0, 7)
    if (this.month > current) this.month = current
    this.title.textContent = m.monthLabel(monthStart(this.month))
    this.next.disabled = this.month >= current
    this.previous.disabled = this.month <= '0001-01'
    this.panel.querySelector('#all-best')!.textContent = this.records.hasRecords ? String(this.records.best) : '—'
    const best = this.records.monthBest(this.month)
    this.panel.querySelector('#month-best')!.textContent = best === undefined ? '—' : String(best)
    const { leading, days } = calendarDays(this.month)
    this.grid.replaceChildren(...Array.from({ length: leading }, () => {
      const blank = document.createElement('li')
      blank.setAttribute('role', 'presentation')
      blank.setAttribute('aria-hidden', 'true')
      return blank
    }), ...days.map(day => {
      const cell = document.createElement('li')
      const date = document.createElement('time')
      date.dateTime = day
      date.textContent = String(Number(day.slice(8)))
      cell.append(date)
      const entry = this.records.get(day)
      if (entry) {
        const scenery = sceneryAt(entry.score)
        const score = document.createElement('strong')
        score.textContent = String(entry.score)
        cell.style.setProperty('--day-color', scenery.tile)
        cell.title = `${scenery.label} · ${entry.score}`
        cell.setAttribute('aria-label', m.recordLabel(day, entry.score, scenery.label))
        cell.append(score)
      } else cell.setAttribute('aria-label', day)
      if (day === today) cell.setAttribute('aria-current', 'date')
      if (day > today) cell.setAttribute('aria-disabled', 'true')
      return cell
    }))
  }
}
