import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import Opening from './components/Opening'
import {
  AlertIcon,
  ArrowRightIcon,
  CheckIcon,
  CloseIcon,
  MoonIcon,
  PinIcon,
  SunIcon,
  SwapIcon,
} from './components/Icons'
import ItineraryTimeline from './components/ItineraryTimeline'
import { LineStrip } from './components/LineBadge'
import MetroMap from './components/MetroMap'
import NearestMetroPanel from './components/NearestMetroPanel'
import RouteComparisonCards from './components/RouteComparisonCards'
import StationPicker from './components/StationPicker'

const SatelliteMap = lazy(() => import('./components/SatelliteMap'))
import { getLineMeta, getLineVarName, LINE_ORDER, sameJourney } from './lib/lines'
import type { ThemeMode } from './lib/lines'
import { METRO_NETWORK, STATION_BY_ID } from './lib/network'
import type { JourneyComparison, RouteOptionKey, Station } from './types'


const QUICK_ROUTES: ReadonlyArray<{
  note: string
  from: Station
  to: Station
}> = [
  {
    note: 'Interchange comparison',
    from: { id: '58', name: 'Green Park', lines: ['YELLOW'] },
    to: { id: '137', name: 'Tughlakabad Station', lines: ['VIOLET'] },
  },
  {
    note: 'Verified Green Line direct link',
    from: { id: '176', name: 'Punjabi Bagh West', lines: ['GREEN', 'PINK'] },
    to: { id: '33', name: 'Punjabi Bagh', lines: ['GREEN'] },
  },
  {
    note: 'Cross-city with skywalk transfers',
    from: { id: '156', name: 'Dhaula Kuan', lines: ['ORANGE/AIRPORT'] },
    to: { id: '500', name: 'Noida Sector 51', lines: ['AQUA'] },
  },
]

const EXAMPLE_ROUTE = QUICK_ROUTES[0]

function getInitialTheme(): ThemeMode {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.getAttribute('data-theme')
    if (attr === 'dark' || attr === 'light') return attr
  }
  return 'light'
}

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

const RETRYABLE_JOURNEY_STATUSES = new Set([500, 502, 503, 504, 520, 521, 522, 523, 524])
const JOURNEY_ERROR_MESSAGE = 'The route service couldn’t complete this search. Please try again.'
const JOURNEY_STARTUP_MESSAGE = 'The route service is getting ready. Wait a few seconds, then try again.'

class JourneyStartupError extends Error {}

async function fetchJourneys(
  originId: string,
  destinationId: string,
  signal: AbortSignal,
): Promise<JourneyComparison> {
  const params = new URLSearchParams({
    origin_id: originId,
    destination_id: destinationId,
  })
  const url = `/journeys?${params}`
  let response: Response | undefined
  try {
    response = await fetch(url, { signal })
  } catch (error) {
    if (signal.aborted || !(error instanceof TypeError)) throw error
  }
  // Retry a transient failure once while the search stays in its loading state.
  if (!response || RETRYABLE_JOURNEY_STATUSES.has(response.status)) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, 350))
    signal.throwIfAborted()
    response = await fetch(url, { signal })
  }
  if (!response.ok) {
    if (response.status !== 500 && RETRYABLE_JOURNEY_STATUSES.has(response.status)) {
      throw new JourneyStartupError(JOURNEY_STARTUP_MESSAGE)
    }
    throw new Error(`Journey search failed (${response.status})`)
  }
  return response.json()
}

export default function App() {
  const [opening, setOpening] = useState(() => {
    const params = new URLSearchParams(location.search)
    return !params.has('from') && !params.has('to')
  })
  const planner = useRef<HTMLElement>(null)
  const schematicOpened = useRef(false)
  const [hoveredExample, setHoveredExample] = useState<number | null>(null)
  const [focusedExample, setFocusedExample] = useState<number | null>(null)
  const [skippingOpening, setSkippingOpening] = useState(false)
  const focusPlanner = useCallback(() => {
    requestAnimationFrame(() => planner.current?.focus({ preventScroll: true }))
  }, [])
  const enter = useCallback(() => {
    setOpening(false)
    focusPlanner()
  }, [focusPlanner])
  function skipOpening() {
    if (skippingOpening) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      enter()
      return
    }
    setSkippingOpening(true)
    focusPlanner()
  }
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme)
  const logoUrl = `${import.meta.env.BASE_URL}${theme === 'dark' ? 'planner-logo-dark.svg' : 'planner-logo.svg'}`
  const [mapMode, setMapMode] = useState<'schematic' | 'satellite'>('schematic')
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
  const [pickerReset, setPickerReset] = useState(0)
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 900px)').matches)
  const [showMobileMap, setShowMobileMap] = useState(false)
  const [mobileLine, setMobileLine] = useState<string | null>(null)
  const [mobileLinesOpen, setMobileLinesOpen] = useState(false)
  const mobileMenuRef = useRef<HTMLDialogElement>(null)
  const mobileMapOpen = isMobile && showMobileMap
  const selectedMapLine = mobileMapOpen ? mobileLine : null

  useEffect(() => {
    if (!isMobile) mobileMenuRef.current?.close()
  }, [isMobile])
  const [highlightedStationId, setHighlightedStationId] = useState<string | null>(null)
  const [nearestOpen, setNearestOpen] = useState(false)
  const [focusStationTrigger, setFocusStationTrigger] = useState<{
    id: string
    nonce: number
  } | null>(null)

  const fromInputRef = useRef<HTMLInputElement>(null)
  const activeRequest = useRef<AbortController | null>(null)
  const copyTimer = useRef<number | null>(null)
  useEffect(() => {
    const query = window.matchMedia('(max-width: 900px)')
    const update = () => setIsMobile(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  // Apply theme attribute & persist
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (favicon) favicon.href = logoUrl
    try {
      window.localStorage.setItem('metro-theme', theme)
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [theme, logoUrl])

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
      if (opening) enter()
      requestAnimationFrame(() => fromInputRef.current?.focus())
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [enter, opening])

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
      } catch (error) {
        if (!controller.signal.aborted) {
          setError(error instanceof JourneyStartupError ? error.message : JOURNEY_ERROR_MESSAGE)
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
    setPickerReset((value) => value + 1)
    clearJourneys()
  }

  function toggleTheme() {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))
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
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const fields = planner.current?.querySelectorAll<HTMLElement>('.picker-input-wrap')
      if (fields?.length === 2) {
        fields.forEach(field => field.getAnimations().forEach(animation => animation.cancel()))
        const gap = fields[1].getBoundingClientRect().top - fields[0].getBoundingClientRect().top
        fields.forEach((field, i) => field.animate([
          { translate: `0 ${i ? -gap : gap}px` },
          { translate: `${i ? -8 : 8}px 0`, opacity: .55, offset: .75 },
          { translate: '0 0', opacity: 1 },
        ], { duration: 220, easing: 'ease-out' }))
      }
    }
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
    setHoveredExample(null)
    setFocusedExample(null)
    activeRequest.current?.abort()
    const controller = new AbortController()
    activeRequest.current = controller
    setLoading(true)
    setJourneys(null)
    setError('')
    setHighlightedStationId(null)
    clearCopyStatus()

    try {
      const results = await fetchJourneys(origin.id, destination.id, controller.signal)
      if (!controller.signal.aborted) {
        setSelectedOption(results.fastest ? 'fastest' : 'fewest_transfers')
        setJourneys(results)
        setRouteUrl(origin.id, destination.id)
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(error instanceof JourneyStartupError ? error.message : JOURNEY_ERROR_MESSAGE)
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
    setShowMobileMap(false)
    setFrom(station)
    clearJourneys()
    if (to && to.id !== station.id) {
      void loadRoute(station, to)
    }
  }

  function handleMapPickDestination(station: Station) {
    setShowMobileMap(false)
    setTo(station)
    clearJourneys()
    if (from && from.id !== station.id) {
      void loadRoute(from, station)
    }
  }

  function handleFocusStationFromItinerary(stationId: string) {
    setMobileLine(null)
    setFocusStationTrigger((prev) => ({
      id: stationId,
      nonce: (prev?.nonce ?? 0) + 1,
    }))
    if (isMobile) setShowMobileMap(true)
  }

  function openMobileMap(line: string | null = null) {
    mobileMenuRef.current?.close()
    setMobileLine(line)
    setFocusStationTrigger(null)
    setMapMode('schematic')
    setShowMobileMap(true)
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

  const activeJourneyKey = activeJourney
    ? `${selectedOption}-${activeJourney.station_ids.join('-')}-${activeJourney.total_seconds}`
    : 'none'

  const exampleIndex = hoveredExample ?? focusedExample
  const examplePreview = !isMobile && !loading && !error && !journeys && exampleIndex !== null
    ? QUICK_ROUTES[exampleIndex]
    : null

  return (
    <>
    {opening && (
      <Opening
        enter={enter}
        skip={skipOpening}
        skipping={skippingOpening}
        finishSkip={() => setOpening(false)}
        dark={theme === 'dark'}
        logoUrl={logoUrl}
        toggleTheme={toggleTheme}
      />
    )}
    <div inert={opening && !skippingOpening} className={`app-viewport${mobileMapOpen ? ' app-viewport--map-open' : ''}`}>
      <header className="app-header">
        <h1 className="app-title">
          <a className="app-brand" href={import.meta.env.BASE_URL}>
            <img className="app-brand-logo" src={logoUrl} alt="" width="23" height="24" />
            Delhi Metro
          </a>
        </h1>
        <div className="utility-bar" aria-label="Application controls">
          {mobileMapOpen && (
            <button type="button" className="utility-btn" onClick={() => setShowMobileMap(false)}>
              Back to planner
            </button>
          )}
          <span className="utility-spec">
            {METRO_NETWORK.stations.length} STN · 11 LINES
          </span>
          <button
            type="button"
            className="utility-btn utility-btn--theme"
            title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            onClick={toggleTheme}
          >
            {theme === 'light' ? <MoonIcon size={15} /> : <SunIcon size={15} />}
          </button>
          {isMobile ? (
            <button
              type="button"
              className="utility-btn utility-btn--menu"
              aria-label="Open navigation"
              aria-haspopup="dialog"
              aria-controls="mobile-navigation"
              onClick={() => mobileMenuRef.current?.showModal()}
            >
              <svg width="17" height="17" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M2 4h12M2 8h12M2 12h12" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </button>
          ) : (
            <button type="button" className="utility-btn" onClick={resetAll}>
              Clear
            </button>
          )}
        </div>
      </header>

      <dialog ref={mobileMenuRef} id="mobile-navigation" className="mobile-navigation" aria-label="Navigation">
        <div className="mobile-navigation-header">
          <button type="button" className="utility-btn" aria-label="Close navigation" onClick={() => mobileMenuRef.current?.close()}>
            <CloseIcon size={17} />
          </button>
        </div>
        <nav aria-label="Mobile navigation">
          <button type="button" onClick={() => {
            mobileMenuRef.current?.close()
            setShowMobileMap(false)
          }}>
            Find route
          </button>
          <button type="button" onClick={() => openMobileMap()}>Delhi Metro Map</button>
          <button
            type="button"
            aria-expanded={mobileLinesOpen}
            aria-controls="mobile-navigation-lines"
            onClick={() => setMobileLinesOpen((open) => !open)}
          >
            Lines <span aria-hidden="true">{mobileLinesOpen ? '−' : '+'}</span>
          </button>
          <ul id="mobile-navigation-lines" hidden={!mobileLinesOpen}>
            {LINE_ORDER.map((line) => (
              <li key={line}>
                <button type="button" aria-current={selectedMapLine === line || undefined} onClick={() => openMobileMap(line)}>
                  <span className="map-legend-swatch" style={{ backgroundColor: `var(--line-${getLineVarName(line)})` }} />
                  {getLineMeta(line).label}
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => {
            mobileMenuRef.current?.close()
            setShowMobileMap(false)
            setNearestOpen(true)
          }}>
            Find closest metro
          </button>
        </nav>
      </dialog>

      {(!isMobile || mobileMapOpen) && (
        <main
          className={`map-layer map-layer--${mapMode}`}
          aria-label="Delhi Metro network map"
        >
          {mapMode === 'satellite' ? (
            <Suspense
              fallback={
                <div className="sat-chunk-fallback" aria-live="polite">
                  Loading Satellite map…
                </div>
              }
            >
              <SatelliteMap
                theme={theme}
                journey={activeJourney}
                from={from}
                to={to}
                highlightedStationId={highlightedStationId}
                focusStationTrigger={focusStationTrigger}
                onPickOrigin={handleMapPickOrigin}
                onPickDestination={handleMapPickDestination}
                  onSwitchToSchematic={() => {
                    setFocusStationTrigger(null)
                    setMapMode('schematic')
                  }}
              />
            </Suspense>
          ) : (
            <MetroMap
              isMobile={isMobile}
              schematicOpened={schematicOpened}
              visible={!opening || skippingOpening}
              idle={!loading && !journeys && !from && !to && !error && !selectedMapLine}
              previewStations={examplePreview ? [examplePreview.from, examplePreview.to] : null}
              journey={selectedMapLine ? null : activeJourney}
              from={selectedMapLine ? null : from}
              to={selectedMapLine ? null : to}
              highlightedStationId={selectedMapLine ? null : highlightedStationId}
              selectedLine={selectedMapLine}
              focusStationTrigger={focusStationTrigger}
              onPickOrigin={handleMapPickOrigin}
              onPickDestination={handleMapPickDestination}
              onSwitchToSatellite={() => {
                setMobileLine(null)
                setFocusStationTrigger(null)
                setMapMode('satellite')
              }}
            />
          )}
        </main>
      )}

      <aside
        ref={planner}
        tabIndex={-1}
        className={`planner-card${!journeys && !loading && !error ? ' planner-card--opening' : ''}`}
        hidden={mobileMapOpen}
        aria-label="Route planner"
      >
        <div className="planner-box">
          <div className="picker-stack">
            <StationPicker
              key={`from-${pickerReset}`}
              label="From"
              placeholder="Origin station"
              selected={from}
              inputRef={fromInputRef}
              onSelect={(station) => {
                setFrom(station)
                clearJourneys()
              }}
              onSubmitReady={findRoute}
            />
            <StationPicker
              key={`to-${pickerReset}`}
              label="To"
              labelAction={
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
              }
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

            <button type="button" className="btn btn--clear" onClick={resetAll}>
              Clear
            </button>
          </div>
        </div>

        {/* Scrollable body */}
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
                <button type="button" className="copy-btn" onClick={copyLink}>
                  {copyStatus === 'copied' && <CheckIcon size={13} />}
                  {copyStatus === 'copied' ? 'Link copied' : copyStatus === 'error' ? 'Copy failed' : 'Share link'}
                </button>
              </div>

              <RouteComparisonCards
                fastest={journeys.fastest}
                fewest={journeys.fewest_transfers}
                isSame={isSame}
                selectedOption={selectedOption}
                onSelect={setSelectedOption}
              />

              <section className="itinerary-section" aria-label="Itinerary">
                <ItineraryTimeline
                  journey={activeJourney}
                  journeyKey={activeJourneyKey}
                  onHoverStation={setHighlightedStationId}
                  onFocusStation={handleFocusStationFromItinerary}
                />
              </section>
            </div>
          )}

          {(nearestOpen || (!loading && !error && !journeys)) && (
            <div className="empty-state">
              {!loading && !error && !journeys && (
                <>
                  <div className="quick-section">
                    <h2 className="quick-heading">Example routes</h2>
                    <ul className="quick-list">
                      {QUICK_ROUTES.map((item, index) => (
                        <li key={`${item.from.id}-${item.to.id}`}>
                          <button
                            type="button"
                            className="quick-item"
                            onPointerEnter={(event) => {
                              if (!isMobile && event.pointerType === 'mouse') setHoveredExample(index)
                            }}
                            onPointerLeave={() => setHoveredExample(null)}
                            onFocus={(event) => {
                              if (!isMobile && event.currentTarget.matches(':focus-visible')) setFocusedExample(index)
                            }}
                            onBlur={() => setFocusedExample(null)}
                            onClick={() => runQuickRoute(item.from, item.to)}
                          >
                            <div className="quick-item-top">
                              <span className="quick-item-label">
                                {item.from.name} <LineStrip lines={item.from.lines} mode="code" />
                                {' → '}
                                {item.to.name} <LineStrip lines={item.to.lines} mode="code" />
                              </span>
                              <ArrowRightIcon size={13} className="quick-item-arrow" />
                            </div>
                            <div className="quick-item-bottom">
                              <span className="quick-item-note">{item.note}</span>
                            </div>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="sheet-footnote">
                    Travel times are approximate and exclude the initial train wait.
                  </div>
                </>
              )}

              {!nearestOpen ? (
                <button
                  type="button"
                  className="nearest-trigger-btn"
                  onClick={() => {
                    setNearestOpen(true)
                  }}
                >
                  <span className="nearest-trigger-left">
                    <PinIcon size={13} />
                    <span>Find closest metro</span>
                  </span>
                  <ArrowRightIcon size={13} />
                </button>
              ) : (
                <NearestMetroPanel
                  onClose={() => setNearestOpen(false)}
                  onHoverStation={setHighlightedStationId}
                  onFocusStation={(id) =>
                    setFocusStationTrigger((prev) => ({
                      id,
                      nonce: (prev?.nonce ?? 0) + 1,
                    }))
                  }
                  onPickFrom={(station) => {
                    setFrom(station)
                    clearJourneys()
                    setPickerReset((prev) => prev + 1)
                    setHighlightedStationId(null)
                    setNearestOpen(false)
                    setFocusStationTrigger((prev) => ({
                      id: station.id,
                      nonce: (prev?.nonce ?? 0) + 1,
                    }))
                  }}
                  onPickTo={(station) => {
                    setTo(station)
                    clearJourneys()
                    setPickerReset((prev) => prev + 1)
                    setHighlightedStationId(null)
                    setNearestOpen(false)
                    setFocusStationTrigger((prev) => ({
                      id: station.id,
                      nonce: (prev?.nonce ?? 0) + 1,
                    }))
                  }}
                />
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
    </>
  )
}
