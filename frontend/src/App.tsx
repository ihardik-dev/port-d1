import { useEffect, useRef, useState } from 'react'
import {
  AlertIcon,
  ArrowRightIcon,
  CheckIcon,
  CopyIcon,
  ResetIcon,
  SwapIcon,
} from './components/Icons'
import ItineraryTimeline from './components/ItineraryTimeline'
import { LineStrip } from './components/LineBadge'
import MetroMap from './components/MetroMap'
import RouteComparisonCards from './components/RouteComparisonCards'
import StationPicker from './components/StationPicker'
import { sameJourney } from './lib/lines'
import { METRO_NETWORK, STATION_BY_ID } from './lib/network'
import type { JourneyComparison, RouteOptionKey, Station } from './types'

const QUICK_ROUTES: ReadonlyArray<{
  label: string
  note: string
  from: Station
  to: Station
}> = [
  {
    label: 'Green Park → Tughlakabad Station',
    note: 'Interchange comparison',
    from: { id: '58', name: 'Green Park', lines: ['YELLOW'] },
    to: { id: '137', name: 'Tughlakabad Station', lines: ['VIOLET'] },
  },
  {
    label: 'Punjabi Bagh West → Punjabi Bagh',
    note: 'Verified Green Line direct link',
    from: { id: '176', name: 'Punjabi Bagh West', lines: ['GREEN', 'PINK'] },
    to: { id: '33', name: 'Punjabi Bagh', lines: ['GREEN'] },
  },
  {
    label: 'Dhaula Kuan → Noida Sector 51',
    note: 'Cross-city with skywalk transfers',
    from: { id: '156', name: 'Dhaula Kuan', lines: ['ORANGE/AIRPORT'] },
    to: { id: '500', name: 'Noida Sector 51', lines: ['AQUA'] },
  },
]

const EXAMPLE_ROUTE = QUICK_ROUTES[0]

function stationFromId(id: string, fallbackName: string): Station {
  const known = STATION_BY_ID.get(id)
  if (known) {
    return { id: known.id, name: known.name, lines: known.lines }
  }
  return { id, name: fallbackName, lines: [] }
}

function setRouteUrl(originId: string, destinationId: string) {
  const params = new URLSearchParams({ from: originId, to: destinationId })
  window.history.replaceState(null, '', `${window.location.pathname}?${params}`)
}

function clearRouteUrl() {
  window.history.replaceState(null, '', window.location.pathname)
}

async function fetchJourneys(
  originId: string,
  destinationId: string,
  signal: AbortSignal,
): Promise<JourneyComparison> {
  const params = new URLSearchParams({
    origin_id: originId,
    destination_id: destinationId,
  })
  const response = await fetch(`/journeys?${params}`, { signal })
  if (!response.ok) {
    throw new Error(`Journey search failed (${response.status})`)
  }
  return response.json()
}

export default function App() {
  const [from, setFrom] = useState<Station | null>(() => {
    const originId = new URLSearchParams(window.location.search).get('from')
    if (!originId) return null
    const known = STATION_BY_ID.get(originId)
    return known ? { id: known.id, name: known.name, lines: known.lines } : null
  })
  const [to, setTo] = useState<Station | null>(() => {
    const destId = new URLSearchParams(window.location.search).get('to')
    if (!destId) return null
    const known = STATION_BY_ID.get(destId)
    return known ? { id: known.id, name: known.name, lines: known.lines } : null
  })
  const [journeys, setJourneys] = useState<JourneyComparison | null>(null)
  const [selectedOption, setSelectedOption] = useState<RouteOptionKey>('fastest')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle')
  const [mobileTab, setMobileTab] = useState<'itinerary' | 'map'>('itinerary')
  const [highlightedStationId, setHighlightedStationId] = useState<string | null>(null)
  const [focusStationTrigger, setFocusStationTrigger] = useState<{
    id: string
    nonce: number
  } | null>(null)

  const fromInputRef = useRef<HTMLInputElement>(null)
  const activeRequest = useRef<AbortController | null>(null)
  const copyTimer = useRef<number | null>(null)

  // Focus From input on "/" shortcut when not editing a field
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return
      }
      event.preventDefault()
      fromInputRef.current?.focus()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Load shared route from URL params on initial mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const originId = params.get('from')
    const destinationId = params.get('to')
    if (!originId || !destinationId) {
      return () => {
        activeRequest.current?.abort()
        if (copyTimer.current !== null) window.clearTimeout(copyTimer.current)
      }
    }

    const controller = new AbortController()
    activeRequest.current = controller

    async function loadSharedRoute() {
      setLoading(true)
      setError('')

      try {
        const results = await fetchJourneys(originId!, destinationId!, controller.signal)
        if (controller.signal.aborted) return

        const stops = (results.fastest ?? results.fewest_transfers)?.stops
        if (stops && stops.length > 0) {
          const origin = stops[0]
          const destination = stops[stops.length - 1]
          setFrom(stationFromId(origin.id, origin.name))
          setTo(stationFromId(destination.id, destination.name))
        }
        setSelectedOption(results.fastest ? 'fastest' : 'fewest_transfers')
        setJourneys(results)
      } catch {
        if (!controller.signal.aborted) {
          setError('Could not load this route. Make sure the FastAPI backend is running on port 8000.')
        }
      } finally {
        if (activeRequest.current === controller) {
          activeRequest.current = null
          setLoading(false)
        }
      }
    }

    void loadSharedRoute()
    return () => {
      controller.abort()
      activeRequest.current?.abort()
      activeRequest.current = null
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current)
    }
  }, [])

  function clearCopyStatus() {
    if (copyTimer.current !== null) {
      window.clearTimeout(copyTimer.current)
      copyTimer.current = null
    }
    setCopyStatus('idle')
  }

  function clearJourneys() {
    activeRequest.current?.abort()
    activeRequest.current = null
    setJourneys(null)
    setSelectedOption('fastest')
    setLoading(false)
    setError('')
    setHighlightedStationId(null)
    clearCopyStatus()
    clearRouteUrl()
  }

  function resetAll() {
    setFrom(null)
    setTo(null)
    clearJourneys()
    setMobileTab('itinerary')
  }

  async function copyLink() {
    clearCopyStatus()
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopyStatus('copied')
    } catch {
      setCopyStatus('error')
    }
    copyTimer.current = window.setTimeout(() => {
      setCopyStatus('idle')
      copyTimer.current = null
    }, 2000)
  }

  function swapStations() {
    const nextFrom = to
    const nextTo = from
    setFrom(nextFrom)
    setTo(nextTo)
    clearJourneys()
    if (nextFrom && nextTo) {
      void loadRoute(nextFrom, nextTo)
    }
  }

  async function loadRoute(origin: Station, destination: Station) {
    activeRequest.current?.abort()
    const controller = new AbortController()
    activeRequest.current = controller
    setLoading(true)
    setJourneys(null)
    setError('')
    setHighlightedStationId(null)
    clearCopyStatus()
    setMobileTab('itinerary')

    try {
      const results = await fetchJourneys(origin.id, destination.id, controller.signal)
      if (!controller.signal.aborted) {
        setSelectedOption(results.fastest ? 'fastest' : 'fewest_transfers')
        setJourneys(results)
        setRouteUrl(origin.id, destination.id)
      }
    } catch {
      if (!controller.signal.aborted) {
        setError('Could not reach the routing API. Verify the backend is running on port 8000 and retry.')
      }
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null
        setLoading(false)
      }
    }
  }

  function findRoute() {
    if (!from || !to) return
    void loadRoute(from, to)
  }

  function runQuickRoute(origin: Station, destination: Station) {
    setFrom(origin)
    setTo(destination)
    void loadRoute(origin, destination)
  }

  function handleMapPickOrigin(station: Station) {
    setFrom(station)
    clearJourneys()
    if (to && to.id !== station.id) {
      void loadRoute(station, to)
    }
  }

  function handleMapPickDestination(station: Station) {
    setTo(station)
    clearJourneys()
    if (from && from.id !== station.id) {
      void loadRoute(from, station)
    }
  }

  function handleFocusStationFromItinerary(stationId: string) {
    setFocusStationTrigger((prev) => ({
      id: stationId,
      nonce: (prev?.nonce ?? 0) + 1,
    }))
    if (window.innerWidth <= 900) {
      setMobileTab('map')
    }
  }

  const hasResults = Boolean(journeys && (journeys.fastest || journeys.fewest_transfers))
  const isSame = Boolean(journeys && sameJourney(journeys.fastest, journeys.fewest_transfers))
  const activeJourney = journeys
    ? isSame
      ? (journeys.fastest ?? journeys.fewest_transfers)
      : selectedOption === 'fastest'
        ? (journeys.fastest ?? journeys.fewest_transfers)
        : (journeys.fewest_transfers ?? journeys.fastest)
    : null

  return (
    <div className="app-shell">
      {/* Top transit utility header */}
      <header className="topbar">
        <div className="topbar-brand">
          <div className="topbar-titles">
            <span className="topbar-name">Delhi Metro</span>
            <span className="topbar-sub">Route Planner</span>
          </div>
          <span className="topbar-rule" aria-hidden="true" />
          <span className="topbar-spec">
            {METRO_NETWORK.stations.length} STN · 11 LINES
          </span>
        </div>

        <div className="topbar-right">
          <span className="topbar-hint">
            Press <kbd>/</kbd> to search
          </span>
          {(from || to || journeys) && (
            <button type="button" className="topbar-reset" onClick={resetAll}>
              <ResetIcon size={13} />
              <span>Clear</span>
            </button>
          )}
        </div>
      </header>

      {/* Mobile view switcher */}
      <nav className="mobile-tabs" aria-label="View mode">
        <button
          type="button"
          className={`mobile-tab ${mobileTab === 'itinerary' ? 'mobile-tab--active' : ''}`}
          onClick={() => setMobileTab('itinerary')}
        >
          Itinerary
          {hasResults && <span className="mobile-tab-dot" aria-hidden="true" />}
        </button>
        <button
          type="button"
          className={`mobile-tab ${mobileTab === 'map' ? 'mobile-tab--active' : ''}`}
          onClick={() => setMobileTab('map')}
        >
          Network Map
        </button>
      </nav>

      {/* Main split workspace */}
      <main className="workspace">
        {/* Left planning & itinerary sheet */}
        <section
          className={`sheet ${mobileTab === 'map' ? 'sheet--hidden-mobile' : ''}`}
          aria-label="Route planner"
        >
          {/* Search stack */}
          <div className="planner-box">
            <div className="picker-stack">
              <div className="picker-connector" aria-hidden="true" />
              <StationPicker
                label="From"
                roleKind="origin"
                placeholder="Origin station"
                selected={from}
                inputRef={fromInputRef}
                onSelect={(station) => {
                  setFrom(station)
                  clearJourneys()
                }}
                onSubmitReady={findRoute}
              />
              <button
                type="button"
                className="swap-btn"
                title="Swap origin and destination"
                aria-label="Swap origin and destination"
                disabled={!from && !to}
                onClick={swapStations}
              >
                <SwapIcon size={14} />
              </button>
              <StationPicker
                label="To"
                roleKind="destination"
                placeholder="Destination station"
                selected={to}
                onSelect={(station) => {
                  setTo(station)
                  clearJourneys()
                }}
                onSubmitReady={findRoute}
              />
            </div>

            <div className="planner-actions">
              <button
                type="button"
                className="btn btn--primary"
                disabled={!from || !to || loading}
                onClick={findRoute}
              >
                {loading ? (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    <span>Calculating…</span>
                  </>
                ) : (
                  <>
                    <span>Find route</span>
                    <ArrowRightIcon size={14} />
                  </>
                )}
              </button>

              <button
                type="button"
                className="btn btn--secondary"
                disabled={loading}
                onClick={() => runQuickRoute(EXAMPLE_ROUTE.from, EXAMPLE_ROUTE.to)}
              >
                Try example
              </button>
            </div>
          </div>

          {/* Scrollable results / empty / error body */}
          <div className="sheet-scroll" aria-live="polite">
            {error && (
              <div className="notice notice--error" role="alert">
                <AlertIcon size={15} className="notice-icon" />
                <div className="notice-body">
                  <div className="notice-title">Route request failed</div>
                  <p className="notice-text">{error}</p>
                  {from && to && (
                    <button
                      type="button"
                      className="notice-retry"
                      onClick={() => void loadRoute(from, to)}
                    >
                      Retry search
                    </button>
                  )}
                </div>
              </div>
            )}

            {loading && !journeys && (
              <div className="skeleton-wrap" aria-label="Loading routes">
                <div className="skeleton-grid">
                  <div className="skeleton-card" />
                  <div className="skeleton-card" />
                </div>
                <div className="skeleton-line skeleton-line--wide" />
                <div className="skeleton-line" />
                <div className="skeleton-line skeleton-line--short" />
                <div className="skeleton-line" />
              </div>
            )}

            {!loading && journeys && !hasResults && (
              <div className="notice">
                <AlertIcon size={15} className="notice-icon" />
                <div className="notice-body">
                  <div className="notice-title">No route found</div>
                  <p className="notice-text">
                    No valid connection exists between these stations in the current dataset.
                  </p>
                </div>
              </div>
            )}

            {!loading && journeys && hasResults && activeJourney && (
              <div className="results">
                <div className="results-toolbar">
                  <span className="results-eyebrow">Route comparison</span>
                  <button
                    type="button"
                    className={`copy-btn ${copyStatus === 'copied' ? 'copy-btn--ok' : ''}`}
                    onClick={copyLink}
                  >
                    {copyStatus === 'copied' ? (
                      <>
                        <CheckIcon size={13} />
                        <span>Link copied</span>
                      </>
                    ) : copyStatus === 'error' ? (
                      <span>Copy failed</span>
                    ) : (
                      <>
                        <CopyIcon size={13} />
                        <span>Share link</span>
                      </>
                    )}
                  </button>
                </div>

                <RouteComparisonCards
                  fastest={journeys.fastest}
                  fewest={journeys.fewest_transfers}
                  isSame={isSame}
                  selectedOption={selectedOption}
                  onSelect={setSelectedOption}
                />

                <div className="itinerary-section">
                  <div className="itinerary-header">
                    <h2 className="itinerary-title">Itinerary</h2>
                    <span className="itinerary-sub">Click a stop to locate on map</span>
                  </div>
                  <ItineraryTimeline
                    journey={activeJourney}
                    onHoverStation={setHighlightedStationId}
                    onFocusStation={handleFocusStationFromItinerary}
                  />
                </div>
              </div>
            )}

            {!loading && !error && !journeys && (
              <div className="empty-state">
                <h1 className="empty-heading">Compare fastest &amp; fewest-transfer routes</h1>
                <p className="empty-copy">
                  Search any two stations across the Delhi Metro network, or click stations
                  directly on the map.
                </p>

                <div className="quick-section">
                  <div className="quick-heading">Sample journeys</div>
                  <ul className="quick-list">
                    {QUICK_ROUTES.map((item) => (
                      <li key={`${item.from.id}-${item.to.id}`}>
                        <button
                          type="button"
                          className="quick-item"
                          onClick={() => runQuickRoute(item.from, item.to)}
                        >
                          <div className="quick-item-top">
                            <span className="quick-item-label">{item.label}</span>
                            <ArrowRightIcon size={13} className="quick-item-arrow" />
                          </div>
                          <div className="quick-item-bottom">
                            <span className="quick-item-note">{item.note}</span>
                            <LineStrip
                              lines={[...item.from.lines, ...item.to.lines]}
                              mode="dot"
                            />
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="sheet-footnote">
                  Estimated fixed durations from bundled GTFS data. Excludes initial train wait
                  and walking to or from the station.
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right full-bleed interactive transit map */}
        <section
          className={`map-pane ${mobileTab === 'itinerary' ? 'map-pane--hidden-mobile' : ''}`}
          aria-label="Delhi Metro network map"
        >
          <MetroMap
            journey={activeJourney}
            from={from}
            to={to}
            highlightedStationId={highlightedStationId}
            focusStationTrigger={focusStationTrigger}
            onPickOrigin={handleMapPickOrigin}
            onPickDestination={handleMapPickDestination}
          />
        </section>
      </main>
    </div>
  )
}
