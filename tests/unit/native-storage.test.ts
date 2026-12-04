import { expect, test, vi } from 'vitest'
import { NativeStorage } from '../../src/platform/native-storage'

test('hydrates Android preferences and pairs the final record with journal removal', async () => {
  const write = vi.fn(async (value: string) => { JSON.parse(value) })
  const storage = new NativeStorage('{"settings":"saved","draft":"last landing"}', write)
  expect(storage.getItem('settings')).toBe('saved')
  expect(storage.key(1)).toBe('draft')
  storage.setItem('record', 'confirmed')
  storage.removeItem('draft')
  await storage.flush()
  expect(write.mock.calls.map(([value]) => JSON.parse(value))).toEqual([{ settings: 'saved', record: 'confirmed' }])
})

test('serializes changes during a write and retries failures without discarding the current score', async () => {
  let settle = () => {}
  const first = new Promise<void>(resolve => { settle = resolve })
  const write = vi.fn<(value: string) => Promise<void>>().mockReturnValueOnce(first)
    .mockRejectedValueOnce(new Error('temporary write failure')).mockResolvedValue(undefined)
  const storage = new NativeStorage(null, write)
  storage.setItem('draft', '9')
  await Promise.resolve()
  storage.setItem('draft', '10')
  settle()
  await storage.flush()
  expect(storage.getItem('draft')).toBe('10')
  await storage.flush()
  expect(write.mock.calls.map(([value]) => JSON.parse(value))).toEqual([{ draft: '9' }, { draft: '10' }, { draft: '10' }])
})
