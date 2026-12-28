import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowRightIcon, MoonIcon, SunIcon } from './Icons'
import { DelhiArt, Express } from './DelhiArt'
import { getYamunaPath, METRO_NETWORK, STATION_BY_ID } from '../lib/network'
import './opening.css'

const start = STATION_BY_ID.get('58')!
const destination = STATION_BY_ID.get('137')!
const unit = 10
function project(id: string) {
  const station = STATION_BY_ID.get(id)!
  return { name: station.name, x: (station.x - start.x) * unit, y: (station.y - start.y) * unit }
}
const stops = ['58', '59', '131', '137'].map(project)
const legs = [
  { line: 'yellow', ids: ['58', '59'] },
  { line: 'magenta', ids: ['59', '185', '184', '183', '182', '131'] },
  { line: 'violet', ids: ['131', '132', '133', '134', '135', '136', '137'] },
].map((leg) => ({
  ...leg,
  path:
    'M' +
    leg.ids
      .map((id) => {
        const { x, y } = project(id)
        return x + ' ' + y
      })
      .join(' L'),
}))
const minor = legs.flatMap((l) => l.ids.slice(1, -1)).map(project)
const network = METRO_NETWORK.edges
  .map(([a, b]) => {
    const u = project(a),
      v = project(b)
    return `M${u.x} ${u.y}L${v.x} ${v.y}`
  })
  .join('')
const river = getYamunaPath(
  METRO_NETWORK.yamuna.map(([x, y]) => [(x - start.x) * unit, (y - start.y) * unit]),
)

function ease(n: number) {
  const t = Math.max(0, Math.min(1, n))
  return t * t * (3 - 2 * t)
}

function Poster({ portrait }: { portrait: boolean }) {
  const t = portrait
    ? { x: 14, size: 121, w: 326, y: 139, second: 269 }
    : { x: 44, size: 270, w: 668, y: 287, second: 548 }
  return (
    <g className="poster">
      <g className="poster-type" fontSize={t.size} fill="currentColor">
        <text x={t.x} y={t.y} textLength={t.w} lengthAdjust="spacingAndGlyphs">
          DELHI
        </text>
        <text x={t.x} y={t.second} textLength={t.w * 1.115} lengthAdjust="spacingAndGlyphs">
          METRO
        </text>
      </g>
      <g
        className="poster-art"
        transform={portrait ? 'translate(28 310) scale(.635)' : 'translate(845 199) scale(.92)'}
      >
        <DelhiArt />
      </g>
      <path
        className="poster-track"
        pathLength="1"
        stroke="var(--gold)"
        strokeWidth={portrait ? 9 : 16}
        fill="none"
        d={
          portrait
            ? 'M-20 161 H319 Q393 161 393 235 V508 Q393 574 327 574 H115'
            : 'M-60 330 H618 Q670 330 713 287 L868 132 Q909 91 960 91 H1240 Q1378 91 1378 229 V454 Q1378 593 1239 593 H784'
        }
      />
      <g transform={portrait ? 'translate(151 567) scale(.52)' : 'translate(881 581) scale(.94)'}>
        <g className="express">
          <Express />
        </g>
      </g>
      {!portrait && (
        <g className="poster-stations">
          <circle cx="1048" cy="91" r="14" className="stop-ring" />
          <text x="1048" y="55" textAnchor="middle">
            AIIMS
          </text>
          <circle cx="197" cy="330" r="14" className="stop-ring" />
        </g>
      )}
    </g>
  )
}

// Keep labels clear of the active track, including the vertical Violet Line.
function Track({ portrait }: { portrait: boolean }) {
  return (
    <>
      <g className="ride-scene" fill="none">
        <path d={river} stroke="var(--river-fill)" strokeWidth="45" />
        <path d={network} stroke="var(--map-dim-edge)" strokeWidth="3" />
        {legs.map((l) => (
          <path key={l.line} d={l.path} stroke={`var(--line-${l.line})`} opacity=".3" strokeWidth="9" />
        ))}
      </g>
      <g className="journey-trail" fill="none" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round">
        {legs.map((l) => (
          <path key={l.line} d={l.path} pathLength="1" strokeDasharray="1" stroke={`var(--line-${l.line})`} />
        ))}
      </g>
      <g className="ride-scene">
        {minor.map((s, i) => (
          <g key={s.name} transform={`translate(${s.x} ${s.y})`}>
            <circle r="5" fill="var(--paper)" stroke="currentColor" strokeWidth="2" />
            <text
              className="minor-label"
              x={i >= 6 ? -15 : 0}
              y={i >= 6 ? 4 : i % 2 ? -19 : 28}
              textAnchor={i >= 6 ? 'end' : 'middle'}
            >
              {s.name}
            </text>
          </g>
        ))}
      </g>
      {stops.map((s, i) => (
        <g key={s.name} transform={`translate(${s.x} ${s.y})`} className={i ? 'ride-stop' : 'start-stop'}>
          <circle r={portrait ? 9 : 14} className="stop-ring" />
          <text
            className="stop-label"
            textAnchor={i === 1 ? 'end' : i === 3 ? 'start' : 'middle'}
            x={i === 1 ? -22 : i === 3 ? 22 : 0}
            y={i === 2 ? -28 : i ? 7 : portrait ? 33 : 51}
          >
            {s.name}
          </text>
        </g>
      ))}
      <g className="journey-train">
        <rect x="-19" y="-9" width="38" height="18" rx="9" className="stop-ring" />
        <path d="M-10 0H7" stroke="currentColor" strokeWidth="5" />
      </g>
    </>
  )
}

type Props = {
  dark: boolean
  logoUrl: string
  toggleTheme: () => void
  enter: () => void
  skip: () => void
  skipping: boolean
  finishSkip: () => void
}
export default function Opening({ dark, logoUrl, toggleTheme, enter, skip, skipping, finishSkip }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const [portrait, setPortrait] = useState(() => innerWidth < innerHeight * 0.96)
  const [w, h, x, y] = portrait ? [420, 700, 115, 574] : [1440, 760, 784, 593]

  useLayoutEffect(() => {
    const scroller = root.current!
    const el = scroller.parentElement!
    const stage = el.querySelector<SVGSVGElement>('.opening-stage')!
    const camera = stage.querySelector<SVGGElement>('.journey-camera')!
    const train = stage.querySelector<SVGGElement>('.journey-train')!
    const poster = stage.querySelector<SVGGElement>('.poster')!
    const trail = stage.querySelector<SVGGElement>('.journey-trail')!
    const paths = Array.from(trail.querySelectorAll('path'))
    const lengths = paths.map((p) => p.getTotalLength())
    const planner = el.nextElementSibling as HTMLElement
    let desktop = false
    const panel = planner.querySelector<HTMLElement>('.planner-card')!
    const threads = Array.from(stage.querySelectorAll<SVGPathElement>('.thread'))
    // Absorb trackpad momentum at the boundary before enabling map zoom.
    let lastWheel = -Infinity
    function wheel() {
      lastWheel = performance.now()
    }
    el.addEventListener('wheel', wheel, { passive: true })
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0,
      endX = w / 2,
      endY = h / 2,
      endScale = 0.12

    function measure() {
      setPortrait(innerWidth < innerHeight * 0.96)
      endX = w / 2
      endY = h / 2
      endScale = 0.12
      const matrix = stage.getScreenCTM()
      if (!matrix) return
      // Project the destination or form dots into the poster's coordinate system.
      const mapMatrix = planner.querySelector<SVGSVGElement>('.map-svg')?.getScreenCTM()
      desktop = !!mapMatrix
      if (mapMatrix) {
        const target = new DOMPoint(destination.x, destination.y)
          .matrixTransform(mapMatrix)
          .matrixTransform(matrix.inverse())
        endX = target.x
        endY = target.y
        endScale = mapMatrix.a / matrix.a / unit
      } else {
        panel.querySelectorAll('.picker-marker').forEach((marker, i) => {
          const box = marker.getBoundingClientRect()
          const pt = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2).matrixTransform(
            matrix.inverse(),
          )
          threads[i].setAttribute(
            'd',
            `M${w / 2} ${h / 2} C${w / 2 + (i ? 100 : -100)} ${h / 2 - 80} ${pt.x} ${pt.y + 90} ${pt.x} ${pt.y}`,
          )
        })
      }
      schedule()
    }

    function paint() {
      frame = 0
      if (el.inert) return
      const p = scroller.scrollTop / Math.max(1, scroller.scrollHeight - scroller.clientHeight)
      if (p >= 0.995 || (p > 0 && reduced.matches)) {
        if (performance.now() - lastWheel < 100) {
          let timeout = 0
          const release = () => window.removeEventListener('wheel', drain, true)
          function drain(event?: WheelEvent) {
            event?.stopPropagation()
            clearTimeout(timeout)
            timeout = window.setTimeout(release, 125)
          }
          window.addEventListener('wheel', drain, true)
          drain()
        }
        enter()
        return
      }
      if (p > 0) el.classList.add('started')

      // Scroll position drives both the pen and the camera, even when reversing.
      const z = ease(p / 0.19),
        out = ease((p - 0.78) / 0.215)
      const leg = p < 0.39 ? 0 : p < 0.61 ? 1 : 2
      const progress = [ease((p - 0.15) / 0.24), ease((p - 0.39) / 0.22), ease((p - 0.61) / 0.17)]
      const distance = lengths[leg] * progress[leg]
      const pos = paths[leg].getPointAtLength(distance)
      const next = paths[leg].getPointAtLength(distance + 1)
      const prev = paths[leg].getPointAtLength(distance - 1)
      const angle = (Math.atan2(next.y - prev.y, next.x - prev.x) * 180) / Math.PI
      train.setAttribute('transform', `translate(${pos.x} ${pos.y}) rotate(${angle})`)
      train.style.opacity = String(z * (1 - out))
      paths.forEach((path, i) => (path.style.strokeDashoffset = String(1 - progress[i])))
      // Interpolate scale logarithmically so the final pullback slows near the real map.
      const zoom = 1 + z * (portrait ? 0.28 : 0.88)
      const scale = zoom * Math.pow(endScale / zoom, out)
      const cx = x + (w / 2 - x) * z + (endX - w / 2) * out
      const cy = y + (h / 2 - y) * z + (endY - h / 2) * out
      camera.setAttribute(
        'transform',
        `translate(${cx} ${cy}) scale(${scale}) translate(${-x - pos.x} ${-y - pos.y})`,
      )
      poster.style.opacity = String(1 - ease((p - 0.12) / 0.13))
      trail.style.opacity = String(z)
      camera.style.opacity = String(1 - ease((p - (desktop ? 0.88 : 0.77)) / (desktop ? 0.11 : 0.07)))
      el.style.setProperty('--fade', String(1 - ease(p / 0.14)))
      el.style.setProperty('--ride', String(ease((p - 0.09) / 0.1) * (1 - ease((p - 0.77) / 0.06))))
      el.style.setProperty('--reveal', String(desktop ? ease((p - 0.8) / 0.18) : ease((p - 0.93) / 0.065)))
      el.style.setProperty('--progress', String(p))
      if (el.dataset.line !== legs[leg].line) el.dataset.line = legs[leg].line
      el.classList.toggle('travelling', p > 0.09)
      el.classList.toggle('departed', p > 0.12)
      if (desktop) {
        planner.style.setProperty('--arrival', String(ease((p - 0.85) / 0.14)))
        panel.style.translate = `${-100 * (1 - out)}% 0`
      } else {
        panel.style.translate = ''
        const head = ease((p - 0.78) / 0.155),
          tail = ease((p - 0.82) / 0.155)
        threads.forEach((path) => {
          path.style.opacity = String(ease((p - 0.77) / 0.04) * (1 - ease((p - 0.97) / 0.025)))
          path.style.strokeDasharray = `${Math.max(0, head - tail)} 1`
          path.style.strokeDashoffset = String(-tail)
        })
      }
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(paint)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(stage)
    observer.observe(panel)
    observer.observe(planner)
    const layout = matchMedia('(max-width: 900px)')
    layout.addEventListener('change', measure)
    reduced.addEventListener('change', measure)
    measure()
    scroller.addEventListener('scroll', schedule)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      layout.removeEventListener('change', measure)
      reduced.removeEventListener('change', measure)
      el.removeEventListener('wheel', wheel)
      scroller.removeEventListener('scroll', schedule)
      panel.style.translate = ''
      planner.style.removeProperty('--arrival')
    }
  }, [enter, h, portrait, w, x, y])

  return (
    <div
      className={`opening${skipping ? ' opening--skipping' : ''}`}
      role="region"
      aria-label="Delhi Metro introduction"
      inert={skipping}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && event.animationName === 'opening-skip') finishSkip()
      }}
    >
      <header className="opening-header">
        <div className="opening-brand">
          <img src={logoUrl} width="28" height="29" alt="" />
          Delhi Metro
        </div>
        <div className="opening-tools">
          <button
            className="opening-theme"
            onClick={toggleTheme}
            aria-label={dark ? 'Light mode' : 'Dark mode'}
          >
            {dark ? <SunIcon size={20} /> : <MoonIcon size={20} />}
          </button>
          <button
            className="opening-go"
            onClick={skip}
            onPointerUp={(event) => {
              // Mobile browsers can suppress click when a tap stops momentum scrolling.
              if (event.pointerType === 'touch' && event.isPrimary) skip()
            }}
          >
            Find Route <ArrowRightIcon size={19} />
          </button>
        </div>
      </header>
      <div className="opening-scroll" ref={root} tabIndex={0} aria-label="Explore the route">
        <div className="opening-frame">
          <svg className="opening-stage" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
            <g className="journey-camera">
              <Poster portrait={portrait} />
              <g transform={`translate(${x} ${y})`}>
                <Track portrait={portrait} />
              </g>
            </g>
            {['magenta', 'violet'].map((color) => (
              <path
                key={color}
                className="thread"
                fill="none"
                stroke={`var(--line-${color})`}
                strokeWidth="6"
                strokeLinecap="round"
                pathLength="1"
              />
            ))}
          </svg>
          <footer className="opening-footer">
            <button
              onClick={() =>
                root.current?.scrollBy({
                  top: innerHeight * 0.7,
                  behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
                })
              }
            >
              <span>
                <ArrowRightIcon size={17} />
              </span>{' '}
              Scroll to explore
            </button>
            <div className="opening-stats">
              {METRO_NETWORK.stations.length} stations <i /> 11 lines
            </div>
          </footer>
          <div className="ride-caption" aria-hidden="true">
            {legs.map((l, i) => (
              <div key={l.line} data-leg={l.line}>
                <span style={{ backgroundColor: `var(--line-${l.line})` }} />0{i + 1} / 03 &nbsp; {l.line}{' '}
                line
                <strong>
                  {stops[i].name} → {stops[i + 1].name}
                </strong>
              </div>
            ))}
          </div>
          <div className="ride-progress" />
        </div>
      </div>
    </div>
  )
}
