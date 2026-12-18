import { describe, it, expect } from 'vitest'
import { computeDose, startIndexFor, TARGET_WH, type HourPoint } from './dose'

const mk = (ghis: number[]): HourPoint[] =>
  ghis.map((g, i) => ({ time: `2026-06-01T${String(i + 1).padStart(2, '0')}:00`, ghi: g, uv: 0, cloud: 0, temp: 30 }))

describe('computeDose', () => {
  it('clear sky at 500 W/m2 needs exactly 6 hours', () => {
    const r = computeDose(mk(Array(12).fill(500)), 0)
    expect(r.hoursNeeded).toBeCloseTo(6)
    expect(r.safeAt).toBe('2026-06-01T06:00')
    expect(r.ruleOf6Safe).toBe(true)
  })

  it('strong tropical sun at 800 W/m2 is faster than the 6 h rule', () => {
    const r = computeDose(mk(Array(12).fill(800)), 0)
    expect(r.hoursNeeded).toBeCloseTo(3.75)
  })

  it('overcast day: the 6 h rule says safe, the dose model says not yet', () => {
    const r = computeDose(mk(Array(12).fill(200)), 0)
    expect(r.ruleOf6Safe).toBe(false)
    expect(r.ruleOf6Dose).toBe(1200)
    expect(r.safeAt).toBeNull()
  })

  it('night hours add no dose', () => {
    const r = computeDose(mk([0, 0, 0, 1000, 1000, 1000, 1000]), 0)
    expect(r.hoursNeeded).toBeCloseTo(6)
    expect(r.doseReached).toBe(4000)
  })

  it('target is 3 kWh/m2', () => {
    expect(TARGET_WH).toBe(3000)
  })

  it('startIndexFor picks the first full hour after the start time', () => {
    const h = mk(Array(5).fill(1))
    expect(startIndexFor(h, '2026-06-01T01:30')).toBe(2)
  })
})
