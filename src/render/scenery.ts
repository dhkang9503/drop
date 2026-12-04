export const SCENERY = [
  { key: 'sunset', label: 'SUNSET', sky: ['#302545', '#e9a17e', '#584165'], tile: '#81493e', music: 0, motion: 'motes', tint: '#ffe0bc' },
  { key: 'forest', label: 'FOREST', sky: ['#233448', '#73938b', '#203b41'], tile: '#376253', music: 0, motion: 'motes', tint: '#d4e9b2' },
  { key: 'city', label: 'CITY', sky: ['#252640', '#956c97', '#211d36'], tile: '#783e59', music: 1, motion: 'glints', tint: '#ffd0aa' },
  { key: 'mountains', label: 'MOUNTAINS', sky: ['#243754', '#738da8', '#423c66'], tile: '#435b7c', music: 1, motion: 'air', tint: '#ecf1f8' },
  { key: 'clouds', label: 'CLOUDS', sky: ['#3a4471', '#9a88b1', '#7f678f'], tile: '#675583', music: 2, motion: 'air', tint: '#eee0fa' },
  { key: 'cloudSea', label: 'CLOUD SEA', sky: ['#41486e', '#c48ca7', '#8875a8'], tile: '#78566e', music: 2, motion: 'mist', tint: '#ffdfc2' },
  { key: 'twilight', label: 'TWILIGHT', sky: ['#191c3f', '#755476', '#ba6c6b'], tile: '#713f5b', music: 2, motion: 'glints', tint: '#f5b6a7' },
  { key: 'starry', label: 'STARRY SKY', sky: ['#0d1833', '#273a65', '#504266'], tile: '#374e7a', music: 2, motion: 'glints', tint: '#d7daff' },
  { key: 'aurora', label: 'AURORA', sky: ['#111931', '#233456', '#285654'], tile: '#22665f', music: 3, motion: 'aurora', tint: '#c7ffed' },
  { key: 'atmosphere', label: 'ATMOSPHERE', sky: ['#121731', '#303c67', '#755378'], tile: '#525184', music: 3, motion: 'air', tint: '#a9c5ff' },
  { key: 'earth', label: 'EARTH ORBIT', sky: ['#10162d', '#192247', '#303967'], tile: '#324d7b', music: 4, motion: 'glints', tint: '#b6e9ff' },
  { key: 'moon', label: 'MOON', sky: ['#171b2c', '#343748', '#67627d'], tile: '#535775', music: 4, motion: 'glints', tint: '#efe3d9' },
  { key: 'asteroids', label: 'ASTEROIDS', sky: ['#151527', '#403047', '#553c52'], tile: '#65506c', music: 4, motion: 'rocks', tint: '#e0a78c' },
  { key: 'redPlanet', label: 'RED PLANET', sky: ['#291b32', '#6e414d', '#8b504d'], tile: '#814b49', music: 4, motion: 'motes', tint: '#edaa84' },
  { key: 'gasGiant', label: 'GAS GIANT', sky: ['#21182e', '#504055', '#78607b'], tile: '#6b5268', music: 4, motion: 'mist', tint: '#f4ceaa' },
  { key: 'rings', label: 'RINGS', sky: ['#172139', '#373d61', '#494164'], tile: '#595184', music: 4, motion: 'air', tint: '#cdd9ff' },
  { key: 'deepSpace', label: 'DEEP SPACE', sky: ['#0b1324', '#111c32', '#212b47'], tile: '#304461', music: 5, motion: 'glints', tint: '#a3d6ed' },
  { key: 'nebula', label: 'NEBULA', sky: ['#171834', '#2d355b', '#493354'], tile: '#5b487c', music: 5, motion: 'motes', tint: '#dfb1f0' },
  { key: 'galaxy', label: 'GALAXY', sky: ['#1b1434', '#38234e', '#312343'], tile: '#713f77', music: 5, motion: 'glints', tint: '#ead6ff' },
  { key: 'cosmos', label: 'COSMOS', sky: ['#0e182e', '#1c3152', '#282750'], tile: '#414e85', music: 5, motion: 'glints', tint: '#bdd9f7' },
] as const

export type Scenery = typeof SCENERY[number]
export const SCENERY_BLEND_MS = 950
export const sceneryIndex = (score: number) => Math.min(SCENERY.length - 1, Math.max(0, Math.floor(score / 10)))
export const sceneryAt = (score: number) => SCENERY[sceneryIndex(score)]

const historical = [SCENERY[0], SCENERY[2], SCENERY[4], SCENERY[8], SCENERY[10], SCENERY[18]] as const
export const sceneryFor = (score: number, band: number, endless: boolean) => endless ? sceneryAt(score) : historical[band]
