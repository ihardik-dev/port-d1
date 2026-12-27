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

type PhotonFeature = {
  geometry?: {
    coordinates?: [number, number]
  }
  properties?: {
    osm_id?: number
    osm_type?: string
    name?: string
    street?: string
    district?: string
    locality?: string
    city?: string
    state?: string
    osm_value?: string
  }
}

type NearestMetroPanelProps = {
  onClose: () => void
  onPickFrom: (station: Station) => void
  onPickTo: (station: Station) => void
  onHoverStation: (stationId: string | null) => void
  onFocusStation: (stationId: string) => void
}

// Delhi NCR bounding box (minLon, minLat, maxLon, maxLat) & center bias
const NCR_BBOX = '76.7,28.25,77.65,28.95'
const NCR_CENTER_LAT = '28.6139'
const NCR_CENTER_LON = '77.2090'

function formatDistance(km: number): string {
  if (km < 1) {
    return `${Math.round(km * 1000)} m`
  }
  return `${km.toFixed(1)} km`
}

function buildSubtitle(props: NonNullable<PhotonFeature['properties']>): string {
  const parts = [
    props.district || props.locality || props.street,
    props.city || props.state,
  ].filter((part): part is string => Boolean(part && part.trim()))
  const unique = Array.from(new Set(parts))
  return unique.join(' · ')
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

    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setLoading(true)
      setError('')
      try {
        const params = new URLSearchParams({
          q: trimmed,
          lat: NCR_CENTER_LAT,
          lon: NCR_CENTER_LON,
          bbox: NCR_BBOX,
          limit: '6',
          lang: 'en',
        })
        const response = await fetch(`https://photon.komoot.io/api/?${params}`, {
          signal: controller.signal,
        })
        if (!response.ok) {
          throw new Error(`Place search failed (${response.status})`)
        }
        const data = (await response.json()) as { features?: PhotonFeature[] }
        const parsed: PlaceResult[] = []
        for (const feature of data.features ?? []) {
          const coords = feature.geometry?.coordinates
          const props = feature.properties
          if (!coords || coords.length < 2 || !props?.name) continue
          const [lon, lat] = coords
          const id = `${props.osm_type ?? 'x'}-${props.osm_id ?? `${lat}-${lon}`}`
          parsed.push({
            id,
            name: props.name,
            subtitle: buildSubtitle(props),
            lat,
            lon,
          })
        }
        if (!controller.signal.aborted) {
          setResults(parsed)
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setResults(null)
          setError(err instanceof Error ? err.message : 'Unable to search places right now.')
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }, 300)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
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
            if (next.trim().length < 2) {
              setResults(null)
              setError('')
              setLoading(false)
            }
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
          Powered by OpenStreetMap (Photon) · biased to Delhi NCR. Try &ldquo;Lodhi Garden&rdquo; or &ldquo;Khan Market&rdquo;.
        </p>
      )}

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
