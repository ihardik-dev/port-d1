import type { Journey, JourneyStop } from '../types'

export type ThemeMode = 'light' | 'dark'

export type LineMeta = {
  key: string
  label: string
  shortLabel: string
  code: string
  color: string
  darkColor: string
  textColor: string
  darkTextColor: string
}

export const LINE_ORDER = [
  'RED',
  'YELLOW',
  'BLUE',
  'GREEN',
  'VIOLET',
  'PINK',
  'MAGENTA',
  'ORANGE/AIRPORT',
  'AQUA',
  'GRAY',
  'RAPID',
] as const

export const LINE_META: Record<string, LineMeta> = {
  RED: {
    key: 'RED',
    label: 'Red Line',
    shortLabel: 'Red',
    code: 'R',
    color: '#C8232C',
    darkColor: '#EF5350',
    textColor: '#FFFFFF',
    darkTextColor: '#111214',
  },
  YELLOW: {
    key: 'YELLOW',
    label: 'Yellow Line',
    shortLabel: 'Yellow',
    code: 'Y',
    color: '#E5B200',
    darkColor: '#F5C830',
    textColor: '#161614',
    darkTextColor: '#111214',
  },
  BLUE: {
    key: 'BLUE',
    label: 'Blue Line',
    shortLabel: 'Blue',
    code: 'B',
    color: '#1450A3',
    darkColor: '#4B8FF2',
    textColor: '#FFFFFF',
    darkTextColor: '#111214',
  },
  GREEN: {
    key: 'GREEN',
    label: 'Green Line',
    shortLabel: 'Green',
    code: 'G',
    color: '#1B8242',
    darkColor: '#3CC46E',
    textColor: '#FFFFFF',
    darkTextColor: '#111214',
  },
  VIOLET: {
    key: 'VIOLET',
    label: 'Violet Line',
    shortLabel: 'Violet',
    code: 'V',
    color: '#6A3D9A',
    darkColor: '#A97BE0',
    textColor: '#FFFFFF',
    darkTextColor: '#111214',
  },
  PINK: {
    key: 'PINK',
    label: 'Pink Line',
    shortLabel: 'Pink',
    code: 'P',
    color: '#D4528A',
    darkColor: '#F075AB',
    textColor: '#FFFFFF',
    darkTextColor: '#111214',
  },
  MAGENTA: {
    key: 'MAGENTA',
    label: 'Magenta Line',
    shortLabel: 'Magenta',
    code: 'M',
    color: '#991F62',
    darkColor: '#DC53A0',
    textColor: '#FFFFFF',
    darkTextColor: '#111214',
  },
  'ORANGE/AIRPORT': {
    key: 'ORANGE/AIRPORT',
    label: 'Airport Express',
    shortLabel: 'Airport Exp',
    code: 'AE',
    color: '#D96218',
    darkColor: '#F28B3D',
    textColor: '#FFFFFF',
    darkTextColor: '#111214',
  },
  AQUA: {
    key: 'AQUA',
    label: 'Aqua Line',
    shortLabel: 'Aqua',
    code: 'AQ',
    color: '#009E8E',
    darkColor: '#2EC9B8',
    textColor: '#FFFFFF',
    darkTextColor: '#111214',
  },
  GRAY: {
    key: 'GRAY',
    label: 'Gray Line',
    shortLabel: 'Gray',
    code: 'GR',
    color: '#697077',
    darkColor: '#A2A9B2',
    textColor: '#FFFFFF',
    darkTextColor: '#111214',
  },
  RAPID: {
    key: 'RAPID',
    label: 'Rapid Metro',
    shortLabel: 'Rapid',
    code: 'RM',
    color: '#0082C8',
    darkColor: '#45B2ED',
    textColor: '#FFFFFF',
    darkTextColor: '#111214',
  },
}

const FALLBACK_META: LineMeta = {
  key: 'UNKNOWN',
  label: 'Metro Line',
  shortLabel: 'Metro',
  code: 'M',
  color: '#5B5852',
  darkColor: '#A2A9B2',
  textColor: '#FFFFFF',
  darkTextColor: '#111214',
}

export function getLineMeta(lineKey: string): LineMeta {
  const normalized = lineKey.trim().toUpperCase()
  return (
    LINE_META[normalized] ?? {
      ...FALLBACK_META,
      key: normalized,
      label: `${formatLineName(normalized)} Line`,
      shortLabel: formatLineName(normalized),
      code: normalized.slice(0, 2) || 'M',
    }
  )
}

export function getLineVarName(lineKey: string): string {
  const normalized = lineKey.trim().toUpperCase()
  if (normalized === 'ORANGE/AIRPORT') return 'airport'
  if (normalized in LINE_META) return normalized.toLowerCase()
  return 'unknown'
}

export function getLineStroke(lineKey: string, theme: ThemeMode): string {
  const meta = getLineMeta(lineKey)
  return theme === 'dark' ? meta.darkColor : meta.color
}

export function getLineBadgeColors(lineKey: string): {
  backgroundColor: string
  color: string
} {
  const token = getLineVarName(lineKey)
  return {
    backgroundColor: `var(--line-${token})`,
    color: `var(--line-${token}-ink)`,
  }
}

export function formatLineName(line: string): string {
  if (line.toUpperCase() === 'ORANGE/AIRPORT') return 'Airport Express'
  return line
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

export function sortLineKeys(lines: string[]): string[] {
  return [...new Set(lines.map((line) => line.toUpperCase()))].sort((a, b) => {
    const ai = LINE_ORDER.indexOf(a as (typeof LINE_ORDER)[number])
    const bi = LINE_ORDER.indexOf(b as (typeof LINE_ORDER)[number])
    if (ai === -1 && bi === -1) return a.localeCompare(b)
    if (ai === -1) return 1
    if (bi === -1) return -1
    return ai - bi
  })
}

export function formatDuration(totalSeconds: number): string {
  const rounded = Math.max(0, Math.round(totalSeconds))
  const minutes = Math.floor(rounded / 60)
  const seconds = rounded % 60
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60)
    const remMin = minutes % 60
    return remMin === 0 ? `${hours}h` : `${hours}h ${remMin}m`
  }
  return seconds === 0 ? `${minutes} min` : `${minutes}m ${seconds}s`
}

export function formatMinutesRounded(totalSeconds: number): string {
  const minutes = Math.max(1, Math.round(totalSeconds / 60))
  return `${minutes} min`
}

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const R = 6371
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function sameJourney(a: Journey | null, b: Journey | null): boolean {
  if (!a || !b) return false
  if (a.total_seconds !== b.total_seconds || a.transfer_count !== b.transfer_count) {
    return false
  }
  if (a.legs.length !== b.legs.length) return false

  return a.legs.every((leg, index) => {
    const other = b.legs[index]
    if (leg.kind !== other.kind || leg.stops.length !== other.stops.length) return false
    if (leg.kind === 'train' && other.kind === 'train') {
      if (leg.line !== other.line || leg.towards !== other.towards) return false
    }
    return leg.stops.every((stop, stopIndex) => stop.id === other.stops[stopIndex].id)
  })
}

export function getInterchangeStops(journey: Journey): JourneyStop[] {
  const result: JourneyStop[] = []
  const seen = new Set<string>()
  for (let i = 0; i < journey.legs.length - 1; i += 1) {
    const current = journey.legs[i]
    const next = journey.legs[i + 1]
    if (current.kind === 'train' && next.kind === 'train') {
      const stop = current.stops[current.stops.length - 1]
      if (stop && !seen.has(stop.id)) {
        seen.add(stop.id)
        result.push(stop)
      }
    } else if (current.kind === 'walk') {
      const from = current.stops[0]
      const to = current.stops[current.stops.length - 1]
      const key = `${from?.id ?? ''}-${to?.id ?? ''}`
      if (from && to && !seen.has(key)) {
        seen.add(key)
        result.push({ id: from.id, name: `${from.name} ↔ ${to.name}` })
      }
    }
  }
  return result
}

export function getUniqueStationCount(journey: Journey): number {
  const collapsed: string[] = []
  for (const id of journey.station_ids) {
    if (collapsed[collapsed.length - 1] !== id) {
      collapsed.push(id)
    }
  }
  return collapsed.length
}

export function buildComparisonInsight(
  fastest: Journey,
  fewest: Journey,
  selected: 'fastest' | 'fewest_transfers',
): string {
  const timeDiffSec = fewest.total_seconds - fastest.total_seconds
  const timeDiffMin = Math.round(Math.abs(timeDiffSec) / 60)
  const transferDiff = fastest.transfer_count - fewest.transfer_count
  const transferWord = Math.abs(transferDiff) === 1 ? 'interchange' : 'interchanges'

  if (selected === 'fastest') {
    if (timeDiffSec <= 0) {
      return `Matches the fewest-transfer journey at ${formatDuration(fastest.total_seconds)}.`
    }
    const minPhrase = timeDiffMin === 0 ? 'under a minute' : `about ${timeDiffMin} min`
    if (transferDiff > 0) {
      return `Saves ${minPhrase} overall compared to the fewest-transfer option, using ${transferDiff} extra ${transferWord}.`
    }
    return `Saves ${minPhrase} overall with the same number of interchanges.`
  }

  // selected === 'fewest_transfers'
  const extraMin = timeDiffMin === 0 ? 'under a minute' : `about ${timeDiffMin} min`
  if (transferDiff > 0) {
    if (timeDiffSec > 0) {
      return `Avoids ${transferDiff} ${transferWord} compared to the fastest route, adding ${extraMin} to the estimated trip.`
    }
    return `Avoids ${transferDiff} ${transferWord} with virtually no extra travel time.`
  }
  return `Same transfer count as the fastest option, taking ${extraMin} longer.`
}
