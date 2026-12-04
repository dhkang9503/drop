import type { Flight } from '../engine/rules'
import type { Scenery } from './scenery'

export function windSignal(flight?: Flight) {
  const wind = flight?.wind ?? 0
  if (!wind) return
  const magnitude = Math.abs(wind)
  const strength = magnitude < 12 ? 1 : magnitude < 20 ? 2 : 3
  return {
    direction: wind < 0 ? -1 : 1, strength,
    speed: 24 + magnitude * 2.8,
    length: 8 + strength * 5,
    count: 5 + strength * 5,
    duration: strength === 1 ? .2 : strength === 2 ? .3 : .45,
  }
}

const brightSkies = new Set<Scenery['key']>(['sunset', 'forest', 'mountains', 'clouds', 'cloudSea', 'redPlanet', 'gasGiant'])
const warmWind = { face: '#fff1e5', edge: '#29243d', haze: '#ffead5', alpha: .9, bright: true } as const
const coolWind = { face: '#f5eeff', edge: '#14172c', haze: '#e2d7fb', alpha: .98, bright: false } as const

export function windPalette(scenery: Scenery) {
  return brightSkies.has(scenery.key) ? warmWind : coolWind
}
