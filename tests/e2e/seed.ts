import type { Page } from '@playwright/test'

// Fix the entropy source so the test can observe a real, repeatable playing field.
export async function seedPlay(page: Page, seed = 107) {
  await page.addInitScript(value => {
    const random = Crypto.prototype.getRandomValues
    Crypto.prototype.getRandomValues = function <T extends ArrayBufferView>(data: T): T {
      if (data instanceof Uint32Array && data.length === 1) { data[0] = value; return data }
      return random.call(this, data) as T
    }
  }, seed)
}
