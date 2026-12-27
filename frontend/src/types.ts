export type Station = {
  id: string
  name: string
  lines: string[]
}

export type JourneyStop = {
  id: string
  name: string
}

export type TrainLeg = {
  kind: 'train'
  line: string
  towards: string | null
  stops: JourneyStop[]
}

export type WalkingLeg = {
  kind: 'walk'
  stops: JourneyStop[]
}

export type JourneyLeg = TrainLeg | WalkingLeg

export type Journey = {
  station_ids: string[]
  total_seconds: number
  transfer_count: number
  stops: JourneyStop[]
  legs: JourneyLeg[]
}

export type JourneyComparison = {
  fastest: Journey | null
  fewest_transfers: Journey | null
}

export type RouteOptionKey = 'fastest' | 'fewest_transfers'

export type NetworkStation = {
  id: string
  name: string
  lat: number
  lon: number
  x: number
  y: number
  lines: string[]
  interchange: boolean
}

export type NetworkEdge = [string, string, string]

export type NetworkTransfer = {
  from: string
  to: string
  seconds: number
}

export type NetworkData = {
  viewBox: [number, number]
  stations: NetworkStation[]
  edges: NetworkEdge[]
  transfers: NetworkTransfer[]
  yamuna: [number, number][]
}
