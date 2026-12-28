import { useEffect, useRef } from 'react'
import {
  buildComparisonInsight,
  formatDuration,
  getLineMeta,
  getLineVarName,
  getUniqueStationCount,
} from '../lib/lines'
import { getDirectDistanceKm, getJourneyDistanceKm } from '../lib/network'
import type { Journey, RouteOptionKey, TrainLeg } from '../types'
import { AlertIcon } from './Icons'

function TravelTime({ seconds }: { seconds: number }) {
  const label = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const node = label.current
    if (!node || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const start = performance.now()
    let frame = 0
    function tick(now: number) {
      const progress = Math.min(1, Math.max(0, now - start) / 200)
      if (node) node.textContent = formatDuration(seconds * (1 - (1 - progress) ** 3))
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [seconds])
  return (
    <div className="route-card-time">
      <span className="duration-accessible">{formatDuration(seconds)}</span>
      <span ref={label} aria-hidden="true">{formatDuration(seconds)}</span>
    </div>
  )
}

type RouteComparisonCardsProps = {
  fastest: Journey | null
  fewest: Journey | null
  isSame: boolean
  selectedOption: RouteOptionKey
  onSelect: (option: RouteOptionKey) => void
}

function LineProportionBar({ journey }: { journey: Journey }) {
  const segments = journey.legs.filter(
    (leg): leg is TrainLeg => leg.kind === 'train' && leg.stops.length > 1,
  )
  const totalStops = segments.reduce((sum, leg) => sum + (leg.stops.length - 1), 0)
  if (totalStops === 0) return null

  return (
    <div className="route-proportion" aria-hidden="true">
      {segments.map((leg, index) => {
        const count = leg.stops.length - 1
        const meta = getLineMeta(leg.line)
        const token = getLineVarName(leg.line)
        return (
          <span
            key={`${leg.line}-${index}`}
            className="route-proportion-seg"
            style={{
              flexGrow: count,
              backgroundColor: `var(--line-${token})`,
            }}
            title={`${meta.label} (${count} stops)`}
          />
        )
      })}
    </div>
  )
}

function RouteCard({
  tag,
  journey,
  active,
  single,
  onClick,
}: {
  tag: string
  journey: Journey
  active: boolean
  single: boolean
  onClick?: () => void
}) {
  const stopCount = getUniqueStationCount(journey)
  const distanceKm = getJourneyDistanceKm(journey)
  const transferLabel = journey.transfer_count === 1 ? 'transfer' : 'transfers'

  const content = (
    <>
      <LineProportionBar journey={journey} />
      <div className="route-card-head">
        {active && !single && <span className="route-card-active-dot" aria-hidden="true" />}
        <span className="route-card-tag">{tag}</span>
      </div>
      <TravelTime seconds={journey.total_seconds} />
      <div className="route-card-metrics">
        <span className="route-card-metrics-row">
          <span>
            {journey.transfer_count} {transferLabel}
          </span>
          <span aria-hidden="true">·</span>
          <span>{stopCount} stops</span>
        </span>
        {distanceKm !== null && (
          <span className="route-card-dist">~{distanceKm.toFixed(1)} km track</span>
        )}
      </div>
    </>
  )

  if (single) {
    return <div className="route-card route-card--single route-card--active">{content}</div>
  }

  return (
    <button
      type="button"
      className={`route-card ${active ? 'route-card--active' : ''}`}
      aria-pressed={active}
      onClick={onClick}
    >
      {content}
    </button>
  )
}

export default function RouteComparisonCards({
  fastest,
  fewest,
  isSame,
  selectedOption,
  onSelect,
}: RouteComparisonCardsProps) {
  const activeJourney =
    isSame
      ? (fastest ?? fewest)
      : selectedOption === 'fastest'
        ? (fastest ?? fewest)
        : (fewest ?? fastest)

  if (!activeJourney) return null

  const insight =
    !isSame && fastest && fewest
      ? buildComparisonInsight(fastest, fewest, selectedOption)
      : activeJourney.transfer_count === 0
        ? 'Direct ride with zero transfers — optimal for both time and simplicity.'
        : 'Same itinerary wins both fastest time and fewest transfers.'

  const originId = activeJourney.station_ids[0]
  const destinationId = activeJourney.station_ids[activeJourney.station_ids.length - 1]
  const directKm =
    originId && destinationId ? getDirectDistanceKm(originId, destinationId) : null
  const showShortTripNote =
    directKm !== null &&
    directKm < 5 &&
    (activeJourney.total_seconds >= 30 * 60 || activeJourney.transfer_count >= 2)

  return (
    <div className="comparison-block">
      {isSame || !fastest || !fewest ? (
        <RouteCard
          tag={
            isSame
              ? 'Optimal · Fastest & fewest transfers'
              : fastest
                ? 'Fastest route'
                : 'Fewest transfers'
          }
          journey={activeJourney}
          active
          single
        />
      ) : (
        <div className="route-card-grid" role="group" aria-label="Route options">
          <RouteCard
            tag="Fastest"
            journey={fastest}
            active={selectedOption === 'fastest'}
            single={false}
            onClick={() => onSelect('fastest')}
          />
          <RouteCard
            tag="Fewest transfers"
            journey={fewest}
            active={selectedOption === 'fewest_transfers'}
            single={false}
            onClick={() => onSelect('fewest_transfers')}
          />
        </div>
      )}

      <p className="comparison-insight">{insight}</p>

      {showShortTripNote && directKm !== null && (
        <div className="reality-note">
          <AlertIcon size={13} className="reality-note-icon" />
          <span>
            Only <strong>{directKm.toFixed(1)} km</strong> straight-line — for this trip,
            an auto or cab may be faster than {formatDuration(activeJourney.total_seconds)} with{' '}
            {activeJourney.transfer_count} transfers.
          </span>
        </div>
      )}
    </div>
  )
}
