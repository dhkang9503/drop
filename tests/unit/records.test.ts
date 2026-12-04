import { expect, it } from 'vitest'
import { playBot } from '../../src/bots/bots'
import { ENDLESS_RULES } from '../../src/engine/rules'
import { validReplay } from '../../src/replay/replay'
import { PreferenceStore } from '../../src/storage/preferences'
import { RECORDS_KEY, Records, localDay, saveReplay } from '../../src/storage/records'
import { calendarDays, moveMonth } from '../../src/ui/calendar'

function storage() {
  const values = new Map<string, string>()
  return { get length() { return values.size }, key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) } }
}

it('uses the local finishing date, keeps only strictly higher scores and preserves past months', () => {
  const driver = storage()
  let now = new Date(2028, 1, 29, 23, 58)
  const records = new Records(driver, () => now)
  records.finish(23)
  records.landing(41)
  now = new Date(2028, 2, 1)
  records.finish(41)
  records.finish(35)
  records.finish(41)
  const loaded = new Records(driver, () => new Date(2060, 1, 1))
  expect(loaded.get('2028-02-29')).toEqual({ day: '2028-02-29', score: 23, world: 2, rules: 6 })
  expect(loaded.get('2028-03-01')).toEqual({ day: '2028-03-01', score: 41, world: 5, rules: 6 })
  expect(loaded.best).toBe(41)
  expect(loaded.monthBest('2028-02')).toBe(23)
  expect(loaded.monthBest('2028-04')).toBeUndefined()
  expect(localDay(new Date(2028, 11, 31, 23, 59))).toBe('2028-12-31')
  expect(localDay(new Date(2029, 0, 1))).toBe('2029-01-01')
})

it('recovers the last confirmed landing once and writes a compact date record', () => {
  const driver = storage()
  const now = () => new Date(2028, 11, 31, 23, 59)
  const playing = new Records(driver, now)
  playing.landing(7)
  playing.landing(8)
  expect(playing.best).toBe(0)
  const recovered = new Records(driver, () => new Date(2029, 0, 1))
  expect(recovered.get('2028-12-31')?.score).toBe(8)
  expect(recovered.get('2029-01-01')).toBeUndefined()
  const saved = driver.getItem(RECORDS_KEY)
  expect(JSON.parse(saved!)).toEqual({ version: 6, days: [{ day: '2028-12-31', score: 8, world: 1, rules: 6 }] })
  expect(new Records(driver).best).toBe(8)
  expect(driver.getItem(RECORDS_KEY)).toBe(saved)
})

it('preserves settings and original v1–v4 data and stores new replays separately', () => {
  const driver = storage()
  const historical = {
    'drop.profile': { version: 1, best: 31 },
    'drop.profile.v2': { version: 2, best: 157 },
    'drop.profile.v4.standard': { version: 4, best: 99, daily: { '2026-12-03': 90 }, tutorial: false,
      settings: { sound: false, vibration: false, musicVolume: 58, effectsVolume: 24, language: 'ko' } },
    'drop.journey.v4.standard': { version: 4, checkpoints: [null, { score: 8 }], stars: [3], gallery: [{ tower: [] }], music: false, reducedMotion: true },
    'drop.live.v4.standard': { replay: { version: 4 } },
  }
  for (const [key, value] of Object.entries(historical)) driver.setItem(key, JSON.stringify(value))
  expect(new Records(driver).best).toBe(0)
  const settings = new PreferenceStore(driver)
  expect(settings.values).toEqual({ sound: false, vibration: false, music: false, musicVolume: 58, effectsVolume: 24,
    language: 'ko', firstPlay: false, windTutorial: true, reducedMotion: true })
  settings.values.musicVolume = 62
  settings.save()
  expect(new PreferenceStore(driver).values.musicVolume).toBe(62)
  const run = playBot({ seed: 7, rules: ENDLESS_RULES, bot: 'perfect', limit: 12, record: true }).replay!
  saveReplay(driver, run, true)
  expect(validReplay(JSON.parse(driver.getItem('drop.replay.v6.recent')!))).toBe(true)
  expect(JSON.parse(driver.getItem('drop.replay.v6.best')!)).toEqual(run)
  for (const [key, value] of Object.entries(historical)) expect(driver.getItem(key)).toBe(JSON.stringify(value))
})

it('preserves and merges existing v5 daily records with the rules of each winning run', () => {
  const driver = storage()
  const archive = JSON.stringify({ version: 5, days: [{ day: '2028-03-01', score: 22, world: 2, rules: 5 }] })
  driver.setItem('drop.records.v5', archive)
  driver.setItem('drop.landing.v5.old', JSON.stringify({ day: '2028-02-28', score: 27 }))
  driver.setItem('drop.replay.v5.best', 'original replay')
  const now = () => new Date(2028, 2, 1)
  const records = new Records(driver, now)
  expect(records.get('2028-02-28')).toMatchObject({ score: 27, rules: 5 })
  records.finish(22)
  expect(records.get('2028-03-01')).toMatchObject({ score: 22, rules: 5 })
  records.finish(24)
  const loaded = new Records(driver, now)
  expect(loaded.get('2028-03-01')).toMatchObject({ score: 24, rules: 6 })
  expect(loaded.best).toBe(27)
  expect(driver.getItem('drop.records.v5')).toBe(archive)
  expect(driver.getItem('drop.replay.v5.best')).toBe('original replay')
})

it('tolerates invalid numbers, dates, malformed JSON and storage quota failures', () => {
  const driver = storage()
  driver.setItem(RECORDS_KEY, 'corrupt')
  expect(new Records(driver).best).toBe(0)
  driver.setItem(RECORDS_KEY, JSON.stringify({ version: 6, days: [{ day: '2027-02-29', score: 98, rules: 6 }, { day: '2028-02-29', score: 9.1, rules: 6 }] }))
  expect(new Records(driver).best).toBe(0)
  const unavailable = { ...storage(), getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('quota') } }
  const records = new Records(unavailable)
  expect(() => { records.landing(5); records.finish(5); new PreferenceStore(unavailable).save() }).not.toThrow()
  expect(records.best).toBe(5)
})

it('lays out leap years, the year boundary and the calendar week consistently', () => {
  expect(calendarDays('2028-02')).toMatchObject({ leading: 2 })
  expect(calendarDays('2028-02').days.at(-1)).toBe('2028-02-29')
  expect(calendarDays('2027-02').days.at(-1)).toBe('2027-02-28')
  expect(moveMonth('2028-12', 1)).toBe('2029-01')
  expect(moveMonth('2029-01', -1)).toBe('2028-12')
})
