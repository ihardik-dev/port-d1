import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject, WheelEvent as ReactWheelEvent } from 'react'
import { getLineMeta, getLineVarName, LINE_ORDER, sortLineKeys } from '../lib/lines'
import {
  getEdgePairKey,
  getYamunaPath,
  METRO_NETWORK,
  PARALLEL_EDGE_OFFSETS,
  STATION_BY_ID,
  VIEW_HEIGHT,
  VIEW_WIDTH,
} from '../lib/network'
import type { Journey, NetworkStation, Station } from '../types'
import { getRoutePulseDurationMs, ROUTE_PULSE_HEIGHT, ROUTE_PULSE_TRAIN_PATH, ROUTE_PULSE_WIDTH } from '../lib/routePulse'
import {
  CloseIcon,
  MinusIcon,
  PlusIcon,
  ResetIcon,
  TargetIcon,
} from './Icons'
import { LineStrip } from './LineBadge'

type ViewBox = { x: number; y: number; w: number; h: number }
type MapSize = { width: number; height: number }

function strokeTiming(index: number, count: number, reverse: boolean) {
  const step = (reverse ? 175 : 330) / count
  return {
    strokeDasharray: '1 2',
    animation: `trace-route ${step}ms linear ${(reverse ? count - index - 1 : index) * step}ms ${reverse ? 'reverse' : 'normal'} both`,
  }
}

const MIN_W = 140
const STATION_LABEL_SIZE_PX = 12 * 0.96

function getMapScale(viewBox: ViewBox, size: MapSize): number {
  return Math.min(size.width / viewBox.w, size.height / viewBox.h)
}

const ATLAS_LABELS: ReadonlyArray<{
  id: string
  label: string
  dx: number
  dy: number
  anchor: 'start' | 'end' | 'middle'
  badgeLine?: string
}> = [
  { id: '36', label: 'Samaypur Badli', dx: 9, dy: -8, anchor: 'start', badgeLine: 'YELLOW' },
  { id: '21', label: 'Rithala', dx: -9, dy: -8, anchor: 'end', badgeLine: 'RED' },
  { id: '8', label: 'Kashmere Gate', dx: -10, dy: -9, anchor: 'end' },
  { id: '49', label: 'New Delhi', dx: -10, dy: -6, anchor: 'end' },
  { id: '50', label: 'Rajiv Chowk', dx: 12, dy: -2, anchor: 'start' },
  { id: '59', label: 'Hauz Khas', dx: -10, dy: 4, anchor: 'end' },
  { id: '71', label: 'HUDA City Centre', dx: -9, dy: 14, anchor: 'end', badgeLine: 'YELLOW' },
  { id: '121', label: 'Dwarka Sec-21', dx: -9, dy: 14, anchor: 'end', badgeLine: 'BLUE' },
  { id: '81', label: 'Botanical Garden', dx: -11, dy: -9, anchor: 'end' },
  { id: '72', label: 'Vaishali', dx: 9, dy: -5, anchor: 'start', badgeLine: 'BLUE' },
  { id: '238', label: 'Noida Elec. City', dx: 0, dy: -12, anchor: 'middle', badgeLine: 'BLUE' },
  { id: '218', label: 'Shiv Vihar', dx: 9, dy: 3, anchor: 'start', badgeLine: 'PINK' },
  { id: '220', label: 'Raja Nahar Singh', dx: -10, dy: 4, anchor: 'end', badgeLine: 'VIOLET' },
  { id: '202', label: 'Brig. Hoshiyar Singh', dx: 6, dy: -12, anchor: 'start', badgeLine: 'GREEN' },
  { id: '520', label: 'Depot Station', dx: 0, dy: -12, anchor: 'middle', badgeLine: 'AQUA' },
  { id: '225', label: 'Shaheed Sthal', dx: 9, dy: 3, anchor: 'start', badgeLine: 'RED' },
  { id: '241', label: 'Dhansa Bus Stand', dx: 0, dy: -12, anchor: 'middle', badgeLine: 'GRAY' },
  { id: '172', label: 'Sector 55-56', dx: 10, dy: 4, anchor: 'start', badgeLine: 'RAPID' },
]

const ATLAS_LABEL_IDS = new Set(ATLAS_LABELS.map((item) => item.id))

const NCR_DISTRICTS: ReadonlyArray<{ label: string; x: number; y: number; size: number }> = [
  { label: 'ROHINI', x: 280, y: 74, size: 12 },
  { label: 'NORTH DELHI', x: 454, y: 76, size: 10.5 },
  { label: 'BAHADURGARH', x: 98, y: 158, size: 9.5 },
  { label: 'SHAHDARA', x: 642, y: 118, size: 10 },
  { label: 'GHAZIABAD', x: 760, y: 132, size: 11 },
  { label: 'WEST DELHI', x: 248, y: 196, size: 11 },
  { label: 'EAST DELHI', x: 660, y: 186, size: 10 },
  { label: 'CENTRAL DELHI', x: 422, y: 264, size: 10.5 },
  { label: 'DWARKA', x: 158, y: 332, size: 11.5 },
  { label: 'NOIDA', x: 774, y: 306, size: 13 },
  { label: 'SOUTH DELHI', x: 468, y: 456, size: 11.5 },
  { label: 'GURUGRAM', x: 264, y: 558, size: 13 },
  { label: 'GREATER NOIDA', x: 874, y: 556, size: 11 },
  { label: 'FARIDABAD', x: 684, y: 590, size: 12 },
]

type PlacedZoomLabel = {
  station: NetworkStation
  rx: number
  ry: number
  w: number
  h: number
  tx: number
  ty: number
  fs: number
  anchor: 'start' | 'end' | 'middle'
}

/**
 * Collision-free label solver for zoomed-in stations.
 * Places interchange labels first, then regular stations in viewport,
 * skipping labels that would collide until the user zooms in further.
 */
function resolveZoomLabels(
  stations: NetworkStation[],
  existingRects: Array<{ x: number; y: number; w: number; h: number }>,
  viewBox: ViewBox,
  markerScale: number,
  labelFontSize: number,
  showAll: boolean,
): PlacedZoomLabel[] {
  const pad = 28 * markerScale
  const minX = viewBox.x - pad
  const maxX = viewBox.x + viewBox.w + pad
  const minY = viewBox.y - pad
  const maxY = viewBox.y + viewBox.h + pad

  const occupied = existingRects.map((r) => ({ ...r }))
  const placed: PlacedZoomLabel[] = []

  // Prioritize interchanges over regular stations
  const candidates = stations
    .filter((s) => {
      if (!showAll && !s.interchange) return false
      return s.x >= minX && s.x <= maxX && s.y >= minY && s.y <= maxY
    })
    .sort((a, b) => Number(b.interchange) - Number(a.interchange))

  const gap = 7.5 * markerScale

  for (const s of candidates) {
    const fs = labelFontSize
    const w = s.name.length * fs * 0.54 + 4 * markerScale
    const h = fs + 2.8 * markerScale

    const slots: Array<{ rx: number; ry: number; tx: number; ty: number; anchor: 'start' | 'end' | 'middle' }> = [
      // right
      { rx: s.x + gap - 2 * markerScale, ry: s.y - h / 2, tx: s.x + gap, ty: s.y + fs * 0.34, anchor: 'start' },
      // left
      { rx: s.x - gap - w + 2 * markerScale, ry: s.y - h / 2, tx: s.x - gap, ty: s.y + fs * 0.34, anchor: 'end' },
      // above
      { rx: s.x - w / 2, ry: s.y - gap - h, tx: s.x, ty: s.y - gap - 2.2 * markerScale, anchor: 'middle' },
      // below
      { rx: s.x - w / 2, ry: s.y + gap, tx: s.x, ty: s.y + gap + fs * 0.92, anchor: 'middle' },
      // top-right
      { rx: s.x + gap * 0.7 - 2 * markerScale, ry: s.y - gap * 0.6 - h, tx: s.x + gap * 0.7, ty: s.y - gap * 0.6 - 2 * markerScale, anchor: 'start' },
      // bottom-left
      { rx: s.x - gap * 0.7 - w + 2 * markerScale, ry: s.y + gap * 0.6, tx: s.x - gap * 0.7, ty: s.y + gap * 0.6 + fs * 0.92, anchor: 'end' },
      // top-left
      { rx: s.x - gap * 0.7 - w + 2 * markerScale, ry: s.y - gap * 0.6 - h, tx: s.x - gap * 0.7, ty: s.y - gap * 0.6 - 2 * markerScale, anchor: 'end' },
      // bottom-right
      { rx: s.x + gap * 0.7 - 2 * markerScale, ry: s.y + gap * 0.6, tx: s.x + gap * 0.7, ty: s.y + gap * 0.6 + fs * 0.92, anchor: 'start' },
    ]

    let chosen: (typeof slots)[number] | null = null
    for (const slot of slots) {
      let hits = false
      for (const other of occupied) {
        if (rectOverlapArea(slot.rx, slot.ry, w, h, other.x, other.y, other.w, other.h, 1.5 * markerScale) > 0) {
          hits = true
          break
        }
      }
      if (!hits) {
        chosen = slot
        break
      }
    }

    if (chosen) {
      occupied.push({ x: chosen.rx, y: chosen.ry, w, h })
      placed.push({
        station: s,
        rx: chosen.rx,
        ry: chosen.ry,
        w,
        h,
        tx: chosen.tx,
        ty: chosen.ty,
        fs,
        anchor: chosen.anchor,
      })
    }
  }

  return placed
}

type PlacedPlaque = {
  station: NetworkStation
  role: 'origin' | 'destination' | 'transfer'
  x: number
  y: number
  w: number
  h: number
  fontSize: number
  leaderX: number
  leaderY: number
}

function rectOverlapArea(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  pad = 0,
): number {
  const ox = Math.max(0, Math.min(ax + aw + pad, bx + bw) - Math.max(ax - pad, bx))
  const oy = Math.max(0, Math.min(ay + ah + pad, by + bh) - Math.max(ay - pad, by))
  return ox * oy
}

function resolveRoutePlaques(
  items: Array<{ station: NetworkStation; role: 'origin' | 'destination' | 'transfer' }>,
  activeCoords: Array<{ x: number; y: number }>,
  viewBox: ViewBox,
  markerScale: number,
  fontSize: number,
  safeBottomSvg: number,
): PlacedPlaque[] {
  const placed: PlacedPlaque[] = []
  const padX = 5.5 * markerScale
  const edgeMargin = 8 * markerScale
  const gap = 10 * markerScale
  const farGap = 28 * markerScale
  const minBoundX = viewBox.x + edgeMargin
  const minBoundY = viewBox.y + edgeMargin
  const maxBoundY = viewBox.y + viewBox.h - edgeMargin - safeBottomSvg

  for (const item of items) {
    const { station, role } = item
    const w = Math.max(44 * markerScale, station.name.length * fontSize * 0.56 + padX * 1.6)
    const h = fontSize + 6 * markerScale

    const candidates: Array<[number, number, number]> = [
      [station.x - w / 2, station.y - h - gap, role === 'origin' ? 0 : 12],
      [station.x - w / 2, station.y + gap, 12],
      [station.x + gap, station.y - h / 2, 12],
      [station.x - w - gap, station.y - h / 2, role === 'origin' ? 16 : 0],
      [station.x + gap * 0.8, station.y - h - gap * 0.8, 28],
      [station.x - w - gap * 0.8, station.y - h - gap * 0.8, 28],
      [station.x + gap * 0.8, station.y + gap * 0.8, 28],
      [station.x - w - gap * 0.8, station.y + gap * 0.8, 28],
      [station.x - w / 2, station.y - h - farGap, 75],
      [station.x - w / 2, station.y + farGap, 75],
      [station.x + farGap, station.y - h / 2, 85],
      [station.x - w - farGap, station.y - h / 2, 85],
      [station.x + farGap * 0.9, station.y - h - farGap * 0.9, 100],
      [station.x - w - farGap * 0.9, station.y + farGap * 0.9, 100],
    ]

    let bestScore = Infinity
    let bestRect = { x: candidates[0][0], y: candidates[0][1] }

    for (const [rawX, rawY, basePenalty] of candidates) {
      const rx = Math.max(
        minBoundX,
        Math.min(viewBox.x + viewBox.w - w - edgeMargin, rawX),
      )
      const ry = Math.max(
        minBoundY,
        Math.min(maxBoundY - h, rawY),
      )

      let score = basePenalty
      score += Math.hypot(rx - rawX, ry - rawY) * 1.4

      for (const other of placed) {
        const overlap = rectOverlapArea(
          rx,
          ry,
          w,
          h,
          other.x,
          other.y,
          other.w,
          other.h,
          5 * markerScale,
        )
        if (overlap > 0) {
          score += 5000 + overlap * 12
        }
      }

      for (const pt of activeCoords) {
        if (
          pt.x >= rx - 5 * markerScale &&
          pt.x <= rx + w + 5 * markerScale &&
          pt.y >= ry - 5 * markerScale &&
          pt.y <= ry + h + 5 * markerScale
        ) {
          score += Math.hypot(pt.x - station.x, pt.y - station.y) < 1 ? 800 : 190
        }
      }

      if (score < bestScore) {
        bestScore = score
        bestRect = { x: rx, y: ry }
      }
    }

    const leaderX = Math.max(bestRect.x, Math.min(bestRect.x + w, station.x))
    const leaderY = Math.max(bestRect.y, Math.min(bestRect.y + h, station.y))

    placed.push({
      station,
      role,
      x: bestRect.x,
      y: bestRect.y,
      w,
      h,
      fontSize,
      leaderX,
      leaderY,
    })
  }

  return placed
}

function offsetSegment(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  offset: number,
): [number, number, number, number] {
  if (offset === 0) return [x1, y1, x2, y2]
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.hypot(dx, dy) || 1
  const nx = -dy / len
  const ny = dx / len
  return [x1 + nx * offset, y1 + ny * offset, x2 + nx * offset, y2 + ny * offset]
}

function getFullViewForViewport(): ViewBox {
  return { x: -VIEW_WIDTH * 0.06, y: -VIEW_HEIGHT * 0.06, w: VIEW_WIDTH * 1.12, h: VIEW_HEIGHT * 1.12 }
}

function clampView(vb: ViewBox): ViewBox {
  const aspect = VIEW_HEIGHT / VIEW_WIDTH
  const w = Math.max(MIN_W, Math.min(VIEW_WIDTH * 1.55, vb.w))
  const h = w * aspect
  const maxOverscrollX = VIEW_WIDTH * 0.55
  const maxOverscrollY = VIEW_HEIGHT * 0.55
  const x = Math.max(-maxOverscrollX, Math.min(VIEW_WIDTH - w + maxOverscrollX, vb.x))
  const y = Math.max(-maxOverscrollY, Math.min(VIEW_HEIGHT - h + maxOverscrollY, vb.y))
  return { x, y, w, h }
}

function computeFitBox(
  stationIds: string[],
  containerAspect?: number,
): ViewBox {
  const coords = stationIds
    .map((id) => STATION_BY_ID.get(id))
    .filter((s): s is NetworkStation => Boolean(s))

  if (coords.length === 0) return getFullViewForViewport()

  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const s of coords) {
    if (s.x < minX) minX = s.x
    if (s.x > maxX) maxX = s.x
    if (s.y < minY) minY = s.y
    if (s.y > maxY) maxY = s.y
  }

  const isDesktop = typeof window !== 'undefined' && window.innerWidth > 900
  const spanX = Math.max(maxX - minX, 90)
  const spanY = Math.max(maxY - minY, 70)
  const aspect = VIEW_HEIGHT / VIEW_WIDTH
  const actualAspect =
    containerAspect && containerAspect > 0
      ? containerAspect
      : typeof window !== 'undefined' && window.innerWidth > 0
        ? window.innerHeight / window.innerWidth
        : aspect

  // Leave space for station plaques and map controls.
  const neededVisibleW = spanX / (isDesktop ? 0.78 : 0.70)
  const neededVisibleH = spanY / 0.76

  const widthPerUnit = Math.max(1, aspect / actualAspect)
  const heightPerUnit = Math.max(aspect, actualAspect)
  const fitWidth = Math.max(neededVisibleW / widthPerUnit, neededVisibleH / heightPerUnit)
  const w = Math.max(MIN_W, Math.min(VIEW_WIDTH * 1.48, fitWidth))
  const h = w * aspect

  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const camOffsetX = isDesktop ? w * widthPerUnit * 0.04 : 0
  const camOffsetY = w * heightPerUnit * 0.035
  return clampView({ x: cx - w / 2 + camOffsetX, y: cy - h / 2 + camOffsetY, w, h })
}

type MetroMapProps = {
  isMobile: boolean
  schematicOpened: RefObject<boolean>
  visible: boolean
  idle: boolean
  previewStations: readonly Station[] | null
  journey: Journey | null
  selectedLine: string | null
  from: Station | null
  to: Station | null
  highlightedStationId: string | null
  focusStationTrigger: { id: string; nonce: number } | null
  onPickOrigin: (station: Station) => void
  onPickDestination: (station: Station) => void
  onSwitchToSatellite: () => void
}

export default function MetroMap({
  isMobile,
  schematicOpened,
  visible,
  idle,
  previewStations,
  journey,
  selectedLine,
  from,
  to,
  highlightedStationId,
  focusStationTrigger,
  onPickOrigin,
  onPickDestination,
  onSwitchToSatellite,
}: MetroMapProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [showEntryRipple, setShowEntryRipple] = useState(false)
  useEffect(() => {
    if (!visible || schematicOpened.current) return
    const frame = requestAnimationFrame(() => {
      schematicOpened.current = true
      if (idle && !matchMedia('(prefers-reduced-motion: reduce)').matches) setShowEntryRipple(true)
    })
    return () => cancelAnimationFrame(frame)
  }, [visible, idle, schematicOpened])

  useEffect(() => {
    if (!showEntryRipple) return
    const timeout = window.setTimeout(() => setShowEntryRipple(false), 1050)
    return () => window.clearTimeout(timeout)
  }, [showEntryRipple])
  const riverPathId = useId()
  const touchPoints = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ box: ViewBox; distance: number; x: number; y: number } | null>(null)
  const animRef = useRef<number | null>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    startBox: ViewBox
    moved: boolean
  } | null>(null)

  const [viewBox, setViewBox] = useState<ViewBox>(() => getFullViewForViewport())
  const viewBoxRef = useRef<ViewBox>(viewBox)
  const hasFittedInitialView = useRef(false)
  const [mapSize, setMapSize] = useState<MapSize | null>(null)
  const mapAspect = mapSize ? mapSize.height / mapSize.width : undefined

  const [isDragging, setIsDragging] = useState(false)
  const [hoveredStationId, setHoveredStationId] = useState<string | null>(null)
  const [selectedPopupId, setSelectedPopupId] = useState<string | null>(null)
  const [legendOpen, setLegendOpen] = useState(false)
  const [lockedLegendLine, setLockedLegendLine] = useState<string | null>(null)
  const [hoveredLegendLine, setHoveredLegendLine] = useState<string | null>(null)
  const activeLegendLine = selectedLine ?? hoveredLegendLine ?? lockedLegendLine
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
      : false,
  )

  useEffect(() => {
    viewBoxRef.current = viewBox
  }, [viewBox])

  useEffect(() => {
    if (!window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (event: MediaQueryListEvent) => setPrefersReducedMotion(event.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const animateToBox = useCallback((targetRaw: ViewBox) => {
    const target = clampView(targetRaw)
    if (animRef.current !== null) {
      window.cancelAnimationFrame(animRef.current)
      animRef.current = null
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      animRef.current = window.requestAnimationFrame(() => {
        setViewBox(target)
        animRef.current = null
      })
      return
    }
    const start = viewBoxRef.current
    const startTime = performance.now()
    const duration = 380

    function tick(now: number) {
      const t = Math.min(1, (now - startTime) / duration)
      const ease = 1 - Math.pow(1 - t, 3)
      setViewBox({
        x: start.x + (target.x - start.x) * ease,
        y: start.y + (target.y - start.y) * ease,
        w: start.w + (target.w - start.w) * ease,
        h: start.h + (target.h - start.h) * ease,
      })
      if (t < 1) {
        animRef.current = window.requestAnimationFrame(tick)
      } else {
        animRef.current = null
      }
    }

    animRef.current = window.requestAnimationFrame(tick)
  }, [])

  useEffect(() => {
    return () => {
      if (animRef.current !== null) window.cancelAnimationFrame(animRef.current)
    }
  }, [])

  useLayoutEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const initialSize = svg.getBoundingClientRect()
    if (initialSize.width > 0 && initialSize.height > 0) {
      setMapSize({ width: initialSize.width, height: initialSize.height })
    }
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width > 0 && height > 0) setMapSize({ width, height })
    })
    observer.observe(svg)
    return () => observer.disconnect()
  }, [])

  // Fit the selected line or journey before the map's first paint.
  useLayoutEffect(() => {
    if (!mapAspect) return
    const stationIds = selectedLine
      ? METRO_NETWORK.stations.filter((station) => station.lines.includes(selectedLine)).map((station) => station.id)
      : journey?.station_ids
    const target = stationIds?.length
      ? computeFitBox(stationIds, mapAspect)
      : getFullViewForViewport()
    if (!hasFittedInitialView.current) {
      hasFittedInitialView.current = true
      viewBoxRef.current = target
      setViewBox(target)
    } else {
      animateToBox(target)
    }
  }, [journey, selectedLine, mapAspect, animateToBox])

  // Pan to station when clicked in itinerary
  useEffect(() => {
    if (!focusStationTrigger) return
    const station = STATION_BY_ID.get(focusStationTrigger.id)
    if (!station) return
    const current = viewBoxRef.current
    const nextW = Math.min(current.w, 420)
    const nextH = nextW * (VIEW_HEIGHT / VIEW_WIDTH)
    animateToBox({
      x: station.x - nextW / 2,
      y: station.y - nextH / 2,
      w: nextW,
      h: nextH,
    })
  }, [focusStationTrigger, animateToBox])

  const yamunaPath = useMemo(() => getYamunaPath(METRO_NETWORK.yamuna), [])

  const routeInfo = useMemo(() => {
    const activeStationIds = new Set<string>()
    const transferStationIds = new Set<string>()
    const stationRouteLines = new Map<string, string>()
    const activeSegments: Array<{
      key: string
      fromId: string
      toId: string
      line: string
      kind: 'train' | 'walk'
    }> = []
    const labelStations: Array<{
      station: NetworkStation
      role: 'origin' | 'destination' | 'transfer'
    }> = []

    if (!journey) {
      return {
        activeStationIds,
        transferStationIds,
        stationRouteLines,
        activeSegments,
        originId: from?.id ?? null,
        destinationId: to?.id ?? null,
        labelStations,
        pulsePath: '',
        pulseDuration: '5s',
        pulseKey: 'none',
      }
    }

    for (const id of journey.station_ids) {
      activeStationIds.add(id)
    }

    const pulsePoints: Array<[number, number]> = []

    journey.legs.forEach((leg, legIndex) => {
      if (leg.kind === 'walk') {
        const a = leg.stops[0]
        const b = leg.stops[leg.stops.length - 1]
        if (a && b) {
          transferStationIds.add(a.id)
          transferStationIds.add(b.id)
          activeSegments.push({
            key: `walk-${a.id}-${b.id}-${legIndex}`,
            fromId: a.id,
            toId: b.id,
            line: 'WALK',
            kind: 'walk',
          })
          const sa = STATION_BY_ID.get(a.id)
          const sb = STATION_BY_ID.get(b.id)
          if (sa && sb) {
            if (pulsePoints.length === 0) pulsePoints.push([sa.x, sa.y])
            pulsePoints.push([sb.x, sb.y])
          }
        }
        return
      }

      if (legIndex > 0) {
        const board = leg.stops[0]
        if (board) transferStationIds.add(board.id)
      }

      for (const stop of leg.stops) {
        stationRouteLines.set(stop.id, leg.line)
      }

      for (let i = 0; i < leg.stops.length - 1; i += 1) {
        const a = leg.stops[i]
        const b = leg.stops[i + 1]
        activeSegments.push({
          key: `train-${leg.line}-${a.id}-${b.id}-${legIndex}-${i}`,
          fromId: a.id,
          toId: b.id,
          line: leg.line,
          kind: 'train',
        })
        const sa = STATION_BY_ID.get(a.id)
        const sb = STATION_BY_ID.get(b.id)
        if (sa && sb) {
          const [u, v] = a.id < b.id ? [a.id, b.id] : [b.id, a.id]
          const offset = PARALLEL_EDGE_OFFSETS.get(`${u}:${v}:${leg.line}`) ?? 0
          const [x1, y1, x2, y2] = offsetSegment(sa.x, sa.y, sb.x, sb.y, offset)
          if (pulsePoints.length === 0) pulsePoints.push([x1, y1])
          pulsePoints.push([x2, y2])
        }
      }
    })

    const pulsePath =
      pulsePoints.length >= 2
        ? pulsePoints
            .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`)
            .join(' ')
        : ''

    const originId = journey.station_ids[0] ?? from?.id ?? null
    const destinationId = journey.station_ids[journey.station_ids.length - 1] ?? to?.id ?? null

    const added = new Set<string>()
    if (originId) {
      const s = STATION_BY_ID.get(originId)
      if (s) {
        labelStations.push({ station: s, role: 'origin' })
        added.add(s.id)
      }
    }
    if (destinationId && !added.has(destinationId)) {
      const s = STATION_BY_ID.get(destinationId)
      if (s) {
        labelStations.push({ station: s, role: 'destination' })
        added.add(s.id)
      }
    }
    for (const tid of transferStationIds) {
      if (added.has(tid)) continue
      const s = STATION_BY_ID.get(tid)
      if (s) {
        labelStations.push({ station: s, role: 'transfer' })
        added.add(s.id)
      }
    }

    return {
      activeStationIds,
      transferStationIds,
      stationRouteLines,
      activeSegments,
      originId,
      destinationId,
      labelStations,
      pulsePath,
      pulseDuration: `${getRoutePulseDurationMs(journey)}ms`,
      pulseKey: `${journey.station_ids.join('-')}-${journey.total_seconds}`,
    }
  }, [journey, from, to])

  // Retain only the previous track during the short reverse stroke on Clear.
  const [lastRoute, setLastRoute] = useState(routeInfo)
  const [leaving, setLeaving] = useState<typeof routeInfo | null>(null)
  if (lastRoute !== routeInfo) {
    setLastRoute(routeInfo)
    const cleared = !journey && !from && !to && lastRoute.activeSegments.length > 0
    setLeaving(cleared && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? lastRoute : null)
  }
  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(() => setLeaving(null), 200)
    return () => window.clearTimeout(timer)
  }, [leaving])
  const retracting = !!leaving
  const track = leaving ?? routeInfo
  const zoomRatio = VIEW_WIDTH / viewBox.w
  const effectiveHoverId = highlightedStationId ?? hoveredStationId
  const hoveredStation = effectiveHoverId ? STATION_BY_ID.get(effectiveHoverId) ?? null : null
  const hoveredHasPlaque = Boolean(
    journey && hoveredStation && routeInfo.labelStations.some((item) => item.station.id === hoveredStation.id),
  )
  const popupStation = selectedPopupId ? STATION_BY_ID.get(selectedPopupId) ?? null : null

  function zoomBy(factor: number, clientX?: number, clientY?: number) {
    if (animRef.current !== null) {
      window.cancelAnimationFrame(animRef.current)
      animRef.current = null
    }
    const vb = viewBoxRef.current
    const rect = svgRef.current?.getBoundingClientRect()
    let fx = 0.5
    let fy = 0.5
    if (rect && rect.width > 0 && rect.height > 0 && clientX !== undefined && clientY !== undefined) {
      const scale = getMapScale(vb, rect)
      fx += (clientX - rect.left - rect.width / 2) / (vb.w * scale)
      fy += (clientY - rect.top - rect.height / 2) / (vb.h * scale)
    }
    const newW = Math.max(MIN_W, Math.min(VIEW_WIDTH * 1.55, vb.w * factor))
    const newH = newW * (VIEW_HEIGHT / VIEW_WIDTH)
    const newX = vb.x + (vb.w - newW) * fx
    const newY = vb.y + (vb.h - newH) * fy
    setViewBox(clampView({ x: newX, y: newY, w: newW, h: newH }))
  }

  function handleWheel(event: ReactWheelEvent<SVGSVGElement>) {
    event.preventDefault()
    const factor = event.deltaY < 0 ? 0.84 : 1.19
    zoomBy(factor, event.clientX, event.clientY)
  }

  function handlePointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return
    if (animRef.current !== null) {
      window.cancelAnimationFrame(animRef.current)
      animRef.current = null
    }
    if (event.pointerType === 'touch') {
      const points = touchPoints.current
      points.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (points.size >= 2) {
        if (!pinch.current) {
          const [a, b] = points.values()
          pinch.current = {
            box: viewBoxRef.current,
            distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
            x: (a.x + b.x) / 2,
            y: (a.y + b.y) / 2,
          }
        }
        for (const id of points.keys()) event.currentTarget.setPointerCapture(id)
        dragRef.current = null
        setIsDragging(true)
        return
      }
    }
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startBox: viewBoxRef.current,
      moved: false,
    }
  }

  function handlePointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const points = touchPoints.current
    if (points.has(event.pointerId)) {
      points.set(event.pointerId, { x: event.clientX, y: event.clientY })
      const gesture = pinch.current
      if (gesture && points.size >= 2) {
        const [a, b] = points.values()
        const rect = event.currentTarget.getBoundingClientRect()
        if (!rect.width || !rect.height) return
        const { box, distance, x, y } = gesture
        const w = Math.max(MIN_W, Math.min(VIEW_WIDTH * 1.55, box.w * distance / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))))
        const h = w * VIEW_HEIGHT / VIEW_WIDTH
        const centerX = rect.left + rect.width / 2
        const centerY = rect.top + rect.height / 2
        const startScale = getMapScale(box, rect)
        const nextScale = getMapScale({ ...box, w, h }, rect)
        setViewBox(clampView({
          x: box.x + (box.w - w) / 2 + (x - centerX) / startScale - ((a.x + b.x) / 2 - centerX) / nextScale,
          y: box.y + (box.h - h) / 2 + (y - centerY) / startScale - ((a.y + b.y) / 2 - centerY) / nextScale,
          w,
          h,
        }))
        return
      }
    }
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const dxPx = event.clientX - drag.startX
    const dyPx = event.clientY - drag.startY
    if (!drag.moved) {
      if (Math.hypot(dxPx, dyPx) < 4) return
      drag.moved = true
      event.currentTarget.setPointerCapture(event.pointerId)
      setIsDragging(true)
    }
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0 || rect.height === 0) return
    const scale = getMapScale(drag.startBox, rect)
    const dx = dxPx / scale
    const dy = dyPx / scale
    setViewBox(
      clampView({
        x: drag.startBox.x - dx,
        y: drag.startBox.y - dy,
        w: drag.startBox.w,
        h: drag.startBox.h,
      }),
    )
  }

  function handlePointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    const points = touchPoints.current
    if (points.delete(event.pointerId) && pinch.current) {
      pinch.current = null
      setIsDragging(false)
      return
    }
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const didMove = drag.moved
    dragRef.current = null
    setIsDragging(false)
    if (!didMove) {
      const target = event.target as Element | null
      if (!target?.closest('[data-station-node="true"]')) {
        setSelectedPopupId(null)
      }
    }
  }

  function handleStationClick(station: NetworkStation) {
    if (!from) {
      onPickOrigin({ id: station.id, name: station.name, lines: station.lines })
      return
    }
    if (!to && station.id !== from.id) {
      onPickDestination({ id: station.id, name: station.name, lines: station.lines })
      return
    }
    setSelectedPopupId((prev) => (prev === station.id ? null : station.id))
  }

  function fitActiveRoute() {
    if (journey && journey.station_ids.length > 0) {
      animateToBox(computeFitBox(journey.station_ids, mapAspect))
    } else if (from && to) {
      animateToBox(computeFitBox([from.id, to.id], mapAspect))
    } else {
      animateToBox(getFullViewForViewport())
    }
  }

  function getPopupPosition(station: NetworkStation) {
    if (!mapSize) return undefined
    const scale = getMapScale(viewBox, mapSize)
    return {
      left: (mapSize.width - viewBox.w * scale) / 2 + (station.x - viewBox.x) * scale,
      top: (mapSize.height - viewBox.h * scale) / 2 + (station.y - viewBox.y) * scale,
    }
  }

  const baseLineWidth = Math.max(1.1, Math.min(2.8, 1.8 / Math.pow(zoomRatio, 0.58)))
  const activeLineWidth = Math.max(1.8, Math.min(4.8, 3.4 / Math.pow(zoomRatio, 0.58)))
  const markerScale = Math.min(1.08, 1 / Math.pow(zoomRatio, 0.65))
  const svgUnitsPerPixel = mapSize ? 1 / getMapScale(viewBox, mapSize) : 1
  const labelFontSize = STATION_LABEL_SIZE_PX * svgUnitsPerPixel
  const showInterchangeLabels = !isMobile && zoomRatio >= 1.45
  const showAllStationLabels = isMobile ? viewBox.w <= MIN_W : zoomRatio >= 1.9

  const placedPlaques = useMemo(() => {
    if (!journey || !mapSize || routeInfo.labelStations.length === 0) return []
    const activeCoords = Array.from(routeInfo.activeStationIds)
      .map((id) => STATION_BY_ID.get(id))
      .filter((s): s is NetworkStation => Boolean(s))
      .map((s) => ({ x: s.x, y: s.y }))
    const isDesktop = typeof window !== 'undefined' && window.innerWidth > 900
    const visibleWidth = mapSize.width * svgUnitsPerPixel
    const visibleHeight = mapSize.height * svgUnitsPerPixel
    const visibleBox = {
      x: viewBox.x - (visibleWidth - viewBox.w) / 2,
      y: viewBox.y - (visibleHeight - viewBox.h) / 2,
      w: visibleWidth,
      h: visibleHeight,
    }
    return resolveRoutePlaques(
      routeInfo.labelStations,
      activeCoords,
      visibleBox,
      svgUnitsPerPixel,
      labelFontSize,
      isDesktop ? 48 * svgUnitsPerPixel : 0,
    )
  }, [journey, routeInfo, viewBox, mapSize, svgUnitsPerPixel, labelFontSize])

  const placedZoomLabels = useMemo(() => {
    if (!showInterchangeLabels && !showAllStationLabels) return []
    const atlasRects = journey ? placedPlaques : ATLAS_LABELS.map((item) => {
      const s = STATION_BY_ID.get(item.id)
      if (!s) return null
      const fs = labelFontSize
      const textW = item.label.length * fs * 0.56
      const badgeMeta = item.badgeLine ? getLineMeta(item.badgeLine) : null
      const badgeW = badgeMeta
        ? Math.max(fs * 1.45, badgeMeta.code.length * fs * 0.7 + 4.5 * markerScale)
        : 0
      const totalW = textW + badgeW + (badgeMeta ? 3.5 * markerScale : 0) + 6 * markerScale
      const h = fs + 4.5 * markerScale
      const tx = s.x + item.dx * markerScale
      const ty = s.y + item.dy * markerScale
      const rx =
        item.anchor === 'start'
          ? tx - 3 * markerScale
          : item.anchor === 'end'
            ? tx - totalW + 3 * markerScale
            : tx - totalW / 2
      const ry = ty - fs * 0.88 - 1.75 * markerScale
      return { x: rx, y: ry, w: totalW, h }
    }).filter((r): r is { x: number; y: number; w: number; h: number } => Boolean(r))

    const excludedIds = journey
      ? new Set(placedPlaques.map((plaque) => plaque.station.id))
      : ATLAS_LABEL_IDS
    return resolveZoomLabels(
      METRO_NETWORK.stations.filter((station) => !excludedIds.has(station.id)),
      atlasRects,
      viewBox,
      markerScale,
      labelFontSize,
      showAllStationLabels,
    )
  }, [showInterchangeLabels, showAllStationLabels, journey, placedPlaques, viewBox, markerScale, labelFontSize])

  return (
    <div className="map-stage">
      <svg
        ref={svgRef}
        className={`map-svg ${isDragging ? 'map-svg--dragging' : ''}`}
        viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={
          journey
            ? `Delhi Metro schematic map highlighting route from ${journey.stops[0]?.name ?? ''} to ${journey.stops[journey.stops.length - 1]?.name ?? ''}`
            : 'Interactive Delhi Metro network map showing 262 stations across 11 lines'
        }
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          if (!dragRef.current?.moved) dragRef.current = null
        }}
      >
        {/* Subtle Yamuna river geographical ribbon */}
        {yamunaPath && (
          <g className="map-river" aria-hidden="true">
            <path
              d={yamunaPath}
              fill="none"
              stroke="var(--river-line)"
              strokeWidth={11}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              id={riverPathId}
              d={yamunaPath}
              fill="none"
              stroke="var(--river-fill)"
              strokeWidth={10}
              strokeLinecap="round"
            />
            <text dy="2.7" className="map-river-label">
              <textPath href={`#${riverPathId}`} startOffset="63%">YAMUNA</textPath>
            </text>
          </g>
        )}

        {!journey && (
          <g className="map-districts" aria-hidden="true">
            {NCR_DISTRICTS.map((district) => (
              <text
                key={district.label}
                x={district.x}
                y={district.y}
                fontSize={district.size * 0.8}
                className="map-district-label"
              >
                {district.label}
              </text>
            ))}
          </g>
        )}

        {/* Base network edges */}
        <g className="map-edges-base">
          {METRO_NETWORK.edges.map(([u, v, line]) => {
            const a = STATION_BY_ID.get(u)
            const b = STATION_BY_ID.get(v)
            if (!a || !b) return null
            const offset = PARALLEL_EDGE_OFFSETS.get(`${u}:${v}:${line}`) ?? 0
            const [x1, y1, x2, y2] = offsetSegment(a.x, a.y, b.x, b.y, offset)
            const lineColor = `var(--line-${getLineVarName(line)})`
            const isLegendHighlighted = activeLegendLine === line
            const showColor = !journey && (!activeLegendLine || isLegendHighlighted)

            return (
              <line
                key={`${u}-${v}-${line}`}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={showColor ? lineColor : 'var(--map-dim-edge)'}
                strokeWidth={isLegendHighlighted ? baseLineWidth * 1.3 : baseLineWidth}
                strokeLinecap="round"
              />
            )
          })}
        </g>

        {/* Base pedestrian footbridge links */}
        <g className="map-transfers-base">
          {METRO_NETWORK.transfers.map((tr) => {
            const a = STATION_BY_ID.get(tr.from)
            const b = STATION_BY_ID.get(tr.to)
            if (!a || !b) return null
            return (
              <line
                key={`tr-${tr.from}-${tr.to}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke="var(--map-dim-node-stroke)"
                strokeWidth={Math.max(1, baseLineWidth * 0.6)}
                strokeDasharray="3 3"
              />
            )
          })}
        </g>

        {/* Active journey edges (with solid crisp casing) */}
        {track.activeSegments.length > 0 && (
          <g key={track.pulseKey + String(retracting)} className="map-edges-active" pointerEvents="none">
            {track.activeSegments.map((seg, index) => {
              const a = STATION_BY_ID.get(seg.fromId)
              const b = STATION_BY_ID.get(seg.toId)
              if (!a || !b) return null
              const pairKey = getEdgePairKey(seg.fromId, seg.toId)
              const [u, v] = seg.fromId < seg.toId ? [seg.fromId, seg.toId] : [seg.toId, seg.fromId]
              const offset =
                seg.kind === 'train'
                  ? (PARALLEL_EDGE_OFFSETS.get(`${u}:${v}:${seg.line}`) ?? 0)
                  : 0
              const [x1, y1, x2, y2] = offsetSegment(a.x, a.y, b.x, b.y, offset)
              return (
                <line
                  key={`casing-${seg.key}-${pairKey}`}
                  pathLength={1}
                  style={strokeTiming(index, track.activeSegments.length, retracting)}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="var(--map-casing)"
                  strokeWidth={activeLineWidth + 2.8 * markerScale}
                  strokeLinecap="round"
                />
              )
            })}
            {track.activeSegments.map((seg, index) => {
              const a = STATION_BY_ID.get(seg.fromId)
              const b = STATION_BY_ID.get(seg.toId)
              if (!a || !b) return null
              const [u, v] = seg.fromId < seg.toId ? [seg.fromId, seg.toId] : [seg.toId, seg.fromId]
              const offset =
                seg.kind === 'train'
                  ? (PARALLEL_EDGE_OFFSETS.get(`${u}:${v}:${seg.line}`) ?? 0)
                  : 0
              const [x1, y1, x2, y2] = offsetSegment(a.x, a.y, b.x, b.y, offset)
              if (seg.kind === 'walk') {
                return (
                  <line
                    key={seg.key}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="var(--ink-primary)"
                    strokeWidth={activeLineWidth * 0.58}
                    strokeDasharray={`${4 * markerScale} ${3.5 * markerScale}`}
                    strokeLinecap="round"
                  />
                )
              }
              return (
                <line
                  key={seg.key}
                  pathLength={1}
                  style={strokeTiming(index, track.activeSegments.length, retracting)}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={`var(--line-${getLineVarName(seg.line)})`}
                  strokeWidth={activeLineWidth}
                  strokeLinecap="round"
                />
              )
            })}
          </g>
        )}

        {showEntryRipple && idle && !prefersReducedMotion && (
          <g className="map-entry-ripple" aria-hidden="true" pointerEvents="none">
            {METRO_NETWORK.edges.map(([fromId, toId, line]) => {
              if (line !== 'YELLOW' && line !== 'BLUE' && line !== 'MAGENTA') return null
              const start = STATION_BY_ID.get(fromId)
              const end = STATION_BY_ID.get(toId)
              if (!start || !end) return null
              const distance = Math.hypot((start.x + end.x) / 2 - VIEW_WIDTH / 2, (start.y + end.y) / 2 - VIEW_HEIGHT / 2)
              return (
                <line
                  key={`${fromId}-${toId}-${line}`}
                  x1={start.x}
                  y1={start.y}
                  x2={end.x}
                  y2={end.y}
                  stroke={`var(--line-${getLineVarName(line)})`}
                  strokeWidth={baseLineWidth * 2.6}
                  strokeLinecap="round"
                  style={{ animationDelay: `${Math.min(640, distance * 1.35)}ms` }}
                />
              )
            })}
          </g>
        )}

        {/* Base station nodes */}
        <g className="map-stations">
          {METRO_NETWORK.stations.map((station) => {
            const isOrigin = routeInfo.originId === station.id
            const isDest = routeInfo.destinationId === station.id
            const isTransferOnRoute = routeInfo.transferStationIds.has(station.id)
            const isOnRoute = routeInfo.activeStationIds.has(station.id)
            const isLegendMember = activeLegendLine
              ? station.lines.includes(activeLegendLine)
              : false
            const isHovered = effectiveHoverId === station.id
            const showColor = !journey && (!activeLegendLine || isLegendMember)
            const stationLine = routeInfo.stationRouteLines.get(station.id) ??
              (isLegendMember ? activeLegendLine : station.lines[0])
            const lineColor = stationLine ? `var(--line-${getLineVarName(stationLine)})` : 'var(--ink-secondary)'
            let radius = (station.interchange ? 3.2 : 1.55) * markerScale
            const fill = journey && !isOnRoute && !showColor ? 'var(--bg-canvas)' : 'var(--bg-surface)'
            let stroke = showColor ? lineColor : 'var(--map-dim-node-stroke)'
            let strokeW = (station.interchange ? 1.25 : 0.8) * markerScale

            if (isOnRoute) {
              radius = 2.1 * markerScale
              stroke = lineColor
              strokeW = 1 * markerScale
            }
            if (isOrigin || isDest || isTransferOnRoute) {
              radius = 3.8 * markerScale
              stroke = lineColor
              strokeW = 1.55 * markerScale
            }
            return (
              <g
                key={station.id}
                data-station-node="true"
                className="map-station"
                onMouseEnter={() => setHoveredStationId(station.id)}
                onMouseLeave={() => setHoveredStationId(null)}
                onClick={(event) => {
                  event.stopPropagation()
                  handleStationClick(station)
                }}
              >
                <circle
                  cx={station.x}
                  cy={station.y}
                  r={Math.max(7 * markerScale, 5.5)}
                  fill="transparent"
                />

                {isHovered && (
                  <circle
                    cx={station.x}
                    cy={station.y}
                    r={radius + 4.2 * markerScale}
                    fill="none"
                    stroke={showColor || isOnRoute ? lineColor : 'var(--ink-muted)'}
                    strokeWidth={1.3 * markerScale}
                  />
                )}

                <circle
                  cx={station.x}
                  cy={station.y}
                  r={radius}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={strokeW}
                />
              </g>
            )
          })}
        </g>

        {previewStations && !journey && !selectedLine && (
          <g className="map-example-preview" aria-hidden="true" pointerEvents="none">
            {previewStations.map((endpoint) => {
              const station = STATION_BY_ID.get(endpoint.id)
              if (!station) return null
              const color = endpoint.lines[0] ? `var(--line-${getLineVarName(endpoint.lines[0])})` : 'currentColor'
              return (
                <g key={endpoint.id}>
                  <circle cx={station.x} cy={station.y} r={10 * svgUnitsPerPixel} fill="var(--bg-canvas)" stroke={color} strokeWidth={2.5 * svgUnitsPerPixel} />
                  <circle cx={station.x} cy={station.y} r={4 * svgUnitsPerPixel} fill={color} />
                </g>
              )
            })}
          </g>
        )}

        {/* Train marker follows the active route geometry. */}
        {!prefersReducedMotion && routeInfo.pulsePath && (
          <g key={routeInfo.pulseKey} className="map-train-pulse" aria-hidden="true">
            <rect
              x={-ROUTE_PULSE_WIDTH * markerScale / 2}
              y={-ROUTE_PULSE_HEIGHT * markerScale / 2}
              width={ROUTE_PULSE_WIDTH * markerScale}
              height={ROUTE_PULSE_HEIGHT * markerScale}
              rx={ROUTE_PULSE_HEIGHT * markerScale / 2}
              fill="var(--pulse-fill)"
              stroke="var(--pulse-stroke)"
              strokeWidth={0.85 * markerScale}
            />
            <path
              d={ROUTE_PULSE_TRAIN_PATH}
              transform={`scale(${markerScale})`}
              fill="none"
              stroke="var(--pulse-stroke)"
              strokeWidth={0.8}
              strokeLinejoin="round"
            />
            <animateMotion
              dur={routeInfo.pulseDuration}
              repeatCount="indefinite"
              rotate="auto"
              path={routeInfo.pulsePath}
            />
          </g>
        )}

        {/* Diagrammatic progressive labels: Terminals + pills at full view, all 262 names when zoomed in */}
        {(!journey || placedZoomLabels.length > 0) && (
          <g className="map-atlas-labels" aria-hidden="true">
            {/* Collision-free zoom-revealed interchange & regular station labels */}
            {placedZoomLabels.map((lbl) => {
              const dim = Boolean(activeLegendLine && !lbl.station.lines.includes(activeLegendLine))
              return (
                <g key={`zoom-lbl-${lbl.station.id}`}>
                  <rect
                    x={lbl.rx}
                    y={lbl.ry}
                    width={lbl.w}
                    height={lbl.h}
                    rx={1 * markerScale}
                    fill="var(--bg-canvas)"
                  />
                  <text
                    x={lbl.tx}
                    y={lbl.ty}
                    textAnchor={lbl.anchor}
                    fontSize={lbl.fs}
                    className={`map-atlas-text ${lbl.station.interchange ? '' : 'map-atlas-text--station'} ${dim ? 'map-atlas-text--dim' : ''}`}
                  >
                    {lbl.station.name}
                  </text>
                </g>
              )
            })}

            {/* Always-visible hub & terminus labels with crisp İzmir-style line pills */}
            {!journey && ATLAS_LABELS.map((item) => {
              const s = STATION_BY_ID.get(item.id)
              if (!s) return null
              const dim = Boolean(activeLegendLine && !s.lines.includes(activeLegendLine))
              const fs = labelFontSize
              const textW = item.label.length * fs * 0.56
              const badgeMeta = item.badgeLine ? getLineMeta(item.badgeLine) : null
              const badgeW = badgeMeta
                ? Math.max(fs * 1.45, badgeMeta.code.length * fs * 0.7 + 4.5 * markerScale)
                : 0
              const badgeGap = badgeMeta ? 3.5 * markerScale : 0
              const totalW = textW + badgeW + badgeGap + 6 * markerScale
              const h = fs + 4.5 * markerScale
              const tx = s.x + item.dx * markerScale
              const ty = s.y + item.dy * markerScale
              const rx =
                item.anchor === 'start'
                  ? tx - 3 * markerScale
                  : item.anchor === 'end'
                    ? tx - totalW + 3 * markerScale
                    : tx - totalW / 2
              const ry = ty - fs * 0.88 - 1.75 * markerScale
              const badgeX = rx + 2.5 * markerScale
              const labelX = badgeMeta ? badgeX + badgeW + badgeGap : tx
              const textAnchor = badgeMeta ? 'start' : item.anchor
              const badgeVar = item.badgeLine ? getLineVarName(item.badgeLine) : null

              return (
                <g key={item.id}>
                  <rect
                    x={rx}
                    y={ry}
                    width={totalW}
                    height={h}
                    rx={1.5 * markerScale}
                    fill="var(--bg-canvas)"
                  />
                  {badgeMeta && badgeVar && (
                    <>
                      <rect
                        x={badgeX}
                        y={ry + 1.25 * markerScale}
                        width={badgeW}
                        height={h - 2.5 * markerScale}
                        rx={1.5 * markerScale}
                        fill={dim ? 'var(--map-dim-edge)' : `var(--line-${badgeVar})`}
                      />
                      <text
                        x={badgeX + badgeW / 2}
                        y={ty - fs * 0.04}
                        textAnchor="middle"
                        fontSize={fs * 0.74}
                        fill={dim ? 'var(--ink-muted)' : `var(--line-${badgeVar}-ink)`}
                        className="map-terminus-badge-text"
                      >
                        {badgeMeta.code}
                      </text>
                    </>
                  )}
                  <text
                    x={labelX}
                    y={ty}
                    textAnchor={textAnchor}
                    fontSize={fs}
                    className={`map-atlas-text ${dim ? 'map-atlas-text--dim' : ''}`}
                  >
                    {item.label}
                  </text>
                </g>
              )
            })}
          </g>
        )}

        {/* Active route origin / destination / interchange plaques */}
        {placedPlaques.length > 0 && (
          <g className="map-route-labels" aria-hidden="true">
            {placedPlaques.map((plaque) => {
              const dark = plaque.role === 'destination'
              return (
                <g key={`lbl-${plaque.station.id}`} className="map-route-plaque">
                  <line
                    x1={plaque.station.x}
                    y1={plaque.station.y}
                    x2={plaque.leaderX}
                    y2={plaque.leaderY}
                    stroke="var(--map-plaque-border)"
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  />
                  <rect
                    x={plaque.x}
                    y={plaque.y}
                    width={plaque.w}
                    height={plaque.h}
                    rx={3 * svgUnitsPerPixel}
                    fill={dark ? 'var(--map-destination)' : 'var(--bg-surface)'}
                    stroke="var(--map-plaque-border)"
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  />
                  <text
                    x={plaque.x + plaque.w / 2}
                    y={plaque.y + plaque.h / 2 + plaque.fontSize * 0.34}
                    textAnchor="middle"
                    fontSize={plaque.fontSize}
                    fontWeight={600}
                    fill={dark ? '#fff' : 'var(--ink-primary)'}
                  >
                    {plaque.station.name}
                  </text>
                </g>
              )
            })}
          </g>
        )}
      </svg>

      {/* Hover station tooltip */}
      {hoveredStation && hoveredStation.id !== selectedPopupId && !hoveredHasPlaque && (
        <div
          className="map-tooltip"
          style={getPopupPosition(hoveredStation)}
          aria-hidden="true"
        >
          <div className="map-tooltip-name">{hoveredStation.name}</div>
          <div className="map-tooltip-meta">
            <LineStrip lines={sortLineKeys(hoveredStation.lines)} mode="code" />
            {hoveredStation.interchange && (
              <span className="map-tooltip-tag">Interchange</span>
            )}
          </div>
        </div>
      )}

      {/* Click-to-assign station popover */}
      {popupStation && (
        <div
          className="map-popup"
          style={getPopupPosition(popupStation)}
          role="dialog"
          aria-label={`Assign ${popupStation.name}`}
        >
          <div className="map-popup-head">
            <div>
              <div className="map-popup-name">{popupStation.name}</div>
              <LineStrip lines={sortLineKeys(popupStation.lines)} mode="code" />
            </div>
            <button
              type="button"
              className="map-popup-close"
              aria-label="Close station options"
              onClick={() => setSelectedPopupId(null)}
            >
              <CloseIcon size={12} />
            </button>
          </div>
          <div className="map-popup-actions">
            <button
              type="button"
              className="map-popup-btn"
              onClick={() => {
                onPickOrigin({
                  id: popupStation.id,
                  name: popupStation.name,
                  lines: popupStation.lines,
                })
                setSelectedPopupId(null)
              }}
            >
              Set as From
            </button>
            <button
              type="button"
              className="map-popup-btn map-popup-btn--dark"
              onClick={() => {
                onPickDestination({
                  id: popupStation.id,
                  name: popupStation.name,
                  lines: popupStation.lines,
                })
                setSelectedPopupId(null)
              }}
            >
              Set as To
            </button>
          </div>
        </div>
      )}

      {/* Floating Legend drawer */}
      <div className="map-legend-wrap">
        {legendOpen && (
          <div className="map-legend-panel" aria-label="Metro lines legend">
            <div className="map-legend-header">
              <span>Network Lines</span>
              <div className="map-legend-actions">
                {lockedLegendLine && (
                  <button
                    type="button"
                    className="map-legend-clear"
                    onClick={() => {
                      setLockedLegendLine(null)
                      setHoveredLegendLine(null)
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <ul className="map-legend-list">
              {LINE_ORDER.map((lineKey) => {
                const meta = getLineMeta(lineKey)
                const active = activeLegendLine === lineKey
                return (
                  <li key={lineKey}>
                    <button
                      type="button"
                      className={`map-legend-item ${active ? 'map-legend-item--active' : ''}`}
                      onMouseEnter={() => setHoveredLegendLine(lineKey)}
                      onMouseLeave={() => {
                        setHoveredLegendLine((prev) => (prev === lineKey ? null : prev))
                      }}
                      onClick={() =>
                        setLockedLegendLine((prev) => (prev === lineKey ? null : lineKey))
                      }
                    >
                      <span
                        className="map-legend-swatch"
                        style={{ backgroundColor: `var(--line-${getLineVarName(lineKey)})` }}
                      />
                      <span className="map-legend-label">{meta.label}</span>
                      <span className="map-legend-code">{meta.code}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <div className="map-legend-footer">
              <span className="map-legend-dash" aria-hidden="true" />
              <span>Pedestrian skywalk transfer</span>
            </div>
          </div>
        )}
      </div>

      <div className="map-actions">
        <button
          type="button"
          className="map-mode-btn"
          onClick={onSwitchToSatellite}
        >
          Satellite view
        </button>
        <div className="map-controls" aria-label="Map controls">
          <button
            type="button"
            className={`map-ctrl-btn map-ctrl-btn--lines ${legendOpen ? 'map-ctrl-btn--active' : ''}`}
            aria-label="Lines"
            aria-expanded={legendOpen}
            onClick={() => setLegendOpen((prev) => !prev)}
          >
            <span className="map-ctrl-lines">Lines</span>
          </button>
          <div className="map-ctrl-divider" />
          <button
            type="button"
            className="map-ctrl-btn"
            title="Zoom in"
            aria-label="Zoom in"
            onClick={() => zoomBy(0.76)}
          >
            <PlusIcon size={14} />
          </button>
          <button
            type="button"
            className="map-ctrl-btn"
            title="Zoom out"
            aria-label="Zoom out"
            onClick={() => zoomBy(1.3)}
          >
            <MinusIcon size={14} />
          </button>
          <button
            type="button"
            className="map-ctrl-btn"
            title={journey ? 'Fit route' : 'Fit selected stations'}
            aria-label="Fit route"
            onClick={fitActiveRoute}
          >
            <TargetIcon size={14} />
          </button>
          <button
            type="button"
            className="map-ctrl-btn"
            title="Reset full network view"
            aria-label="Reset map view"
            onClick={() => {
              setLockedLegendLine(null)
              setHoveredLegendLine(null)
              animateToBox(getFullViewForViewport())
            }}
          >
            <ResetIcon size={14} />
          </button>
        </div>
      </div>

      <div className="map-attribution">
        <span>Station data: GTFS</span>
      </div>
    </div>
  )
}
