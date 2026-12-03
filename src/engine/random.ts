import { RULE_VERSION, type RuleVersion } from './rules'

export function seedFrom(text: string) {
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  return hash >>> 0
}

export function randomAt(seed: number, index: number) {
  let value = (seed + Math.imul(index, 0x6d2b79f5)) | 0
  value = Math.imul(value ^ value >>> 15, value | 1)
  value ^= value + Math.imul(value ^ value >>> 7, value | 61)
  return ((value ^ value >>> 14) >>> 0) / 4294967296
}

export const utcDay = (date = new Date()) => date.toISOString().slice(0, 10)
export const dailySeed = (day: string, version: RuleVersion = RULE_VERSION) => seedFrom(`DROP/${version}/${day}`)
