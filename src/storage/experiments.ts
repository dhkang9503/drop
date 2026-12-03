import { validPressure, type Pressure } from '../engine/pressure'

export type Experiment = { preset: Pressure; lab: boolean; seed?: number }

export function experimentFrom(search: string): Experiment {
  const params = new URLSearchParams(search)
  const preset = params.get('pressure')
  const raw = params.get('seed')
  const seed = raw !== null && /^\d{1,10}$/.test(raw) && Number(raw) <= 0xffffffff ? Number(raw) : undefined
  return { preset: validPressure(preset) ? preset : 'standard', lab: validPressure(preset) || seed !== undefined, seed }
}

export const experimentKey = (experiment: Experiment) =>
  `${experiment.lab ? 'lab.' : ''}${experiment.preset}${experiment.seed === undefined ? '' : `.seed${experiment.seed}`}`
