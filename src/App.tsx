import { useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import { computeDose, fetchForecast, startIndexFor, toLocalIso, TARGET_WH, MAX_HOURS, type HourPoint } from './dose'

const PLACES = [
  { name: 'Hanoi', lat: 21.028, lon: 105.854 },
  { name: 'Nairobi', lat: -1.286, lon: 36.817 },
  { name: 'Dhaka', lat: 23.81, lon: 90.412 },
  { name: 'Lima', lat: -12.046, lon: -77.043 },
  { name: 'Port-au-Prince', lat: 18.594, lon: -72.307 },
  { name: 'Kampala', lat: 0.347, lon: 32.582 },
]

type Water = 'clear' | 'hazy' | 'muddy'

const fmtTime = (iso: string) => iso.slice(11, 16)
const fmtDay = (iso: string, nowIso: string) => {
  const d = iso.slice(0, 10)
  const n = new Date(nowIso.slice(0, 10))
  const t = new Date(n); t.setDate(n.getDate() + 1)
  if (d === nowIso.slice(0, 10)) return 'today'
  if (d === toLocalIso(t).slice(0, 10)) return 'tomorrow'
  return new Date(d).toLocaleDateString('en', { weekday: 'long' })
}

export default function App() {
  const mapEl = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const markerRef = useRef<maplibregl.Marker | null>(null)
  const [loc, setLoc] = useState(() => {
    const q = new URLSearchParams(location.search).get('p')
    return PLACES.find((p) => p.name.toLowerCase() === q?.toLowerCase()) ?? PLACES[0]
  })
  const [data, setData] = useState<{ hours: HourPoint[]; now: string; tz: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [startIso, setStartIso] = useState<string | null>(null)
  const [water, setWater] = useState<Water>('clear')
  const [play, setPlay] = useState(0)

  // map
  useEffect(() => {
    if (!mapEl.current || mapRef.current) return
    const map = new maplibregl.Map({
      container: mapEl.current,
      style: 'https://tiles.openfreemap.org/styles/positron',
      center: [60, 10],
      zoom: 1.4,
      attributionControl: { compact: true },
    })
    map.on('click', (e: maplibregl.MapMouseEvent) => setLoc({ name: `${e.lngLat.lat.toFixed(2)}, ${e.lngLat.lng.toFixed(2)}`, lat: e.lngLat.lat, lon: e.lngLat.lng }))
    mapRef.current = map
    return () => { map.remove(); mapRef.current = null }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (!markerRef.current) {
      const el = document.createElement('div')
      el.className = 'w-5 h-5 rounded-full bg-amber-400 ring-4 ring-amber-300/40 shadow-lg'
      markerRef.current = new maplibregl.Marker({ element: el })
    }
    markerRef.current.setLngLat([loc.lon, loc.lat]).addTo(map)
    map.flyTo({ center: [loc.lon, loc.lat], zoom: Math.max(map.getZoom(), 3.5), speed: 1.2 })
  }, [loc])

  // forecast
  useEffect(() => {
    let off = false
    setLoading(true); setErr(null)
    fetchForecast(loc.lat, loc.lon)
      .then((d) => {
        if (off) return
        setData(d)
        // default start: now if the sun is up, else 7:00 next morning
        const now = new Date(d.now)
        const h = now.getHours()
        let s = new Date(now)
        // SODIS works best when bottles go out in the morning
        if (h >= 10 || h < 7) { if (h >= 10) s.setDate(s.getDate() + 1); s.setHours(7, 0, 0, 0) }
        else { s.setMinutes(0, 0, 0) }
        setStartIso(toLocalIso(s))
      })
      .catch((e) => !off && setErr(String(e.message || e)))
      .finally(() => !off && setLoading(false))
    return () => { off = true }
  }, [loc])

  const startIdx = useMemo(() => (data && startIso ? startIndexFor(data.hours, startIso) : 0), [data, startIso])
  const result = useMemo(() => (data ? computeDose(data.hours, startIdx) : null), [data, startIdx])
  const window = useMemo(() => (data ? data.hours.slice(startIdx, startIdx + MAX_HOURS) : []), [data, startIdx])
  const showHours = Math.min(window.length, result?.hoursNeeded ? Math.max(12, Math.ceil(result.hoursNeeded) + 3) : 36)

  // playback animation: the bottle fills hour by hour
  useEffect(() => {
    if (!result) return
    const target = result.hoursNeeded ? Math.ceil(result.hoursNeeded) : showHours
    setPlay(0)
    let raf = 0
    const t0 = performance.now()
    const dur = 2600
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / dur)
      const e = 1 - Math.pow(1 - k, 3)
      setPlay(e * target)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [result, showHours])

  const playIdx = Math.min(Math.floor(play), Math.max(0, (result?.cumulative.length ?? 1) - 1))
  const doseNow = result ? (play <= 0 ? 0 : result.cumulative[playIdx] ?? 0) : 0
  const pct = Math.min(1, doseNow / TARGET_WH)

  const startOptions = useMemo(() => {
    if (!data) return []
    const now = new Date(data.now); now.setMinutes(0, 0, 0)
    return Array.from({ length: 30 }, (_, i) => { const d = new Date(now); d.setHours(now.getHours() + i); return toLocalIso(d) })
      .filter((iso) => { const h = +iso.slice(11, 13); return h >= 5 && h <= 17 })
  }, [data])

  const muddy = water === 'muddy'
  const maxG = Math.max(800, ...window.slice(0, showHours).map((h) => h.ghi))

  return (
    <div className="min-h-full bg-[radial-gradient(ellipse_at_top,#14425a_0%,#0b1d2a_60%)]">
      <header className="max-w-7xl mx-auto px-6 pt-8 pb-4 flex flex-wrap items-end justify-between gap-4">
        <div className="rise">
          <div className="flex items-center gap-3">
            <SunMark />
            <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight">SunSafe</h1>
          </div>
          <p className="mt-2 text-sky-100/80 max-w-xl">
            Sunlight can make bottled water safe to drink. SunSafe reads the solar forecast where you live and tells you
            the exact time your bottle has had enough.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 rise" style={{ animationDelay: '.1s' }}>
          {PLACES.map((p) => (
            <button key={p.name} onClick={() => setLoc(p)}
              className={`px-3 py-1.5 rounded-full text-sm border transition ${loc.name === p.name ? 'bg-amber-400 text-slate-900 border-amber-400' : 'border-sky-200/25 hover:border-amber-300 hover:text-amber-200'}`}>
              {p.name}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 pb-10 grid lg:grid-cols-[1.1fr_1fr] gap-6">
        {/* left */}
        <section className="space-y-6">
          <div className="relative rounded-2xl overflow-hidden ring-1 ring-white/10 h-[340px] md:h-[400px]">
            <div ref={mapEl} style={{ position: 'absolute', inset: 0 }} />
            <div className="absolute left-3 top-3 bg-slate-900/80 backdrop-blur px-3 py-1.5 rounded-lg text-sm pointer-events-none">
              Click anywhere on the map to pick a place
            </div>
          </div>

          <div className="rounded-2xl bg-white/5 ring-1 ring-white/10 p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-xl">Solar dose, hour by hour</h2>
              <span className="text-xs text-sky-100/60">Open-Meteo forecast · {data?.tz ?? '…'}</span>
            </div>
            <Chart hours={window.slice(0, showHours)} cumulative={result?.cumulative.slice(0, showHours) ?? []} maxG={maxG} play={play} />
            <div className="mt-2 flex gap-4 text-xs text-sky-100/70">
              <span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded-sm bg-amber-400/80 inline-block" />sunlight that hour (W/m²)</span>
              <span className="flex items-center gap-1.5"><i className="w-4 h-0.5 bg-sky-300 inline-block" />dose so far</span>
              <span className="flex items-center gap-1.5"><i className="w-4 border-t border-dashed border-emerald-300 inline-block" />3 kWh/m² safe line</span>
            </div>
          </div>
        </section>

        {/* right */}
        <section className="space-y-6">
          <div className="rounded-2xl bg-white/5 ring-1 ring-white/10 p-5 grid grid-cols-[120px_1fr] gap-6 items-center">
            <Bottle pct={muddy ? 0 : pct} done={!muddy && pct >= 1} />
            <div>
              <div className="text-sm text-sky-100/70">{loc.name}</div>
              {loading && <div className="mt-2 text-lg animate-pulse">Reading the sky…</div>}
              {err && <div className="mt-2 text-rose-300">Could not load forecast: {err}</div>}
              {!loading && !err && result && data && (
                muddy ? (
                  <div className="rise">
                    <div className="font-display text-3xl text-rose-300">Filter first</div>
                    <p className="mt-2 text-sm text-sky-100/80">Muddy water blocks the light. Let it settle or pour it through cloth until you can read text through the bottle, then try again.</p>
                  </div>
                ) : result.safeAt ? (
                  <div className="rise" key={result.safeAt}>
                    <div className="text-sm uppercase tracking-widest text-emerald-300">Safe to drink at</div>
                    <div className="font-display text-5xl md:text-6xl font-semibold tabular-nums">{fmtTime(result.safeAt)}</div>
                    <div className="text-lg text-sky-100/90">{fmtDay(result.safeAt, data.now)} · after {result.hoursNeeded!.toFixed(1)} h in the sun</div>
                  </div>
                ) : (
                  <div className="rise">
                    <div className="font-display text-3xl text-rose-300">Not enough sun</div>
                    <p className="mt-2 text-sm text-sky-100/80">The next {MAX_HOURS} h only deliver {(result.doseReached / 1000).toFixed(1)} of 3 kWh/m². Boil or chlorinate this batch instead.</p>
                  </div>
                )
              )}
              <div className="mt-3 h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div className="h-full bg-gradient-to-r from-sky-400 to-emerald-300" style={{ width: `${(muddy ? 0 : pct) * 100}%` }} />
              </div>
              <div className="mt-1 text-xs text-sky-100/60 tabular-nums">{(doseNow / 1000).toFixed(2)} / 3.00 kWh/m²</div>
            </div>
          </div>

          <div className="rounded-2xl bg-white/5 ring-1 ring-white/10 p-5 grid sm:grid-cols-2 gap-5">
            <label className="block">
              <span className="text-sm text-sky-100/70">Bottle goes out at</span>
              <select value={startIso ?? ''} onChange={(e) => setStartIso(e.target.value)}
                className="mt-1 w-full bg-slate-900/70 ring-1 ring-white/15 rounded-lg px-3 py-2">
                {startOptions.map((o) => (
                  <option key={o} value={o}>{data ? `${fmtTime(o)} ${fmtDay(o, data.now)}` : o}</option>
                ))}
              </select>
            </label>
            <div>
              <span className="text-sm text-sky-100/70">How does the water look?</span>
              <div className="mt-1 grid grid-cols-3 gap-1.5">
                {([['clear', 'Clear'], ['hazy', 'Slightly hazy'], ['muddy', 'Muddy']] as const).map(([k, l]) => (
                  <button key={k} onClick={() => setWater(k)}
                    className={`text-sm rounded-lg py-2 ring-1 transition ${water === k ? 'bg-sky-300 text-slate-900 ring-sky-300' : 'ring-white/15 hover:ring-sky-300'}`}>{l}</button>
                ))}
              </div>
            </div>
          </div>

          {result && !muddy && (
            <div className={`rounded-2xl p-5 ring-1 ${result.ruleOf6Safe ? 'bg-emerald-400/10 ring-emerald-300/30' : 'bg-rose-400/10 ring-rose-300/30'}`}>
              <h3 className="font-display text-lg">Fixed "6 hours in the sun" rule vs. today's real sky</h3>
              <p className="mt-1 text-sm text-sky-100/85">
                Six hours from your start time deliver <b className="tabular-nums">{(result.ruleOf6Dose / 1000).toFixed(2)} kWh/m²</b>,
                {' '}{Math.round((result.ruleOf6Dose / TARGET_WH) * 100)}% of the dose the guideline assumes.{' '}
                {result.ruleOf6Safe
                  ? result.hoursNeeded && result.hoursNeeded < 5.5
                    ? `Today the sun is strong: your water is ready ${(6 - result.hoursNeeded).toFixed(1)} h earlier.`
                    : 'Today the rule happens to hold.'
                  : 'Someone following the rule today would drink water that is not yet safe.'}
              </p>
            </div>
          )}

          <div className="rounded-2xl bg-white/5 ring-1 ring-white/10 p-5 text-sm text-sky-100/80 space-y-1.5">
            <h3 className="font-display text-lg text-white mb-1">Bottle checklist</h3>
            <p>Clear PET plastic bottle, 2 litres or less, label removed.</p>
            <p>Lay it flat on a sunny roof or a sheet of metal, away from shade.</p>
            {water === 'hazy' && <p className="text-amber-200">Slightly hazy water: use a smaller bottle (1 L) so light reaches the middle.</p>}
            <p>Drink straight from the bottle after the time above. Do not top it up with untreated water.</p>
          </div>
        </section>
      </main>

      <footer className="max-w-7xl mx-auto px-6 pb-8 text-xs text-sky-100/50">
        Model: cumulative global horizontal irradiance vs. the SODIS guideline of 6 h at ≥ 500 W/m² (≈ 3 kWh/m², Eawag/SANDEC). An estimate, not a lab test.
        Forecast: Open-Meteo. Map: OpenFreeMap / OpenStreetMap contributors.
      </footer>
    </div>
  )
}

function Chart({ hours, cumulative, maxG, play }: { hours: HourPoint[]; cumulative: number[]; maxG: number; play: number }) {
  const W = 640, Hh = 200, pad = 28
  if (!hours.length) return <div className="h-[200px]" />
  const bw = (W - pad) / hours.length
  const maxC = Math.max(TARGET_WH * 1.15, ...cumulative)
  const y = (c: number) => Hh - 18 - (c / maxC) * (Hh - 30)
  const yT = y(TARGET_WH)
  const vis = Math.min(cumulative.length, Math.max(1, Math.ceil(play)))
  const path = cumulative.slice(0, vis).map((c, i) => `${i ? 'L' : 'M'}${pad + bw * (i + 1)},${y(c)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${W} ${Hh}`} className="w-full mt-3">
      {hours.map((h, i) => {
        const bh = (h.ghi / maxG) * (Hh - 40)
        return (
          <g key={h.time}>
            <rect x={pad + bw * i + 1} y={Hh - 18 - bh} width={bw - 2} height={bh} rx={2}
              className={i < play ? 'fill-amber-400/85' : 'fill-amber-400/25'} />
            {(i % 3 === 0) && <text x={pad + bw * i} y={Hh - 4} className="fill-sky-100/50 text-[10px]">{h.time.slice(11, 13)}h</text>}
          </g>
        )
      })}
      <line x1={pad} x2={W} y1={yT} y2={yT} className="stroke-emerald-300" strokeDasharray="5 4" />
      <text x={pad + 4} y={yT - 5} className="fill-emerald-300 text-[10px]">safe: 3 kWh/m²</text>
      <path d={`M${pad},${y(0)} ` + path.replace(/^M/, 'L')} className="stroke-sky-300 fill-none" strokeWidth={2.5} />
    </svg>
  )
}

function Bottle({ pct, done }: { pct: number; done: boolean }) {
  const top = 40, bottom = 232
  const level = bottom - (bottom - top) * pct
  return (
    <svg viewBox="0 0 120 250" className="w-[120px] drop-shadow-[0_0_25px_rgba(56,189,248,.25)]">
      <defs>
        <clipPath id="b"><path d="M45 8h30v18c0 6 25 14 25 34v164a14 14 0 0 1-14 14H34a14 14 0 0 1-14-14V60c0-20 25-28 25-34z" /></clipPath>
        <linearGradient id="w" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={done ? '#6ee7b7' : '#7dd3fc'} />
          <stop offset="1" stopColor={done ? '#059669' : '#0369a1'} />
        </linearGradient>
      </defs>
      <g clipPath="url(#b)">
        <rect x="0" y="0" width="120" height="250" fill="#ffffff10" />
        <rect x="0" y={level} width="120" height="250" fill="url(#w)" style={{ transition: 'y .15s linear' }} />
        <path d={`M0 ${level} q15 -6 30 0 t30 0 t30 0 t30 0 v8 H0z`} fill="#ffffff40" />
      </g>
      <path d="M45 8h30v18c0 6 25 14 25 34v164a14 14 0 0 1-14 14H34a14 14 0 0 1-14-14V60c0-20 25-28 25-34z" fill="none" stroke="#e0f2fe" strokeOpacity=".6" strokeWidth="2" />
      <rect x="43" y="2" width="34" height="10" rx="3" fill="#fbbf24" />
      {done && <text x="60" y="140" textAnchor="middle" className="fill-white text-[28px] font-bold">✓</text>}
    </svg>
  )
}

function SunMark() {
  return (
    <svg viewBox="0 0 40 40" className="w-10 h-10">
      <circle cx="20" cy="20" r="8" fill="#fbbf24" />
      {Array.from({ length: 8 }, (_, i) => (
        <line key={i} x1="20" y1="4" x2="20" y2="9" stroke="#fbbf24" strokeWidth="2.5" strokeLinecap="round" transform={`rotate(${i * 45} 20 20)`} />
      ))}
    </svg>
  )
}

