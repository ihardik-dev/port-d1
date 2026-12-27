import { useEffect, useMemo, useRef, useState } from 'react'
import { findNearestStations } from '../lib/network'
import type { Station } from '../types'
import { CloseIcon, PinIcon } from './Icons'
import { LineStrip } from './LineBadge'

type PlaceResult = {
  id: string
  name: string
  subtitle: string
  lat: number
  lon: number
}

type IndexedPlace = [name: string, lat: number, lon: number, subtitle: string, aliases: string]

let placeIndex: Promise<IndexedPlace[]> | undefined

function loadPlaceIndex(): Promise<IndexedPlace[]> {
  placeIndex ??= fetch(`${import.meta.env.BASE_URL}delhi-ncr-places.json`)
    .then(async (response) => {
      if (!response.ok) throw new Error('Unable to load places')
      return (await response.json()) as IndexedPlace[]
    })
    .catch((error: unknown) => {
      placeIndex = undefined
      throw error
    })
  return placeIndex
}

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
}

function searchPlaces(places: IndexedPlace[], query: string): PlaceResult[] {
  const term = normalizeName(query)
  if (!term) return []
  const matches: { place: PlaceResult; rank: number }[] = []
  for (const [index, [name, lat, lon, subtitle, aliases]] of places.entries()) {
    const normalizedName = normalizeName(name)
    const names = [normalizedName, ...aliases.split(';').filter(Boolean).map(normalizeName)]
    const ranks = names.map((candidate) => {
      if (candidate === term) return 0
      if (candidate.startsWith(term)) return 1
      if (candidate.includes(` ${term}`)) return 2
      return Infinity
    })
    const rank = Math.min(...ranks)
    if (Number.isFinite(rank)) {
      matches.push({ place: { id: String(index), name, lat, lon, subtitle }, rank })
    }
  }
  return matches
    .sort((a, b) => a.rank - b.rank || a.place.name.length - b.place.name.length)
    .slice(0, 6)
    .map(({ place }) => place)
}

type NearestMetroPanelProps = {
  onClose: () => void
  onPickFrom: (station: Station) => void
  onPickTo: (station: Station) => void
  onHoverStation: (stationId: string | null) => void
  onFocusStation: (stationId: string) => void
}

function formatDistance(km: number): string {
  if (km < 1) {
    return `${Math.round(km * 1000)} m`
  }
  return `${km.toFixed(1)} km`
}

export default function NearestMetroPanel({
  onClose,
  onPickFrom,
  onPickTo,
  onHoverStation,
  onFocusStation,
}: NearestMetroPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PlaceResult[] | null>(null)
  const [selectedPlace, setSelectedPlace] = useState<PlaceResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    const trimmed = query.trim()
    if (selectedPlace || trimmed.length < 2) {
      return
    }

    let current = true
    const timer = window.setTimeout(async () => {
      setLoading(true)
      setError('')
      try {
        const places = await loadPlaceIndex()
        if (current) setResults(searchPlaces(places, trimmed))
      } catch {
        if (current) setError('Could not load places. Edit your search to try again.')
      } finally {
        if (current) setLoading(false)
      }
    }, 150)

    return () => {
      window.clearTimeout(timer)
      current = false
    }
  }, [query, selectedPlace])

  const nearest = useMemo(() => {
    if (!selectedPlace) return []
    return findNearestStations(selectedPlace.lat, selectedPlace.lon, 3)
  }, [selectedPlace])

  return (
    <section
      className="nearest-panel"
      aria-label="Find closest metro station"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onHoverStation(null)
          onClose()
        }
      }}
    >
      <div className="nearest-header">
        <div className="nearest-title">
          <PinIcon size={13} />
          <span>Closest metro finder</span>
        </div>
        <button
          type="button"
          className="nearest-close-btn"
          onClick={() => {
            onHoverStation(null)
            onClose()
          }}
          aria-label="Close closest metro finder"
        >
          <CloseIcon size={12} />
        </button>
      </div>

      <div className="nearest-input-wrap">
        <input
          ref={inputRef}
          type="text"
          className="nearest-input"
          value={query}
          placeholder="Cafe, restaurant, park or landmark"
          aria-label="Search a cafe, restaurant, park or landmark in Delhi NCR"
          onChange={(event) => {
            const next = event.target.value
            setQuery(next)
            if (selectedPlace) setSelectedPlace(null)
            setResults(null)
            setError('')
            setLoading(next.trim().length >= 2)
          }}
        />
        {query && (
          <button
            type="button"
            className="nearest-clear-btn"
            aria-label="Clear place search"
            onClick={() => {
              setQuery('')
              setSelectedPlace(null)
              setResults(null)
              setError('')
              setLoading(false)
              inputRef.current?.focus()
            }}
          >
            <CloseIcon size={12} />
          </button>
        )}
      </div>

      {!selectedPlace && !loading && !error && query.trim().length < 2 && (
        <p className="nearest-hint">
          Try &ldquo;Lodhi Garden&rdquo; or &ldquo;Khan Market&rdquo;.
        </p>
      )}

      <p className="nearest-hint">
        Place data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>
      </p>

      {loading && <p className="nearest-status">Searching places…</p>}
      {error && <p className="nearest-error">{error}</p>}

      {!selectedPlace && !loading && results && results.length === 0 && (
        <p className="nearest-status">No matching places found in Delhi NCR.</p>
      )}

      {!selectedPlace && results && results.length > 0 && (
        <ul className="nearest-place-list" aria-label="Matching places">
          {results.map((place) => (
            <li key={place.id}>
              <button
                type="button"
                className="nearest-place-item"
                onClick={() => {
                  setSelectedPlace(place)
                  setQuery(place.name)
                  const top = findNearestStations(place.lat, place.lon, 1)[0]
                  if (top) onFocusStation(top.station.id)
                }}
              >
                <span className="nearest-place-name">{place.name}</span>
                {place.subtitle && <span className="nearest-place-sub">{place.subtitle}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {selectedPlace && (
        <div className="nearest-results">
          <div className="nearest-results-meta">
            <span>Nearest to {selectedPlace.name}</span>
            <button
              type="button"
              className="nearest-change-btn"
              onClick={() => {
                setSelectedPlace(null)
                inputRef.current?.focus()
              }}
            >
              Change
            </button>
          </div>

          <ul className="nearest-station-list" aria-label="Closest metro stations">
            {nearest.map(({ station, distanceKm }, index) => {
              const picked: Station = {
                id: station.id,
                name: station.name,
                lines: station.lines,
              }
              return (
                <li
                  key={station.id}
                  className="nearest-station-item"
                  onMouseEnter={() => onHoverStation(station.id)}
                  onMouseLeave={() => onHoverStation(null)}
                >
                  <button
                    type="button"
                    className="nearest-station-info"
                    onClick={() => onFocusStation(station.id)}
                  >
                    <span className="nearest-station-top">
                      <span className="nearest-station-name">
                        {index === 0 ? `1. ${station.name}` : `${index + 1}. ${station.name}`}
                      </span>
                      <span className="nearest-distance">{formatDistance(distanceKm)}</span>
                    </span>
                    <span className="nearest-station-sub">
                      <LineStrip lines={station.lines} mode="code" />
                      <span className="nearest-air-tag">straight line</span>
                    </span>
                  </button>
                  <div className="nearest-station-actions">
                    <button
                      type="button"
                      className="nearest-act-btn"
                      onClick={() => onPickFrom(picked)}
                    >
                      From
                    </button>
                    <button
                      type="button"
                      className="nearest-act-btn"
                      onClick={() => onPickTo(picked)}
                    >
                      To
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}
