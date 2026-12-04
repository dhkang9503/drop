import { randomAt } from './random'
import { type Block, type Flight, type Size, type Weight, type Rules, clamp, distanceFor, ENDLESS_VERSION, endlessBand, fallMs, GRAVITY, isEndlessVersion,
  landingWindow, overlapFor, WIDTH, widthFor, ZONES, zoneFor } from './rules'

type WindProfile = readonly [low: number, high: number, chance: number]
const WIND = [
  [0, 0, 0], [0, 0, 0], [6, 16, .4], [12, 24, .65], [8, 24, .6], [12, 30, .8],
] as const
export const CALM = [0, 0, 0] as const
export const WORLD_WIND = [CALM, CALM, [4, 11, .38], [7, 19, .52], [6, 20, .58], [9, 26, .72]] as const
const GRAVITIES = { normal: GRAVITY, heavy: 4200, light: 2400 }
const RESPONSE = { normal: 1, heavy: .75, light: 1.25 }
const SIZES = { normal: 1, narrow: .8, wide: 1.12 }
const MAX_FLIGHT_SECONDS = .7

export function blockPlan(seed: number, n: number, under: Block | undefined, rules: Readonly<Rules>, weightOverride?: Weight) {
  const endless = isEndlessVersion(rules.version)
  const simple = rules.version === ENDLESS_VERSION
  const zone = endless ? endlessBand(n - 1) : zoneFor(n)
  const step = n - (endless ? zone * 8 + 1 : ZONES[zone].start)
  const minimum = overlapFor(n, rules)
  const sizeRoll = randomAt(seed, n * 8 + 1)
  const size: Size = zone === 0 || ((endless || zone === 1) && step === 0) ? 'normal'
    : sizeRoll < .65 ? 'normal' : sizeRoll < .85 ? 'narrow' : 'wide'
  const width = sizedWidth(widthFor(n, rules) * SIZES[size], under, minimum)
  const roll = randomAt(seed, n * 8 + 2)
  const weight: Weight = simple ? 'normal' : weightOverride ?? (zone < 3 || step === 0 ? 'normal'
    : roll < .7 ? 'normal' : roll < .85 ? 'heavy' : 'light')
  const flight = planFlight(seed, n, under, width, minimum, zone, step, weight,
    endless ? zone === 2 && step === 1 : n === ZONES[2].start,
    endless ? step === 0 ? CALM : WORLD_WIND[zone] : WIND[zone], simple)
  return { width, size, flight }
}

export function sizedWidth(scaled: number, under: Block | undefined, minimum: number) {
  const cap = under ? Math.min(under.width * 1.1, under.width / minimum) : WIDTH
  return Math.max(24, Math.min(Math.round(scaled * 10), Math.floor((cap + 1e-9) * 10)) / 10)
}

export function planFlight(seed: number, n: number, under: Block | undefined, width: number, minimum: number,
  zone: number, step: number, weight: Weight, showWind: boolean, profile: WindProfile = WIND[zone], simple = false): Flight {
  const inertial = !simple && zone >= 4
  const distance = distanceFor(n)
  const gravity = simple ? GRAVITY : Math.max(GRAVITIES[weight] * (inertial ? .7 : 1), 2 * distance / MAX_FLIGHT_SECONDS ** 2)
  const [low, high, chance] = profile
  let wind = 0
  if (showWind || randomAt(seed, n * 8 + 3) < chance) {
    // Ramp the range over the first four blocks of each new wind environment.
    const magnitude = (low + (high - low) * Math.min(1, step / 4) * randomAt(seed, n * 8 + 4)) * RESPONSE[weight]
    const sign = randomAt(seed, n * 8 + 5) < .5 ? -1 : 1
    const [left, right] = landingWindow(under, width, minimum)
    const bound = width * .6
    wind = clamp(sign * Math.min(bound, magnitude), Math.max(-bound, left - WIDTH), Math.min(bound, right))
  }
  return { gravity, duration: fallMs(distance, gravity), wind, inertial, weight }
}
