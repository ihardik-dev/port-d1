import { useState } from 'react'
import type { CSSProperties } from 'react'
import { formatMinutesRounded, getLineVarName } from '../lib/lines'
import { getLegDistanceKm, TRANSFER_BY_PAIR } from '../lib/network'
import type { Journey, TrainLeg, WalkingLeg } from '../types'
import { ChevronIcon, WalkIcon } from './Icons'
import { LineBadge } from './LineBadge'

type ItineraryTimelineProps = {
  journey: Journey
  journeyKey: string
  onHoverStation: (stationId: string | null) => void
  onFocusStation: (stationId: string) => void
}

function TrainLegRow({
  leg,
  legIndex,
  isFirst,
  isLast,
  onHoverStation,
  onFocusStation,
}: {
  leg: TrainLeg
  legIndex: number
  isFirst: boolean
  isLast: boolean
  onHoverStation: (stationId: string | null) => void
  onFocusStation: (stationId: string) => void
}) {
  const lineColor = `var(--line-${getLineVarName(leg.line)})`
  const board = leg.stops[0]
  const alight = leg.stops[leg.stops.length - 1]
  const intermediate = leg.stops.slice(1, -1)
  const hopCount = Math.max(0, leg.stops.length - 1)
  const distKm = getLegDistanceKm(leg.stops.map((s) => s.id))
  const [expanded, setExpanded] = useState(intermediate.length <= 5)

  if (!board || !alight) return null

  return (
    <li
      className="itin-leg itin-reveal"
      style={{ '--leg-index': legIndex } as CSSProperties}
    >
      {/* Boarding station */}
      <div
        className="itin-row itin-row--station"
        onMouseEnter={() => onHoverStation(board.id)}
        onMouseLeave={() => onHoverStation(null)}
        onClick={() => onFocusStation(board.id)}
      >
        <div className="itin-track">
          <span
            className="itin-line-seg itin-line-seg--bottom"
            style={{ backgroundColor: lineColor }}
          />
          <span
            className={`itin-node ${isFirst ? 'itin-node--origin' : 'itin-node--interchange'}`}
            style={{ borderColor: isFirst ? 'var(--ink-primary)' : lineColor }}
          />
        </div>
        <div className="itin-content">
          <div className="itin-station-row">
            <span className="itin-station-name">{board.name}</span>
            {isFirst && <span className="itin-tag">Origin</span>}
          </div>
          <div className="itin-leg-meta">
            <LineBadge line={leg.line} variant="plate" />
            {leg.towards && <span className="itin-towards">towards {leg.towards}</span>}
          </div>
        </div>
      </div>

      {/* Intermediate stops */}
      <div className="itin-row itin-row--middle">
        <div className="itin-track">
          <span
            className="itin-line-seg itin-line-seg--full"
            style={{ backgroundColor: lineColor }}
          />
        </div>
        <div className="itin-content">
          <div className="itin-middle-bar">
            {intermediate.length > 0 ? (
              <button
                type="button"
                className="itin-toggle"
                aria-expanded={expanded}
                onClick={() => setExpanded((prev) => !prev)}
              >
                <ChevronIcon
                  size={12}
                  className={`itin-chevron ${expanded ? 'itin-chevron--open' : ''}`}
                />
                <span>
                  {hopCount} {hopCount === 1 ? 'stop' : 'stops'}
                  {distKm !== null ? ` · ${distKm.toFixed(1)} km` : ''}
                </span>
              </button>
            ) : (
              <span className="itin-middle-static">
                1 stop{distKm !== null ? ` · ${distKm.toFixed(1)} km` : ''}
              </span>
            )}
          </div>

          {expanded && intermediate.length > 0 && (
            <ul className="itin-sublist">
              {intermediate.map((stop, idx) => (
                <li
                  key={`${stop.id}-${idx}`}
                  className="itin-substop"
                  onMouseEnter={() => onHoverStation(stop.id)}
                  onMouseLeave={() => onHoverStation(null)}
                  onClick={() => onFocusStation(stop.id)}
                >
                  <span
                    className="itin-subdot"
                    style={{ borderColor: lineColor }}
                    aria-hidden="true"
                  />
                  <span>{stop.name}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Alighting station */}
      <div
        className="itin-row itin-row--station"
        onMouseEnter={() => onHoverStation(alight.id)}
        onMouseLeave={() => onHoverStation(null)}
        onClick={() => onFocusStation(alight.id)}
      >
        <div className="itin-track">
          <span
            className="itin-line-seg itin-line-seg--top"
            style={{ backgroundColor: lineColor }}
          />
          <span
            className={`itin-node ${isLast ? 'itin-node--destination' : 'itin-node--interchange'}`}
            style={{ borderColor: isLast ? 'var(--ink-primary)' : lineColor }}
          />
        </div>
        <div className="itin-content">
          <div className="itin-station-row">
            <span className="itin-station-name">{alight.name}</span>
            {isLast && <span className="itin-tag itin-tag--dest">Destination</span>}
            {!isLast && <span className="itin-tag itin-tag--transfer">Change line</span>}
          </div>
        </div>
      </div>
    </li>
  )
}

function WalkLegRow({
  leg,
  legIndex,
  isLast,
  onHoverStation,
  onFocusStation,
}: {
  leg: WalkingLeg
  legIndex: number
  isLast: boolean
  onHoverStation: (stationId: string | null) => void
  onFocusStation: (stationId: string) => void
}) {
  const from = leg.stops[0]
  const to = leg.stops[leg.stops.length - 1]
  if (!from || !to) return null

  const transfer = TRANSFER_BY_PAIR.get(`${from.id}:${to.id}`)
  const walkLabel = transfer ? `~${formatMinutesRounded(transfer.seconds)} walk` : 'Pedestrian link'

  return (
    <li
      className="itin-walk itin-reveal"
      style={{ '--leg-index': legIndex } as CSSProperties}
    >
      <div className="itin-row">
        <div className="itin-track">
          <span className="itin-walk-rail" aria-hidden="true" />
        </div>
        <div className="itin-content itin-walk-content">
          <WalkIcon size={13} className="itin-walk-icon" />
          <span className="itin-walk-text">
            Walk from{' '}
            <button
              type="button"
              className="itin-inline-link"
              onMouseEnter={() => onHoverStation(from.id)}
              onMouseLeave={() => onHoverStation(null)}
              onClick={() => onFocusStation(from.id)}
            >
              {from.name}
            </button>{' '}
            to{' '}
            <button
              type="button"
              className="itin-inline-link"
              onMouseEnter={() => onHoverStation(to.id)}
              onMouseLeave={() => onHoverStation(null)}
              onClick={() => onFocusStation(to.id)}
            >
              {to.name}
            </button>
          </span>
          <span className="itin-walk-time">{walkLabel}</span>
        </div>
      </div>

      {isLast && (
        <div
          className="itin-row itin-row--station"
          onMouseEnter={() => onHoverStation(to.id)}
          onMouseLeave={() => onHoverStation(null)}
          onClick={() => onFocusStation(to.id)}
        >
          <div className="itin-track">
            <span className="itin-node itin-node--destination" />
          </div>
          <div className="itin-content">
            <div className="itin-station-row">
              <span className="itin-station-name">{to.name}</span>
              <span className="itin-tag itin-tag--dest">Destination</span>
            </div>
          </div>
        </div>
      )}
    </li>
  )
}

export default function ItineraryTimeline({
  journey,
  journeyKey,
  onHoverStation,
  onFocusStation,
}: ItineraryTimelineProps) {
  if (journey.legs.length === 0) {
    const only = journey.stops[0]
    if (!only) return null
    return (
      <div className="itin-same">
        Already at <strong>{only.name}</strong> — no train ride required.
      </div>
    )
  }

  return (
    <ol key={journeyKey} className="itin-list" aria-label="Step-by-step itinerary">
      {journey.legs.map((leg, index) => {
        const isFirst = index === 0
        const isLast = index === journey.legs.length - 1
        if (leg.kind === 'walk') {
          return (
            <WalkLegRow
              key={`walk-${leg.stops[0]?.id ?? index}-${leg.stops[leg.stops.length - 1]?.id ?? index}-${index}`}
              leg={leg}
              legIndex={index}
              isLast={isLast}
              onHoverStation={onHoverStation}
              onFocusStation={onFocusStation}
            />
          )
        }
        return (
          <TrainLegRow
            key={`train-${leg.line}-${leg.stops[0]?.id ?? index}-${index}`}
            leg={leg}
            legIndex={index}
            isFirst={isFirst}
            isLast={isLast}
            onHoverStation={onHoverStation}
            onFocusStation={onFocusStation}
          />
        )
      })}
    </ol>
  )
}
