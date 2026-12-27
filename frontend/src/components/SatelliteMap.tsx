import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import { getLineMeta, getLineStroke, LINE_ORDER, sortLineKeys } from '../lib/lines'
import type { ThemeMode } from '../lib/lines'
import { METRO_NETWORK, STATION_BY_ID } from '../lib/network'
import { getRoutePulseDurationMs, ROUTE_PULSE_HEIGHT, ROUTE_PULSE_TRAIN_PATH, ROUTE_PULSE_WIDTH } from '../lib/routePulse'
import type { Journey, NetworkStation, Station } from '../types'
import {
  CloseIcon,
  MinusIcon,
  PlusIcon,
  ResetIcon,
  TargetIcon,
} from './Icons'
import { LineStrip } from './LineBadge'

// Cardinal boundary terminals shown cleanly at full-NCR zoom (no overlap)
const ANCHOR_IDS = new Set(['36', '121', '71', '220', '520', '225', '202'])
// Additional terminals shown at mid zoom alongside interchanges
const TERMINAL_IDS = new Set([
  '36', '21', '71', '121', '72', '238', '218', '220', '202', '520', '225', '241',
])

const ESRI_SATELLITE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
const ESRI_ROADS_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}'
const ESRI_PLACES_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'

function computeDmrcBounds() {
  let minLat = Infinity
  let maxLat = -Infinity
  let minLon = Infinity
  let maxLon = -Infinity
  for (const s of METRO_NETWORK.stations) {
    if (s.lat < minLat) minLat = s.lat
    if (s.lat > maxLat) maxLat = s.lat
    if (s.lon < minLon) minLon = s.lon
    if (s.lon > maxLon) maxLon = s.lon
  }
  const latPad = (maxLat - minLat) * 0.08
  const lonPad = (maxLon - minLon) * 0.08
  const isDesktop = typeof window !== 'undefined' && window.innerWidth > 900
  // Slight extra west pad on desktop so western lines can always be pulled clear of floating card
  const westPad = isDesktop ? lonPad * 3.2 : lonPad
  const overviewPadding = isDesktop ? 1 : 0.25
  return {
    strict: L.latLngBounds(
      [minLat - latPad * overviewPadding, minLon - lonPad * overviewPadding],
      [maxLat + latPad * overviewPadding, maxLon + lonPad * overviewPadding],
    ),
    panBounds: L.latLngBounds(
      [minLat - latPad, minLon - westPad],
      [maxLat + latPad, maxLon + lonPad],
    ),
  }
}

function getFitPadding(): { paddingTopLeft: L.PointExpression; paddingBottomRight: L.PointExpression } {
  const isDesktop = typeof window !== 'undefined' && window.innerWidth > 900
  if (isDesktop) {
    return {
      paddingTopLeft: [428, 48],
      paddingBottomRight: [48, 72],
    }
  }
  return {
    paddingTopLeft: [20, 48],
    paddingBottomRight: [48, 48],
  }
}

function getOverviewPadding(): L.FitBoundsOptions {
  return window.innerWidth > 900 ? getFitPadding() : { padding: [20, 24] }
}

function fitRoute(map: L.Map, stationIds: string[]): boolean {
  const routeBounds = L.latLngBounds([])
  for (const id of stationIds) {
    const station = STATION_BY_ID.get(id)
    if (station) routeBounds.extend([station.lat, station.lon])
  }
  if (!routeBounds.isValid()) return false

  const { paddingTopLeft, paddingBottomRight } = getFitPadding()
  const bottomPadding = L.point(paddingBottomRight).y + 24
  // Station names extend to the right of their markers.
  map.fitBounds(routeBounds, {
    paddingTopLeft,
    paddingBottomRight: [160, bottomPadding],
    maxZoom: 14,
    animate: false,
  })
  return true
}

type SatelliteMapProps = {
  theme: ThemeMode
  journey: Journey | null
  from: Station | null
  to: Station | null
  highlightedStationId: string | null
  focusStationTrigger: { id: string; nonce: number } | null
  onPickOrigin: (station: Station) => void
  onPickDestination: (station: Station) => void
  onSwitchToSchematic: () => void
}

export default function SatelliteMap({
  theme,
  journey,
  from,
  to,
  highlightedStationId,
  focusStationTrigger,
  onPickOrigin,
  onPickDestination,
  onSwitchToSchematic,
}: SatelliteMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const networkLayerRef = useRef<L.LayerGroup | null>(null)
  const routeLayerRef = useRef<L.LayerGroup | null>(null)
  const markerMapRef = useRef<Map<string, L.CircleMarker>>(new Map())
  const pulseFrameRef = useRef<number | null>(null)
  const pulseMarkerRef = useRef<L.Marker | null>(null)
  const onStationClickRef = useRef<(s: NetworkStation) => void>(() => {})

  const [zoomLevel, setZoomLevel] = useState(11)
  const [tilesLoading, setTilesLoading] = useState(true)
  const [legendOpen, setLegendOpen] = useState(false)
  const [lockedLegendLine, setLockedLegendLine] = useState<string | null>(null)
  const [hoveredLegendLine, setHoveredLegendLine] = useState<string | null>(null)
  const [showAllLines, setShowAllLines] = useState(false)
  const activeLegendLine = hoveredLegendLine ?? lockedLegendLine
  const [popupStation, setPopupStation] = useState<NetworkStation | null>(null)

  const bounds = useMemo(() => computeDmrcBounds(), [])

  // Keep click callback fresh without recreating Leaflet markers
  useEffect(() => {
    onStationClickRef.current = (station: NetworkStation) => {
      if (!from) {
        onPickOrigin({ id: station.id, name: station.name, lines: station.lines })
        return
      }
      if (!to && station.id !== from.id) {
        onPickDestination({ id: station.id, name: station.name, lines: station.lines })
        return
      }
      setPopupStation((prev) => (prev?.id === station.id ? null : station))
    }
  }, [from, to, onPickOrigin, onPickDestination])

  // Initialize Leaflet map locked strictly to Delhi NCR bounds
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const map = L.map(containerRef.current, {
      zoomControl: false,
      attributionControl: false,
      minZoom: window.innerWidth > 900 ? 10 : 8,
      maxZoom: 18,
      zoomSnap: 0.25,
      maxBounds: bounds.panBounds,
      maxBoundsViscosity: 1.0,
      worldCopyJump: false,
    })

    const tiles = L.tileLayer(ESRI_SATELLITE_URL, {
      maxZoom: 18,
      maxNativeZoom: 18,
    })
    tiles.on('loading', () => setTilesLoading(true))
    tiles.on('load', () => setTilesLoading(false))
    tiles.on('tileerror', () => setTilesLoading(false))
    tiles.addTo(map)

    // Hybrid reference overlays (roads, highways, neighborhoods, sectors, landmarks)
    // Placed in a dedicated pane below metro tracks & station names so DMRC stays the hero
    const refPane = map.createPane('esriReference')
    refPane.style.zIndex = '250'
    refPane.style.pointerEvents = 'none'

    L.tileLayer(ESRI_ROADS_URL, {
      maxZoom: 18,
      maxNativeZoom: 18,
      pane: 'esriReference',
      opacity: 0.72,
    }).addTo(map)

    L.tileLayer(ESRI_PLACES_URL, {
      maxZoom: 18,
      maxNativeZoom: 18,
      pane: 'esriReference',
      opacity: 0.92,
    }).addTo(map)

    // Subtle crisp boundary outline marking the DMRC footprint
    L.rectangle(bounds.strict, {
      color: '#ffffff',
      weight: 1,
      opacity: 0.45,
      dashArray: '4 6',
      fill: false,
      interactive: false,
    }).addTo(map)

    const networkLayer = L.layerGroup().addTo(map)
    const routeLayer = L.layerGroup().addTo(map)

    map.fitBounds(bounds.strict, { ...getOverviewPadding(), animate: false })
    if (window.innerWidth > 900) map.zoomIn(0.25, { animate: false })
    setZoomLevel(map.getZoom())

    map.on('zoomend', () => setZoomLevel(map.getZoom()))
    map.on('click', () => setPopupStation(null))

    mapRef.current = map
    networkLayerRef.current = networkLayer
    routeLayerRef.current = routeLayer
    const markers = markerMapRef.current

    return () => {
      if (pulseFrameRef.current !== null) {
        window.cancelAnimationFrame(pulseFrameRef.current)
        pulseFrameRef.current = null
      }
      map.remove()
      mapRef.current = null
      networkLayerRef.current = null
      routeLayerRef.current = null
      markers.clear()
      pulseMarkerRef.current = null
    }
  }, [bounds])

  // Render base network (262 stations + 276 edges + skywalks + ALL 262 station labels)
  useEffect(() => {
    const group = networkLayerRef.current
    if (!group) return
    group.clearLayers()
    markerMapRef.current.clear()

    const activeStationSet = new Set(journey?.station_ids ?? [])
    const originId = journey?.station_ids[0] ?? from?.id ?? null
    const destId = journey?.station_ids[journey.station_ids.length - 1] ?? to?.id ?? null
    const transferSet = new Set<string>()
    journey?.legs.forEach((leg, idx) => {
      if (leg.kind === 'walk') {
        leg.stops.forEach((s) => transferSet.add(s.id))
      } else if (idx > 0 && leg.stops[0]) {
        transferSet.add(leg.stops[0].id)
      }
    })
    const hasDimming = Boolean(activeLegendLine) || (Boolean(journey) && !showAllLines)

    // Draw all base lines with crisp dark casing for contrast over aerial imagery
    for (const [u, v, line] of METRO_NETWORK.edges) {
      const a = STATION_BY_ID.get(u)
      const b = STATION_BY_ID.get(v)
      if (!a || !b) continue
      const isLegendMatch = activeLegendLine === line
      const dimmed = hasDimming && !isLegendMatch
      const lineColor = getLineStroke(line, 'dark')

      if (!dimmed) {
        L.polyline(
          [
            [a.lat, a.lon],
            [b.lat, b.lon],
          ],
          {
            color: '#111214',
            weight: isLegendMatch ? 7 : 5,
            opacity: 0.78,
            interactive: false,
          },
        ).addTo(group)
      }

      L.polyline(
        [
          [a.lat, a.lon],
          [b.lat, b.lon],
        ],
        {
          color: lineColor,
          weight: isLegendMatch ? 4.5 : 3,
          opacity: dimmed ? 0.25 : 0.96,
          interactive: false,
        },
      ).addTo(group)
    }

    // Pedestrian skywalk transfers
    for (const tr of METRO_NETWORK.transfers) {
      const a = STATION_BY_ID.get(tr.from)
      const b = STATION_BY_ID.get(tr.to)
      if (!a || !b) continue
      L.polyline(
        [
          [a.lat, a.lon],
          [b.lat, b.lon],
        ],
        {
          color: '#ffffff',
          weight: 2.5,
          dashArray: '4 4',
          opacity: hasDimming ? 0.35 : 0.95,
          interactive: false,
        },
      ).addTo(group)
    }

    // ALL 262 stations with crisp permanent name labels (zoom-filtered via CSS class!)
    for (const station of METRO_NETWORK.stations) {
      const isOnRoute = activeStationSet.has(station.id)
      const isOrigin = originId === station.id
      const isDest = destId === station.id
      const isTransfer = transferSet.has(station.id)
      const isLegendMember = activeLegendLine ? station.lines.includes(activeLegendLine) : false
      const dimmed = hasDimming && !isOnRoute && !isOrigin && !isDest && !isLegendMember

      const primaryColor = getLineStroke(station.lines[0] ?? 'GRAY', 'dark')
      const marker = L.circleMarker([station.lat, station.lon], {
        radius: isOrigin || isDest ? 7 : isTransfer ? 6 : station.interchange ? 4.8 : 3.2,
        color: '#111214',
        weight: isOrigin || isDest ? 2.5 : 1.5,
        fillColor: isDest ? '#141412' : isOrigin || station.interchange ? '#ffffff' : primaryColor,
        fillOpacity: dimmed ? 0.35 : 1,
        opacity: dimmed ? 0.4 : 1,
      })

      const tierClass =
        isOrigin || isDest
          ? 'sat-label--endpoint'
          : isTransfer
            ? 'sat-label--route-transfer'
            : isOnRoute
              ? 'sat-label--route'
              : ANCHOR_IDS.has(station.id)
                ? 'sat-label--anchor'
                : station.interchange
                  ? 'sat-label--interchange'
                  : TERMINAL_IDS.has(station.id)
                    ? 'sat-label--terminal'
                    : 'sat-label--regular'

      marker.bindTooltip(station.name, {
        permanent: true,
        direction: 'right',
        offset: [7, 0],
        className: `sat-label ${tierClass} ${isDest ? 'sat-label--dest' : ''}`,
      })

      marker.on('click', (event) => {
        L.DomEvent.stopPropagation(event)
        onStationClickRef.current(station)
      })

      marker.addTo(group)
      markerMapRef.current.set(station.id, marker)
    }
  }, [journey, from, to, activeLegendLine, showAllLines, theme])

  // Highlight active route + live gliding metro car pulse
  useEffect(() => {
    const group = routeLayerRef.current
    const map = mapRef.current
    if (!group || !map) return
    group.clearLayers()
    if (pulseFrameRef.current !== null) {
      window.cancelAnimationFrame(pulseFrameRef.current)
      pulseFrameRef.current = null
    }
    if (pulseMarkerRef.current) {
      pulseMarkerRef.current.remove()
      pulseMarkerRef.current = null
    }

    if (!journey || journey.legs.length === 0) return

    const pulseLatLngs: Array<[number, number]> = []

    for (const leg of journey.legs) {
      const coords = leg.stops
        .map((s) => STATION_BY_ID.get(s.id))
        .filter((s): s is NetworkStation => Boolean(s))
        .map((s) => [s.lat, s.lon] as [number, number])

      if (coords.length < 2) continue

      if (pulseLatLngs.length === 0) pulseLatLngs.push(...coords)
      else pulseLatLngs.push(...coords.slice(1))

      if (leg.kind === 'walk') {
        L.polyline(coords, { color: '#111214', weight: 7, opacity: 0.9, interactive: false }).addTo(
          group,
        )
        L.polyline(coords, {
          color: '#ffffff',
          weight: 3.5,
          dashArray: '5 5',
          opacity: 1,
          interactive: false,
        }).addTo(group)
      } else {
        const color = getLineStroke(leg.line, 'dark')
        L.polyline(coords, {
          color: '#ffffff',
          weight: 9,
          opacity: 0.92,
          interactive: false,
        }).addTo(group)
        L.polyline(coords, {
          color,
          weight: 5.5,
          opacity: 1,
          interactive: false,
        }).addTo(group)
      }
    }

    fitRoute(map, journey.station_ids)

    // Smooth animated metro car pulse along real lat/lon path (respects reduced motion)
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (!reduced && pulseLatLngs.length >= 2) {
      const cumDist: number[] = [0]
      const angles: number[] = []
      let total = 0
      for (let i = 0; i < pulseLatLngs.length - 1; i += 1) {
        const d = Math.hypot(
          pulseLatLngs[i + 1][0] - pulseLatLngs[i][0],
          pulseLatLngs[i + 1][1] - pulseLatLngs[i][1],
        )
        total += d
        cumDist.push(total)
        const start = map.project(pulseLatLngs[i])
        const end = map.project(pulseLatLngs[i + 1])
        angles.push(Math.atan2(end.y - start.y, end.x - start.x))
      }
      if (total > 0) {
        const halfWidth = ROUTE_PULSE_WIDTH / 2
        const halfHeight = ROUTE_PULSE_HEIGHT / 2
        const capsule = document.createElement('span')
        capsule.className = 'sat-pulse-capsule'
        capsule.innerHTML = `<svg width="22" height="11" viewBox="-11 -5.5 22 11" aria-hidden="true">
          <rect x="${-halfWidth}" y="${-halfHeight}" width="${ROUTE_PULSE_WIDTH}" height="${ROUTE_PULSE_HEIGHT}" rx="${halfHeight}" fill="var(--pulse-fill)" stroke="var(--pulse-stroke)" stroke-width="0.85" />
          <path d="${ROUTE_PULSE_TRAIN_PATH}" fill="none" stroke="var(--pulse-stroke)" stroke-width="0.8" stroke-linejoin="round" />
        </svg>`
        const carIcon = L.divIcon({
          className: 'sat-pulse-icon',
          html: capsule,
          iconSize: [22, 11],
          iconAnchor: [11, 5.5],
        })
        const marker = L.marker(pulseLatLngs[0], { icon: carIcon, interactive: false }).addTo(group)
        pulseMarkerRef.current = marker

        const durationMs = getRoutePulseDurationMs(journey)
        let startTime: number | null = null

        const step = (now: number) => {
          if (startTime === null) startTime = now
          const progress = ((now - startTime) % durationMs) / durationMs
          const targetDist = progress * total
          let idx = 0
          while (idx < cumDist.length - 2 && cumDist[idx + 1] < targetDist) idx += 1
          const segLen = cumDist[idx + 1] - cumDist[idx] || 1
          const t = (targetDist - cumDist[idx]) / segLen
          const lat =
            pulseLatLngs[idx][0] + (pulseLatLngs[idx + 1][0] - pulseLatLngs[idx][0]) * t
          const lon =
            pulseLatLngs[idx][1] + (pulseLatLngs[idx + 1][1] - pulseLatLngs[idx][1]) * t
          marker.setLatLng([lat, lon])
          capsule.style.transform = `rotate(${angles[idx]}rad)`
          pulseFrameRef.current = window.requestAnimationFrame(step)
        }
        pulseFrameRef.current = window.requestAnimationFrame(step)
      }
    }
  }, [journey])

  // Highlight hovered itinerary station
  useEffect(() => {
    const marker = highlightedStationId ? markerMapRef.current.get(highlightedStationId) : null
    if (!marker) return
    const prevColor = marker.options.color
    const prevWeight = marker.options.weight
    marker.setStyle({ color: '#ef5350', weight: 4 })
    marker.bringToFront()
    return () => {
      marker.setStyle({ color: prevColor, weight: prevWeight })
    }
  }, [highlightedStationId])

  // Pan to station clicked in itinerary
  useEffect(() => {
    if (!focusStationTrigger || !mapRef.current) return
    const s = STATION_BY_ID.get(focusStationTrigger.id)
    if (!s) return
    mapRef.current.setView([s.lat, s.lon], Math.max(mapRef.current.getZoom(), 14), { animate: true })
  }, [focusStationTrigger])

  function fitActiveOrBounds() {
    const map = mapRef.current
    if (!map) return
    if (journey && fitRoute(map, journey.station_ids)) return
    map.fitBounds(bounds.strict, getOverviewPadding())
  }

  const zoomClass =
    zoomLevel >= 13 ? 'sat-zoom-all' : zoomLevel >= 12 ? 'sat-zoom-mid' : 'sat-zoom-low'

  return (
    <div className={`sat-stage ${zoomClass}`}>
      <div ref={containerRef} className="sat-canvas" />

      {tilesLoading && (
        <div className="sat-loading" aria-live="polite">
          Loading satellite imagery…
        </div>
      )}

      {/* Click-to-assign station popover */}
      {popupStation && (
        <div className="sat-popup" role="dialog" aria-label={`Assign ${popupStation.name}`}>
          <div className="map-popup-head">
            <div>
              <div className="map-popup-name">{popupStation.name}</div>
              <LineStrip lines={sortLineKeys(popupStation.lines)} mode="code" />
            </div>
            <button
              type="button"
              className="map-popup-close"
              aria-label="Close station options"
              onClick={() => setPopupStation(null)}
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
                setPopupStation(null)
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
                setPopupStation(null)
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
                {journey && (
                  <button
                    type="button"
                    className="map-legend-clear"
                    onClick={() => {
                      setLockedLegendLine(null)
                      setHoveredLegendLine(null)
                      setShowAllLines((prev) => !prev)
                    }}
                  >
                    {showAllLines ? 'Route only' : 'Show all'}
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
                        style={{ backgroundColor: getLineStroke(lineKey, 'dark') }}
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
          onClick={onSwitchToSchematic}
        >
          Metro map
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
            onClick={() => mapRef.current?.zoomIn()}
          >
            <PlusIcon size={14} />
          </button>
          <button
            type="button"
            className="map-ctrl-btn"
            title="Zoom out"
            aria-label="Zoom out"
            onClick={() => mapRef.current?.zoomOut()}
          >
            <MinusIcon size={14} />
          </button>
          <button
            type="button"
            className="map-ctrl-btn"
            title="Fit route"
            aria-label="Fit route"
            onClick={fitActiveOrBounds}
          >
            <TargetIcon size={14} />
          </button>
          <button
            type="button"
            className="map-ctrl-btn"
            title="Reset Delhi NCR view"
            aria-label="Reset map view"
            onClick={() => {
              setLockedLegendLine(null)
              setHoveredLegendLine(null)
              setShowAllLines(false)
              mapRef.current?.fitBounds(bounds.strict, getOverviewPadding())
            }}
          >
            <ResetIcon size={14} />
          </button>
        </div>
      </div>

      {/* Attribution strip */}
      <div className="map-attribution">
        <span>Imagery: Esri and Maxar</span>
      </div>
    </div>
  )
}
