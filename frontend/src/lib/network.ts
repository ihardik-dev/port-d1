import rawNetwork from '../data/metroNetwork.json'
import type { Journey, NetworkData, NetworkEdge, NetworkStation, NetworkTransfer } from '../types'
import { haversineKm } from './lines'

export const METRO_NETWORK = rawNetwork as unknown as NetworkData

export const STATION_BY_ID: Map<string, NetworkStation> = new Map(
  METRO_NETWORK.stations.map((station) => [station.id, station]),
)

export const VIEW_WIDTH = METRO_NETWORK.viewBox[0]
export const VIEW_HEIGHT = METRO_NETWORK.viewBox[1]

export const TRANSFER_BY_PAIR: Map<string, NetworkTransfer> = new Map()
for (const transfer of METRO_NETWORK.transfers) {
  TRANSFER_BY_PAIR.set(`${transfer.from}:${transfer.to}`, transfer)
  TRANSFER_BY_PAIR.set(`${transfer.to}:${transfer.from}`, transfer)
}

export function getEdgePairKey(a: string, b: string): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`
}

/** Shared segments between two physical lines so the map draws them side by side. */
export const PARALLEL_EDGE_OFFSETS: Map<string, number> = (() => {
  const byPair = new Map<string, NetworkEdge[]>()
  for (const edge of METRO_NETWORK.edges) {
    const key = getEdgePairKey(edge[0], edge[1])
    const list = byPair.get(key)
    if (list) list.push(edge)
    else byPair.set(key, [edge])
  }

  const offsets = new Map<string, number>()
  const spacing = 4.6
  for (const edges of byPair.values()) {
    if (edges.length <= 1) continue
    edges.forEach((edge, idx) => {
      const offset = (idx - (edges.length - 1) / 2) * spacing
      offsets.set(`${edge[0]}:${edge[1]}:${edge[2]}`, offset)
    })
  }
  return offsets
})()

export function getJourneyDistanceKm(journey: Journey): number | null {
  let total = 0
  let measured = 0
  for (let i = 0; i < journey.station_ids.length - 1; i += 1) {
    const a = STATION_BY_ID.get(journey.station_ids[i])
    const b = STATION_BY_ID.get(journey.station_ids[i + 1])
    if (!a || !b || a.id === b.id) continue
    total += haversineKm(a.lat, a.lon, b.lat, b.lon)
    measured += 1
  }
  return measured > 0 ? total : null
}

export function getDirectDistanceKm(originId: string, destinationId: string): number | null {
  const a = STATION_BY_ID.get(originId)
  const b = STATION_BY_ID.get(destinationId)
  if (!a || !b || a.id === b.id) return null
  return haversineKm(a.lat, a.lon, b.lat, b.lon)
}

export function getLegDistanceKm(stopIds: string[]): number | null {
  let total = 0
  let measured = 0
  for (let i = 0; i < stopIds.length - 1; i += 1) {
    const a = STATION_BY_ID.get(stopIds[i])
    const b = STATION_BY_ID.get(stopIds[i + 1])
    if (!a || !b || a.id === b.id) continue
    total += haversineKm(a.lat, a.lon, b.lat, b.lon)
    measured += 1
  }
  return measured > 0 ? total : null
}

export function getYamunaPath(points: [number, number][]): string {
  if (points.length < 2) return ''
  const [first, ...rest] = points
  let d = `M ${first[0]} ${first[1]}`
  for (let i = 0; i < rest.length - 1; i += 1) {
    const curr = rest[i]
    const next = rest[i + 1]
    const midX = (curr[0] + next[0]) / 2
    const midY = (curr[1] + next[1]) / 2
    d += ` Q ${curr[0]} ${curr[1]} ${midX} ${midY}`
  }
  const last = rest[rest.length - 1]
  d += ` L ${last[0]} ${last[1]}`
  return d
}

export type NearestStationResult = {
  station: NetworkStation
  distanceKm: number
}

export function findNearestStations(
  lat: number,
  lon: number,
  limit = 3,
): NearestStationResult[] {
  return METRO_NETWORK.stations
    .map((station) => ({
      station,
      distanceKm: haversineKm(lat, lon, station.lat, station.lon),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit)
}
