import type { RecordDriver } from '../storage/records'

// A single snapshot keeps a committed day's record and its recovery journal together.
export class NativeStorage implements RecordDriver {
  private readonly entries = new Map<string, string>()
  private revision = 0
  private written = 0
  private pending?: Promise<void>

  constructor(value: string | null, private readonly write: (value: string) => Promise<void>) {
    const state: unknown = JSON.parse(value ?? '{}')
    if (!state || typeof state !== 'object' || Array.isArray(state)) throw new Error('Invalid storage snapshot')
    for (const [key, text] of Object.entries(state)) if (typeof text === 'string') this.entries.set(key, text)
  }

  get length() { return this.entries.size }
  key(index: number) { return [...this.entries.keys()][index] ?? null }
  getItem(key: string) { return this.entries.get(key) ?? null }

  setItem(key: string, value: string) {
    if (this.entries.get(key) === value) return
    this.entries.set(key, value)
    this.queueWrite()
  }

  removeItem(key: string) {
    if (this.entries.delete(key)) this.queueWrite()
  }

  flush(): Promise<void> {
    this.pending ??= Promise.resolve().then(async () => {
      while (this.written < this.revision) {
        const revision = this.revision
        try { await this.write(JSON.stringify(Object.fromEntries(this.entries))) }
        catch { return false } // Keep the in-memory data and retry on the next change or pause.
        this.written = revision
      }
      return true
    }).then(success => {
      this.pending = undefined
      if (success && this.written < this.revision) return this.flush()
    })
    return this.pending
  }

  private queueWrite() {
    this.revision++
    void this.flush()
  }
}
