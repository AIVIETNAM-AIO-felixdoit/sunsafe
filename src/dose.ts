// SODIS dose model.
// Eawag/SANDEC guidance: water in a clear PET bottle is safe after 6 h of sun at
// >= 500 W/m2 total solar irradiance, i.e. a cumulative dose of about 3 kWh/m2.
// We turn that fixed rule into a running sum over the hourly forecast.

export const TARGET_WH = 3000 // Wh/m2, = 500 W/m2 x 6 h
export const HOT_WATER_C = 50 // above ~50 C water, Eawag notes 1 h is enough
export const MAX_HOURS = 48 // SODIS guidance: after 2 days, give up / use another method

export interface HourPoint {
  time: string // ISO local time
  ghi: number // W/m2, mean over the preceding hour (Open-Meteo shortwave_radiation)
  uv: number
  cloud: number
  temp: number
}

export interface DoseResult {
  safeAt: string | null // ISO local time with minutes
  hoursNeeded: number | null
  cumulative: number[] // Wh/m2 after each hour, from start
  doseReached: number // Wh/m2 at the end of the window
  ruleOf6Dose: number // what the fixed "6 hours" rule would actually deliver
  ruleOf6Safe: boolean
}

export function computeDose(hours: HourPoint[], startIndex: number): DoseResult {
  const cumulative: number[] = []
  let sum = 0
  let safeAt: string | null = null
  let hoursNeeded: number | null = null
  const end = Math.min(hours.length, startIndex + MAX_HOURS)
  for (let i = startIndex; i < end; i++) {
    const h = hours[i]
    const before = sum
    sum += Math.max(0, h.ghi) // 1 hour x W/m2 = Wh/m2
    cumulative.push(sum)
    if (safeAt === null && sum >= TARGET_WH) {
      // linear interpolation inside the hour
      const frac = h.ghi > 0 ? (TARGET_WH - before) / h.ghi : 1
      const t = new Date(h.time)
      // Open-Meteo values describe the hour ending at h.time
      t.setMinutes(t.getMinutes() - 60 + Math.round(frac * 60))
      safeAt = toLocalIso(t)
      hoursNeeded = i - startIndex + frac
    }
  }
  const six = hours.slice(startIndex, startIndex + 6).reduce((a, h) => a + Math.max(0, h.ghi), 0)
  return { safeAt, hoursNeeded, cumulative, doseReached: sum, ruleOf6Dose: six, ruleOf6Safe: six >= TARGET_WH }
}

export function toLocalIso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

// Index of the first hour whose interval starts at or after `fromIso`.
export function startIndexFor(hours: HourPoint[], fromIso: string): number {
  const from = new Date(fromIso).getTime()
  const i = hours.findIndex((h) => new Date(h.time).getTime() - 3600_000 >= from)
  return i === -1 ? hours.length : i
}

export async function fetchForecast(lat: number, lon: number): Promise<{ hours: HourPoint[]; tz: string; now: string }> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}` +
    `&hourly=shortwave_radiation,uv_index,cloud_cover,temperature_2m&current=temperature_2m` +
    `&timezone=auto&past_days=1&forecast_days=3`
  const r = await fetch(url)
  if (!r.ok) throw new Error(`Open-Meteo ${r.status}`)
  const j = await r.json()
  const H = j.hourly
  const hours: HourPoint[] = H.time.map((t: string, i: number) => ({
    time: t,
    ghi: H.shortwave_radiation[i] ?? 0,
    uv: H.uv_index[i] ?? 0,
    cloud: H.cloud_cover[i] ?? 0,
    temp: H.temperature_2m[i] ?? 0,
  }))
  return { hours, tz: j.timezone, now: j.current.time }
}
