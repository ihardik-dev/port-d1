import type { Journey } from '../types'
import { STATION_BY_ID } from './network'

export const ROUTE_PULSE_WIDTH = 20
export const ROUTE_PULSE_HEIGHT = 8.6
export const ROUTE_PULSE_TRAIN_PATH = 'M-5 1.6h9.7V.2L3-1.7h-8zm1.6-2.1H1m1.4 0H3'

export function getRoutePulseDurationMs(journey: Journey): number {
  let length = 0
  for (const leg of journey.legs) {
    const lastStop = leg.stops.length - 1
    const step = leg.kind === 'walk' ? lastStop : 1
    for (let i = 0; i < lastStop; i += step) {
      const from = STATION_BY_ID.get(leg.stops[i].id)
      const to = STATION_BY_ID.get(leg.stops[i + step].id)
      if (from && to) length += Math.hypot(to.x - from.x, to.y - from.y)
    }
  }
  return Math.round(Math.max(3.2, Math.min(9.5, length / 72)) * 100) * 10
}
