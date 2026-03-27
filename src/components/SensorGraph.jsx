import React, { useEffect, useMemo, useState } from 'react'
import { db } from '../lib/firebase'
import { ref, onValue, query, orderByChild, limitToLast, get } from 'firebase/database'

const DEVICE_ID = 'esp32-01'
const ONLINE_WINDOW_MS = 3500
const DUMMY_POINT_COUNT = 300

function normalizeReadings(snap) {
  const arr = []
  snap.forEach((child) => {
    const v = child.val()
    if (v && typeof v.moisture === 'number' && typeof v.status === 'string' && typeof v.ts === 'number') {
      arr.push({ ts: v.ts, moisture: v.moisture, status: v.status })
    }
  })
  arr.sort((a, b) => a.ts - b.ts)
  return arr
}

function buildDummyReadings(count = DUMMY_POINT_COUNT) {
  const now = Date.now()
  const stepMs = 60 * 1000
  return Array.from({ length: count }, (_, i) => {
    const phase = i / 8
    const ripple = ((i * 137) % 700) - 350
    const moisture = Math.max(0, Math.min(4092, Math.round(
      2050 + (Math.sin(phase) * 980) + (Math.cos(phase / 2.7) * 620) + ripple
    )))
    const status = moisture >= 3000 ? 'dry' : moisture <= 700 ? 'no_probe' : 'moist'
    return {
      ts: now - ((count - 1 - i) * stepMs),
      moisture,
      status,
    }
  })
}

function mapPoints(points, w, h, pads, minVal = 1000, maxVal = 4100) {
  if (!points.length) return { path: '', xy: [] }
  const { left: padLeft, top: padTop, right: padRight, bottom: padBottom } = pads
  const n = points.length
  const innerW = Math.max(1, w - padLeft - padRight)
  const innerH = Math.max(1, h - padTop - padBottom)
  // Place the last point at 80% of the drawable width (leave 20% to the right)
  const effectiveW = innerW * 0.8
  const step = n > 1 ? effectiveW / (n - 1) : effectiveW
  const clamp = (v) => Math.max(minVal, Math.min(maxVal, v))
  const xy = points.map((p, i) => {
    const x = padLeft + i * step
    const v = clamp(typeof p.moisture === 'number' ? p.moisture : minVal)
    const norm = (v - minVal) / (maxVal - minVal)
    const y = padTop + (1 - norm) * innerH
    return [x, y]
  })
  let d = `M ${xy[0][0]} ${xy[0][1]}`
  for (let i = 1; i < xy.length; i++) d += ` L ${xy[i][0]} ${xy[i][1]}`
  return { path: d, xy }
}

export default function SensorGraph() {
  const [firebaseReadings, setFirebaseReadings] = useState([])
  const [limit, setLimit] = useState('50') // '20' | '50' | '100' | '200' | 'lifetime'
  const [online, setOnline] = useState(false)
  const dummyReadings = useMemo(() => buildDummyReadings(), [])

  useEffect(() => {
    const baseRef = ref(db, `devices/${DEVICE_ID}/readings`)
    const isLifetime = limit === 'lifetime'
    const num = isLifetime ? null : (parseInt(limit, 10) || 50)
    const qRef = isLifetime
      ? query(baseRef, orderByChild('ts'))
      : query(baseRef, orderByChild('ts'), limitToLast(num))
    let active = true

    get(qRef)
      .then((snap) => {
        if (!active) return
        setFirebaseReadings(normalizeReadings(snap))
      })
      .catch(() => {})

    const unsub = onValue(qRef, (snap) => {
      if (!active) return
      setFirebaseReadings(normalizeReadings(snap))
    })
    return () => {
      active = false
      unsub()
    }
  }, [limit])

  useEffect(() => {
    let lastSeen = 0
    let serverOffset = 0

    const updateOnlineState = () => {
      const serverNow = Date.now() + serverOffset
      setOnline((serverNow - lastSeen) < ONLINE_WINDOW_MS)
    }

    const unsubOffset = onValue(ref(db, '.info/serverTimeOffset'), (snap) => {
      const value = snap.val()
      if (typeof value === 'number') serverOffset = value
      updateOnlineState()
    })

    const latestRef = query(ref(db, `devices/${DEVICE_ID}/readings`), orderByChild('ts'), limitToLast(1))
    const unsubLatest = onValue(latestRef, (snap) => {
      let value = null
      snap.forEach((child) => { value = child.val() })
      const ts = value && typeof value.ts === 'number' ? value.ts : 0
      lastSeen = ts
      updateOnlineState()
    })

    const interval = setInterval(updateOnlineState, 1000)

    return () => {
      clearInterval(interval)
      unsubLatest()
      unsubOffset()
    }
  }, [])

  const readings = useMemo(() => {
    if (online) return firebaseReadings
    if (limit === 'lifetime') return dummyReadings
    const num = parseInt(limit, 10) || 50
    return dummyReadings.slice(-num)
  }, [dummyReadings, firebaseReadings, limit, online])

  // Use a viewBox to ensure full-width rendering without measuring
  const w = 1000 // viewBox width units
  const h = 292  // further reduced ~10% height
  // Increase top padding to ensure top Y-axis labels are fully visible
  const padLeft = 44, padTop = 40, padRight = 44, padBottom = 44
  const pads = { left: padLeft, top: padTop, right: padRight, bottom: padBottom }
  // Map points using dynamic bounds

  // Axis bounds equal to data min/max (no extra above-max grid)
  const { axisMin, axisMax } = useMemo(() => {
    if (!readings.length) return { axisMin: 1000, axisMax: 4100 }
    let minV = Infinity, maxV = -Infinity
    for (const r of readings) {
      const m = typeof r.moisture === 'number' ? r.moisture : null
      if (m !== null) { if (m < minV) minV = m; if (m > maxV) maxV = m }
    }
    if (!isFinite(minV) || !isFinite(maxV)) return { axisMin: 1000, axisMax: 4100 }
    if (minV === maxV) {
      minV = Math.max(0, minV - 100)
      maxV = Math.min(4095, maxV + 100)
    }
    return { axisMin: Math.max(0, minV), axisMax: Math.min(4095, maxV) }
  }, [readings])

  // Plot bounds: add 5% headroom at top and bottom so min/max dots are fully visible
  const dataRange = Math.max(1, axisMax - axisMin)
  const plotRange = dataRange / 0.90 // 90% of plot used for data, 5% top + 5% bottom margins
  const plotMin = axisMin - 0.05 * plotRange
  const plotMax = axisMin + 0.95 * plotRange

  const mapped = useMemo(() => mapPoints(readings, w, h, pads, plotMin, plotMax), [readings, w, h, pads, plotMin, plotMax])
  const { path, xy } = mapped;
  const innerW = Math.max(1, w - padLeft - padRight)
  const innerH = Math.max(1, h - padTop - padBottom)
  const effectiveW = innerW * 0.8
  const isLifetime = limit === 'lifetime'

  // X-axis grid and tick generation (within the 80% data region)
  const numXGrid = 16
  const dx = effectiveW / numXGrid
  const minLabelDx = isLifetime ? 140 : 90 // widen spacing for lifetime to avoid overlaps
  const labelEvery = Math.max(1, Math.ceil(minLabelDx / dx))
  const xGrid = Array.from({ length: numXGrid + 1 }, (_, i) => {
    const frac = numXGrid === 0 ? 0 : i / numXGrid
    const x = padLeft + frac * effectiveW
    const idx = readings.length > 1 ? Math.round(frac * (readings.length - 1)) : 0
    const ts = readings[idx]?.ts
    let label = ''
    if (typeof ts === 'number') {
      const d = new Date(ts)
      label = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    }
    const showLabel = (i % labelEvery === 0) || (i === numXGrid)
    return { x, idx, label, showLabel, i }
  })

  // Y-axis ticks (dynamic nice ticks)
  function niceNum(x, round) {
    const exp = Math.floor(Math.log10(x))
    const f = x / Math.pow(10, exp)
    let nf
    if (round) {
      if (f < 1.5) nf = 1
      else if (f < 3) nf = 2
      else if (f < 7) nf = 5
      else nf = 10
    } else {
      if (f <= 1) nf = 1
      else if (f <= 2) nf = 2
      else if (f <= 5) nf = 5
      else nf = 10
    }
    return nf * Math.pow(10, exp)
  }

  const yTicksMajor = useMemo(() => {
    const approx = 6
    const range = Math.max(1, axisMax - axisMin)
    const step = niceNum(range / (approx - 1), true)
    const vals = []
    // Always include axisMin and axisMax
    vals.push(Math.round(axisMin))
    let v = Math.ceil(axisMin / step) * step
    for (; v < axisMax; v += step) vals.push(Math.round(v))
    if (vals[vals.length - 1] !== Math.round(axisMax)) vals.push(Math.round(axisMax))
    return Array.from(new Set(vals))
  }, [axisMin, axisMax])

  const yTicksMinor = useMemo(() => {
    const vals = []
    for (let i = 1; i < yTicksMajor.length; i++) {
      const mid = Math.round((yTicksMajor[i - 1] + yTicksMajor[i]) / 2)
      if (!yTicksMajor.includes(mid)) vals.push(mid)
    }
    return vals
  }, [yTicksMajor])

  const yMajor = yTicksMajor.map((v) => {
    const norm = (v - plotMin) / (plotMax - plotMin)
    const y = padTop + (1 - norm) * innerH
    return { v, y }
  })
  const yMinor = yTicksMinor.map((v) => {
    const norm = (v - plotMin) / (plotMax - plotMin)
    const y = padTop + (1 - norm) * innerH
    return { v, y }
  })

  // Axis text styling via CSS variables for theme support
  const axisTextFill = 'var(--chart-axis-fill)'
  const axisTextStroke = 'var(--chart-axis-stroke)'

  const lineWidth = 1.5 // thinner line for better readability
  const dotR = 1.4 // further reduced dot radius

  // Color mapping by status
  const statusColor = (s) => (s === 'dry' ? '#ef4444' : s === 'no_probe' ? '#f59e0b' : '#22c55e')

  // Build colored line segments between consecutive points using the status of the destination point
  const segments = useMemo(() => {
    const segs = []
    if (xy.length < 2) return segs
    for (let i = 1; i < xy.length; i++) {
      const [x1, y1] = xy[i - 1]
      const [x2, y2] = xy[i]
      const color = statusColor(readings[i]?.status)
      segs.push({ x1, y1, x2, y2, color })
    }
    return segs
  }, [xy, readings])

  const titleText = isLifetime ? 'Sensor Graph (Lifetime)' : `Sensor Graph (Last ${limit})`

  return (
    <section className="card" aria-label="Sensor graph">
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0 }}>{titleText}</h2>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--muted)' }}>
          <span>Points</span>
          <select
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
            style={{
              background: 'var(--panel-alt)',
              color: 'var(--text)',
              border: '1px solid var(--border)',
              borderRadius: 6,
              padding: '6px 8px'
            }}
            aria-label="Number of points"
          >
            <option value="20">20</option>
            <option value="50">50</option>
            <option value="100">100</option>
            <option value="200">200</option>
            <option value="lifetime">Lifetime</option>
          </select>
        </label>
      </div>
      {readings.length === 0 ? (
        <p className="muted">No data yet...</p>
      ) : (
        <div style={{ width: '100%' }}>
          <svg
            viewBox={`0 0 ${w} ${h}`}
            width="100%"
            height={h}
            preserveAspectRatio="none"
            role="img"
            aria-label="Soil moisture over time"
          >
            <defs>
              <clipPath id={`clip-plot-${DEVICE_ID}`}>
                <rect x={padLeft} y={padTop} width={innerW} height={innerH} />
              </clipPath>
            </defs>
            <rect x="0" y="0" width={w} height={h} fill="transparent" />
            {/* Y-axis grid and labels */}
            <g>
              {/* axis line */}
              <line x1={padLeft} y1={padTop} x2={padLeft} y2={h - padBottom} stroke="var(--grid-major)" strokeWidth="1.2" />
              {/* minor horizontals */}
              {yMinor.map(({ v, y }) => (
                <line key={`y-min-${v}`} x1={padLeft} y1={y} x2={w - padRight} y2={y} stroke="var(--grid-major)" strokeWidth="1" strokeOpacity="0.25" />
              ))}
              {/* major horizontals + labels */}
              {yMajor.map(({ v, y }) => (
                <g key={`y-maj-${v}`}>
                  <line x1={padLeft} y1={y} x2={w - padRight} y2={y} stroke="var(--grid-major)" strokeWidth="1" />
                  <line x1={padLeft - 6} y1={y} x2={padLeft} y2={y} stroke="var(--grid-major)" strokeWidth="1.5" />
                  <text x={padLeft - 8} y={y + 4} textAnchor="end" fontSize="11" fill={axisTextFill} stroke={axisTextStroke} strokeWidth={0.6} style={{ paintOrder: 'stroke' }}>{v}</text>
                </g>
              ))}
              {/* top bound line (dynamic) */}
              <line x1={padLeft} y1={padTop} x2={w - padRight} y2={padTop} stroke="var(--grid-major)" strokeWidth="1" />
            </g>
            {/* X-axis grid and time labels (within 80% region) */}
            <g>
              {xGrid.map(({ x, label, showLabel, i }) => (
                <g key={`x-${i}`}>
                  <line x1={x} y1={padTop} x2={x} y2={h - padBottom} stroke="var(--grid-minor)" strokeWidth="1" strokeOpacity="0.45" />
                  {showLabel && (
                    <text x={x} y={h - padBottom + 16} textAnchor="middle" fontSize="11" fill={axisTextFill} stroke={axisTextStroke} strokeWidth={0.6} style={{ paintOrder: 'stroke' }}>{label}</text>
                  )}
                </g>
              ))}
            </g>
            {/* data path as colored segments */}
            <g fill="none" strokeLinecap="round" clipPath={`url(#clip-plot-${DEVICE_ID})`}>
              {segments.map((s, i) => (
                <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={s.color} strokeWidth={lineWidth} />
              ))}
            </g>
            {/* data points */}
            <g clipPath={`url(#clip-plot-${DEVICE_ID})`}>
              {xy.map(([x, y], idx) => (
                <circle key={idx} cx={x} cy={y} r={dotR} fill={statusColor(readings[idx]?.status)} stroke="var(--chart-dot-stroke)" strokeWidth="1" />
              ))}
            </g>
          </svg>
        </div>
      )}
    </section>
  )
}
