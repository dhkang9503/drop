import { DEFAULT_RULES, type Rules } from './rules'

export const PRESSURE_VERSION = 4
export const PRESSURE_RULES: Readonly<Rules> = Object.freeze({ ...DEFAULT_RULES, version: PRESSURE_VERSION })
export const PRESETS = { control: 0, relaxed: 1.5, standard: 1, intense: .75 } as const
export type Pressure = keyof typeof PRESETS

export const AIM_WINDOWS = [6000, 5000, 4500, 4000, 3500, 3000] as const
export const TUTORIAL_GRACE = 3000
export const PERFECT_BONUS = 1000
export const WARN_MS = 1500
export const CRITICAL_MS = 750
export const CLOCK_EPSILON = 1e-7

export const validPressure = (value: unknown): value is Pressure =>
  typeof value === 'string' && Object.hasOwn(PRESETS, value)

export function aimLimit(zone: number, preset: Pressure, perfect: boolean) {
  if (preset === 'control') return undefined
  return AIM_WINDOWS[zone] * PRESETS[preset] + (perfect ? PERFECT_BONUS : 0)
}

export const warningBand = (ms: number) => ms <= CRITICAL_MS ? 2 : ms <= WARN_MS ? 1 : 0

export type DropTiming = { aimAt: number; remaining: number | null; automatic: boolean; bonus: boolean }
export type AimTimer = { block: number; limit: number; remaining: number; grace: boolean; bonus: boolean }
