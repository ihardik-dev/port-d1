import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from 'react'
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
import {
  CloseIcon,
  LayersIcon,
  MinusIcon,
  PlusIcon,
  ResetIcon,
  TargetIcon,
} from './Icons'
import { LineStrip } from './LineBadge'

type ViewBox = { x: number; y: number; w: number; h: number }

const MIN_W = 140

const ATLAS_LABELS: ReadonlyArray<{
  id: string
  label: string
  dx: number
  dy: number
  anchor: 'start' | 'end' | 'middle'
}> = [
  { id: '36', label: 'Samaypur Badli', dx: 8, dy: -7, anchor: 'start' },
  { id: '21', label: 'Rithala', dx: -8, dy: -7, anchor: 'end' },
  { id: '8', label: 'Kashmere Gate', dx: -9, dy: -8, anchor: 'end' },
  { id: '49', label: 'New Delhi', dx: -9, dy: -5, anchor: 'end' },
  { id: '50', label: 'Rajiv Chowk', dx: 11, dy: -2, anchor: 'start' },
  { id: '59', label: 'Hauz Khas', dx: -9, dy: 4, anchor: 'end' },
  { id: '71', label: 'HUDA City Centre', dx: -8, dy: 13, anchor: 'end' },
  { id: '121', label: 'Dwarka Sec-21', dx: -8, dy: 13, anchor: 'end' },
  { id: '81', label: 'Botanical Garden', dx: -10, dy: -8, anchor: 'end' },
  { id: '72', label: 'Vaishali', dx: 8, dy: -4, anchor: 'start' },
  { id: '238', label: 'Noida Elec. City', dx: 0, dy: -10, anchor: 'middle' },
  { id: '218', label: 'Shiv Vihar', dx: 8, dy: 3, anchor: 'start' },
  { id: '220', label: 'Raja Nahar Singh', dx: -9, dy: 4, anchor: 'end' },
  { id: '202', label: 'Brig. Hoshiyar Singh', dx: 0, dy: -10, anchor: 'middle' },
  { id: '520', label: 'Depot Station', dx: 0, dy: -10, anchor: 'middle' },
  { id: '225', label: 'Shaheed Sthal', dx: 8, dy: 3, anchor: 'start' },
  { id: '241', label: 'Dhansa Bus Stand', dx: 0, dy: -10, anchor: 'middle' },
]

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
  baseFontSize: number,
  safeLeftSvg: number,
  safeBottomSvg: number,
): PlacedPlaque[] {
  const placed: PlacedPlaque[] = []
  const padX = 10 * markerScale
  const edgeMargin = 8 * markerScale
  const gap = 13 * markerScale
  const farGap = 28 * markerScale
  const minBoundX = viewBox.x + edgeMargin + safeLeftSvg
  const minBoundY = safeLeftSvg > 0 ? viewBox.y + edgeMargin : viewBox.y - viewBox.h * 0.55
  const maxBoundY = viewBox.y + viewBox.h - edgeMargin - safeBottomSvg

  for (const item of items) {
    const { station, role } = item
    const fontSize = (role === 'transfer' ? 0.88 : 0.96) * baseFontSize
    const w = Math.max(44 * markerScale, station.name.length * fontSize * 0.56 + padX * 1.6)
    const h = fontSize + 7 * markerScale

    const candidates: Array<[number, number, number]> = [
      [station.x - w / 2, station.y - h - gap, role === 'origin' ? 0 : 12],
      [station.x - w / 2, station.y + gap, role === 'destination' ? 0 : 12],
      [station.x + gap, station.y - h / 2, 16],
      [station.x - w - gap, station.y - h / 2, 16],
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

/** Shifts default full-network view slightly right on desktop so the entire network clears the floating planner card. */
function getFullViewForViewport(): ViewBox {
  if (typeof window !== 'undefined' && window.innerWidth > 900) {
    const w = VIEW_WIDTH * 1.34
    const h = w * (VIEW_HEIGHT / VIEW_WIDTH)
    return { x: -335, y: -115, w, h }
  }
  return { x: 0, y: 120, w: VIEW_WIDTH, h: VIEW_HEIGHT }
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
  padFactor = 0.28,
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

  // Compute the visible viewBox height/width taking preserveAspectRatio="meet" into account
  const availFractionX = isDesktop ? 0.64 : 0.9
  const availFractionY = isDesktop ? 0.82 : 0.34
  const neededVisibleW = (spanX * (1 + padFactor * 2)) / availFractionX
  const neededVisibleH = (spanY * (1 + padFactor * 2)) / availFractionY

  let w = neededVisibleW
  let h = w * aspect
  // Convert needed visible height into corresponding SVG viewBox width
  const wForHeight =
    actualAspect >= aspect
      ? neededVisibleH / actualAspect
      : neededVisibleH / aspect
  if (wForHeight > w) {
    w = wForHeight
    h = w * aspect
  }
  w = Math.max(260, Math.min(VIEW_WIDTH * 1.48, w))
  h = w * aspect

  // Actual rendered SVG coordinate span across the full container (xMidYMid meet)
  const visibleW = actualAspect < aspect ? h / actualAspect : w
  const visibleH = actualAspect >= aspect ? w * actualAspect : h

  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  // Shift camera LEFT on desktop so route sits centered in the open right area (card covers ~left 29%)
  const camOffsetX = isDesktop ? -visibleW * 0.14 : 0
  // Shift camera DOWN on mobile (positive y) so route sits cleanly in the upper visible area above the half bottom sheet
  const camOffsetY = isDesktop ? 0 : visibleH * 0.24
  return clampView({ x: cx - w / 2 + camOffsetX, y: cy - h / 2 + camOffsetY, w, h })
}

type MetroMapProps = {
  journey: Journey | null
  from: Station | null
  to: Station | null
  highlightedStationId: string | null
  focusStationTrigger: { id: string; nonce: number } | null
  onPickOrigin: (station: Station) => void
  onPickDestination: (station: Station) => void
}

export default function MetroMap({
  journey,
  from,
  to,
  highlightedStationId,
  focusStationTrigger,
  onPickOrigin,
  onPickDestination,
}: MetroMapProps) {
  const svgRef = useRef<SVGSVGElement>(null)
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

  const [isDragging, setIsDragging] = useState(false)
  const [hoveredStationId, setHoveredStationId] = useState<string | null>(null)
  const [selectedPopupId, setSelectedPopupId] = useState<string | null>(null)
  const [legendOpen, setLegendOpen] = useState(false)
  const [activeLegendLine, setActiveLegendLine] = useState<string | null>(null)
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

  // Auto-fit map when active journey changes
  useEffect(() => {
    const rect = svgRef.current?.getBoundingClientRect()
    const aspect = rect && rect.width > 0 ? rect.height / rect.width : undefined
    if (journey && journey.station_ids.length > 0) {
      animateToBox(computeFitBox(journey.station_ids, 0.22, aspect))
    } else if (!journey) {
      animateToBox(getFullViewForViewport())
    }
  }, [journey, animateToBox])

  // Re-fit gracefully on viewport resize (e.g. desktop <-> mobile)
  useEffect(() => {
    let timer: number | null = null
    function handleResize() {
      if (timer !== null) window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        const rect = svgRef.current?.getBoundingClientRect()
        const aspect = rect && rect.width > 0 ? rect.height / rect.width : undefined
        if (journey && journey.station_ids.length > 0) {
          animateToBox(computeFitBox(journey.station_ids, 0.22, aspect))
        } else {
          animateToBox(getFullViewForViewport())
        }
      }, 150)
    }
    window.addEventListener('resize', handleResize)
    return () => {
      window.removeEventListener('resize', handleResize)
      if (timer !== null) window.clearTimeout(timer)
    }
  }, [journey, animateToBox])

  // Pan to station when clicked in itinerary
  useEffect(() => {
    if (!focusStationTrigger) return
    const station = STATION_BY_ID.get(focusStationTrigger.id)
    if (!station) return
    const current = viewBoxRef.current
    const isDesktop = window.innerWidth > 900
    const nextW = Math.min(current.w, 420)
    const nextH = nextW * (VIEW_HEIGHT / VIEW_WIDTH)
    const xShift = isDesktop ? nextW * 0.14 : 0
    animateToBox({
      x: station.x - nextW / 2 - xShift,
      y: station.y - nextH / 2,
      w: nextW,
      h: nextH,
    })
  }, [focusStationTrigger, animateToBox])

  const yamunaPath = useMemo(() => getYamunaPath(METRO_NETWORK.yamuna), [])

  const routeInfo = useMemo(() => {
    const activeStationIds = new Set<string>()
    const transferStationIds = new Set<string>()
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
    let totalLen = 0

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
            totalLen += Math.hypot(sb.x - sa.x, sb.y - sa.y)
          }
        }
        return
      }

      if (legIndex > 0) {
        const board = leg.stops[0]
        if (board) transferStationIds.add(board.id)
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
          totalLen += Math.hypot(x2 - x1, y2 - y1)
        }
      }
    })

    const pulsePath =
      pulsePoints.length >= 2
        ? pulsePoints
            .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`)
            .join(' ')
        : ''
    const pulseSeconds = Math.max(3.2, Math.min(9.5, totalLen / 72))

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
      activeSegments,
      originId,
      destinationId,
      labelStations,
      pulsePath,
      pulseDuration: `${pulseSeconds.toFixed(2)}s`,
      pulseKey: `${journey.station_ids.join('-')}-${journey.total_seconds}`,
    }
  }, [journey, from, to])

  const zoomRatio = VIEW_WIDTH / viewBox.w
  const hasDimming = Boolean(journey) || Boolean(activeLegendLine)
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
    const fx = rect && clientX !== undefined ? (clientX - rect.left) / rect.width : 0.5
    const fy = rect && clientY !== undefined ? (clientY - rect.top) / rect.height : 0.5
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
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startBox: viewBoxRef.current,
      moved: false,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function handlePointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const dxPx = event.clientX - drag.startX
    const dyPx = event.clientY - drag.startY
    if (!drag.moved && Math.hypot(dxPx, dyPx) < 4) return
    drag.moved = true
    setIsDragging(true)
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0 || rect.height === 0) return
    const dx = (dxPx / rect.width) * drag.startBox.w
    const dy = (dyPx / rect.height) * drag.startBox.h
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
    const rect = svgRef.current?.getBoundingClientRect()
    const aspect = rect && rect.width > 0 ? rect.height / rect.width : undefined
    if (journey && journey.station_ids.length > 0) {
      animateToBox(computeFitBox(journey.station_ids, 0.22, aspect))
    } else if (from && to) {
      animateToBox(computeFitBox([from.id, to.id], 0.26, aspect))
    } else {
      animateToBox(getFullViewForViewport())
    }
  }

  function toPercent(station: NetworkStation) {
    return {
      left: `${((station.x - viewBox.x) / viewBox.w) * 100}%`,
      top: `${((station.y - viewBox.y) / viewBox.h) * 100}%`,
    }
  }

  const labelFontSize = Math.max(6.4, Math.min(10.5, 10.2 / Math.pow(zoomRatio, 0.72)))
  const baseLineWidth = Math.max(2, Math.min(4.2, 3.1 / Math.pow(zoomRatio, 0.4)))
  const activeLineWidth = Math.max(3.2, Math.min(6.4, 5.2 / Math.pow(zoomRatio, 0.35)))
  const markerScale = Math.min(1.08, 1 / Math.pow(zoomRatio, 0.65))

  const placedPlaques = useMemo(() => {
    if (!journey || routeInfo.labelStations.length === 0) return []
    const activeCoords = Array.from(routeInfo.activeStationIds)
      .map((id) => STATION_BY_ID.get(id))
      .filter((s): s is NetworkStation => Boolean(s))
      .map((s) => ({ x: s.x, y: s.y }))
    const isDesktop = typeof window !== 'undefined' && window.innerWidth > 900
    const safeLeftSvg = isDesktop ? viewBox.w * 0.28 : 0
    const safeBottomSvg = isDesktop ? viewBox.h * 0.05 : -viewBox.h * 0.15
    return resolveRoutePlaques(
      routeInfo.labelStations,
      activeCoords,
      viewBox,
      markerScale,
      labelFontSize,
      safeLeftSvg,
      safeBottomSvg,
    )
  }, [journey, routeInfo, viewBox, markerScale, labelFontSize])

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
      >
        {/* Subtle Yamuna river geographical ribbon */}
        {yamunaPath && (
          <g className="map-river" aria-hidden="true">
            <path
              d={yamunaPath}
              fill="none"
              stroke="var(--river-fill)"
              strokeWidth={18}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={yamunaPath}
              fill="none"
              stroke="var(--river-line)"
              strokeWidth={1}
              strokeDasharray="4 6"
            />
            <text
              x={688}
              y={506}
              transform="rotate(63 688 506)"
              className="map-river-label"
            >
              YAMUNA
            </text>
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
            const dimmed = hasDimming && !isLegendHighlighted

            return (
              <line
                key={`${u}-${v}-${line}`}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={dimmed ? 'var(--map-dim-edge)' : lineColor}
                strokeWidth={isLegendHighlighted ? baseLineWidth * 1.45 : baseLineWidth}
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
                stroke={hasDimming ? 'var(--map-dim-edge)' : 'var(--ink-primary)'}
                strokeWidth={Math.max(1.4, baseLineWidth * 0.6)}
                strokeDasharray="3 3"
              />
            )
          })}
        </g>

        {/* Active journey edges (with solid crisp casing) */}
        {routeInfo.activeSegments.length > 0 && (
          <g className="map-edges-active">
            {routeInfo.activeSegments.map((seg) => {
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
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="var(--map-casing)"
                  strokeWidth={activeLineWidth + 3.8 * markerScale}
                  strokeLinecap="round"
                />
              )
            })}
            {routeInfo.activeSegments.map((seg) => {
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
            const dimmed = hasDimming && !isOnRoute && !isOrigin && !isDest && !isLegendMember

            const primaryColor = `var(--line-${getLineVarName(station.lines[0] ?? 'GRAY')})`
            let radius = station.interchange ? 4 * markerScale : 2.35 * markerScale
            let fill = station.interchange ? 'var(--bg-surface)' : primaryColor
            let stroke = station.interchange ? 'var(--ink-primary)' : 'var(--bg-canvas)'
            let strokeW = station.interchange ? 1.55 * markerScale : 0.8 * markerScale

            if (dimmed) {
              fill = station.interchange ? 'var(--bg-canvas)' : 'var(--map-dim-edge)'
              stroke = 'var(--map-dim-node-stroke)'
            }

            if (isOnRoute && !isOrigin && !isDest && !isTransferOnRoute) {
              radius = 3.6 * markerScale
              fill = 'var(--bg-surface)'
              stroke = 'var(--ink-primary)'
              strokeW = 1.45 * markerScale
            }
            if (isTransferOnRoute && !isOrigin && !isDest) {
              radius = 5.4 * markerScale
              fill = 'var(--bg-surface)'
              stroke = 'var(--ink-primary)'
              strokeW = 2.2 * markerScale
            }
            if (isOrigin || isDest) {
              radius = 6.2 * markerScale
              fill = isOrigin ? 'var(--bg-surface)' : 'var(--ink-primary)'
              stroke = 'var(--ink-primary)'
              strokeW = 2.5 * markerScale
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
                    stroke="var(--accent-signal)"
                    strokeWidth={2 * markerScale}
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

        {/* Live 60fps animated metro car pulse along active route */}
        {!prefersReducedMotion && routeInfo.pulsePath && (
          <g key={routeInfo.pulseKey} className="map-train-pulse" aria-hidden="true">
            <rect
              x={-7.5 * markerScale}
              y={-3.4 * markerScale}
              width={15 * markerScale}
              height={6.8 * markerScale}
              rx={1.1 * markerScale}
              fill="var(--pulse-fill)"
              stroke="var(--pulse-stroke)"
              strokeWidth={1.3 * markerScale}
            >
              <animateMotion
                dur={routeInfo.pulseDuration}
                repeatCount="indefinite"
                rotate="auto"
                path={routeInfo.pulsePath}
              />
            </rect>
            <rect
              x={3.6 * markerScale}
              y={-1.8 * markerScale}
              width={2.5 * markerScale}
              height={3.6 * markerScale}
              fill="var(--accent-signal)"
            >
              <animateMotion
                dur={routeInfo.pulseDuration}
                repeatCount="indefinite"
                rotate="auto"
                path={routeInfo.pulsePath}
              />
            </rect>
          </g>
        )}

        {/* Sharp atlas landmark labels (no fuzzy halo strokes!) */}
        {!journey && (
          <g className="map-atlas-labels" aria-hidden="true">
            {ATLAS_LABELS.map((item) => {
              const s = STATION_BY_ID.get(item.id)
              if (!s) return null
              const dim = Boolean(activeLegendLine && !s.lines.includes(activeLegendLine))
              const fs = labelFontSize * 0.9
              const w = item.label.length * fs * 0.56 + 6 * markerScale
              const h = fs + 4 * markerScale
              const tx = s.x + item.dx * markerScale
              const ty = s.y + item.dy * markerScale
              const rx =
                item.anchor === 'start'
                  ? tx - 3 * markerScale
                  : item.anchor === 'end'
                    ? tx - w + 3 * markerScale
                    : tx - w / 2
              const ry = ty - fs * 0.88 - 1.5 * markerScale

              return (
                <g key={item.id}>
                  <rect
                    x={rx}
                    y={ry}
                    width={w}
                    height={h}
                    rx={1 * markerScale}
                    fill="var(--bg-canvas)"
                  />
                  <text
                    x={tx}
                    y={ty}
                    textAnchor={item.anchor}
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
                    stroke="var(--ink-primary)"
                    strokeWidth={1.1 * markerScale}
                  />
                  <rect
                    x={plaque.x}
                    y={plaque.y}
                    width={plaque.w}
                    height={plaque.h}
                    rx={1 * markerScale}
                    fill={dark ? 'var(--ink-primary)' : 'var(--bg-surface)'}
                    stroke="var(--ink-primary)"
                    strokeWidth={1.2 * markerScale}
                  />
                  <text
                    x={plaque.x + plaque.w / 2}
                    y={plaque.y + plaque.h / 2 + plaque.fontSize * 0.34}
                    textAnchor="middle"
                    fontSize={plaque.fontSize}
                    fontWeight={plaque.role === 'transfer' ? 600 : 700}
                    fill={dark ? 'var(--ink-inverse)' : 'var(--ink-primary)'}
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
          style={toPercent(hoveredStation)}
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
          style={toPercent(popupStation)}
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
              {activeLegendLine && (
                <button
                  type="button"
                  className="map-legend-clear"
                  onClick={() => setActiveLegendLine(null)}
                >
                  Show all
                </button>
              )}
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
                      onMouseEnter={() => setActiveLegendLine(lineKey)}
                      onMouseLeave={() => {
                        setActiveLegendLine((prev) => (prev === lineKey ? null : prev))
                      }}
                      onClick={() =>
                        setActiveLegendLine((prev) => (prev === lineKey ? null : lineKey))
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

      {/* Sharp corner map controls */}
      <div className="map-controls" aria-label="Map controls">
        <button
          type="button"
          className={`map-ctrl-btn ${legendOpen ? 'map-ctrl-btn--active' : ''}`}
          title="Toggle lines legend"
          aria-expanded={legendOpen}
          onClick={() => setLegendOpen((prev) => !prev)}
        >
          <LayersIcon size={14} />
          <span className="map-ctrl-text">Lines</span>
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
            setActiveLegendLine(null)
            animateToBox(getFullViewForViewport())
          }}
        >
          <ResetIcon size={14} />
        </button>
      </div>

      {/* Solid opaque attribution strip */}
      <div className="map-attribution">
        <span>Schematic from bundled GTFS</span>
        <span aria-hidden="true">·</span>
        <span>Click any station to set From / To</span>
      </div>
    </div>
  )
}
