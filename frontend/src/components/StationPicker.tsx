import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { STATION_BY_ID } from '../lib/network'
import type { Station } from '../types'
import { CloseIcon } from './Icons'
import { LineStrip } from './LineBadge'

type StationPickerProps = {
  label: string
  roleKind: 'origin' | 'destination'
  placeholder: string
  selected: Station | null
  inputRef?: RefObject<HTMLInputElement | null>
  onSelect: (station: Station | null) => void
  onSubmitReady?: () => void
}

export default function StationPicker({
  label,
  roleKind,
  placeholder,
  selected,
  inputRef,
  onSelect,
  onSubmitReady,
}: StationPickerProps) {
  const inputId = useId()
  const listboxId = useId()
  const containerRef = useRef<HTMLDivElement>(null)
  const localInputRef = useRef<HTMLInputElement>(null)
  const resolvedInputRef = inputRef ?? localInputRef

  const [query, setQuery] = useState('')
  const [suggestions, setSuggestions] = useState<Station[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)

  const selectedLines =
    selected && selected.lines.length > 0
      ? selected.lines
      : selected
        ? STATION_BY_ID.get(selected.id)?.lines ?? []
        : []

  useEffect(() => {
    const text = query.trim()
    if (selected || text.length < 2) return

    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setLoading(true)
      setError('')
      try {
        const params = new URLSearchParams({ q: text })
        const response = await fetch(`/stations?${params}`, {
          signal: controller.signal,
        })
        if (!response.ok) throw new Error('Station search failed')
        const stations: Station[] = await response.json()
        if (!controller.signal.aborted) {
          setSuggestions(stations)
          setActiveIndex(stations.length > 0 ? 0 : -1)
          setOpen(true)
        }
      } catch {
        if (!controller.signal.aborted) {
          setSuggestions(null)
          setError('Station lookup unavailable — is the API running?')
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }, 150)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [query, selected])

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [])

  function pickStation(station: Station) {
    onSelect(station)
    setQuery('')
    setSuggestions(null)
    setError('')
    setOpen(false)
    setActiveIndex(-1)
  }

  function clearField() {
    onSelect(null)
    setQuery('')
    setSuggestions(null)
    setError('')
    setOpen(false)
    setActiveIndex(-1)
    resolvedInputRef.current?.focus()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setOpen(false)
      return
    }

    if (open && suggestions && suggestions.length > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setActiveIndex((prev) => (prev + 1) % suggestions.length)
        return
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault()
        setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1))
        return
      }
      if (event.key === 'Enter' && activeIndex >= 0 && activeIndex < suggestions.length) {
        event.preventDefault()
        pickStation(suggestions[activeIndex])
        return
      }
    }

    if (event.key === 'Enter' && selected && onSubmitReady) {
      event.preventDefault()
      onSubmitReady()
    }
  }

  const showDropdown =
    open && !selected && (loading || error !== '' || (suggestions !== null && query.trim().length >= 2))
  const hasValue = Boolean(selected || query.length > 0)

  return (
    <div
      ref={containerRef}
      className={`picker ${roleKind === 'origin' ? 'picker--origin' : 'picker--destination'} ${selected ? 'picker--selected' : ''}`}
    >
      <div className="picker-rail" aria-hidden="true">
        <span className={`picker-node picker-node--${roleKind}`} />
      </div>

      <div className="picker-body">
        <label htmlFor={inputId} className="picker-label">
          {label}
        </label>

        <div className="picker-input-wrap">
          <input
            ref={resolvedInputRef}
            id={inputId}
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showDropdown && Boolean(suggestions && suggestions.length > 0)}
            aria-controls={listboxId}
            aria-activedescendant={
              showDropdown && activeIndex >= 0 && suggestions?.[activeIndex]
                ? `${listboxId}-opt-${activeIndex}`
                : undefined
            }
            className="picker-input"
            value={selected ? selected.name : query}
            placeholder={placeholder}
            autoComplete="off"
            spellCheck={false}
            onFocus={() => {
              if (!selected && query.trim().length >= 2) {
                setOpen(true)
              }
            }}
            onChange={(event) => {
              const nextValue = event.target.value
              setQuery(nextValue)
              if (selected) onSelect(null)
              setSuggestions(null)
              setError('')
              setActiveIndex(-1)
              if (nextValue.trim().length < 2) setLoading(false)
              setOpen(true)
            }}
            onKeyDown={handleKeyDown}
          />

          {selected && selectedLines.length > 0 && (
            <div className="picker-selected-lines">
              <LineStrip lines={selectedLines} mode="dot" />
            </div>
          )}

          {hasValue && (
            <button
              type="button"
              className="picker-clear"
              aria-label={`Clear ${label.toLowerCase()} station`}
              onClick={clearField}
            >
              <CloseIcon size={12} />
            </button>
          )}
        </div>

        {showDropdown && (
          <div className="picker-popover">
            {loading && <div className="picker-status">Searching stations…</div>}

            {!loading && error && (
              <div className="picker-status picker-status--error" role="alert">
                {error}
              </div>
            )}

            {!loading && !error && suggestions && suggestions.length === 0 && (
              <div className="picker-status">No matching stations for “{query.trim()}”.</div>
            )}

            {!loading && !error && suggestions && suggestions.length > 0 && (
              <ul id={listboxId} role="listbox" className="picker-list">
                {suggestions.map((station, index) => {
                  const isActive = index === activeIndex
                  return (
                    <li
                      key={station.id}
                      id={`${listboxId}-opt-${index}`}
                      role="option"
                      aria-selected={isActive}
                      className={`picker-option ${isActive ? 'picker-option--active' : ''}`}
                      onMouseEnter={() => setActiveIndex(index)}
                      onMouseDown={(event) => {
                        event.preventDefault()
                        pickStation(station)
                      }}
                    >
                      <span className="picker-option-name">{station.name}</span>
                      <span className="picker-option-meta">
                        <LineStrip lines={station.lines} mode="code" />
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
