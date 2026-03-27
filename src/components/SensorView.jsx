import React, { useEffect, useState } from 'react'
import { db } from '../lib/firebase'
import { ref, onValue, query, orderByChild, limitToLast } from 'firebase/database'

const DEVICE_ID = 'esp32-01' // must match the device ID used by ESP32

export default function SensorView() {
  // Initialize from localStorage to keep last known reading as default
  const [latest, setLatest] = useState(() => {
    try {
      const s = localStorage.getItem('latestReading')
      if (s) {
        const v = JSON.parse(s)
        if (v && typeof v.moisture === 'number' && typeof v.status === 'string') return v
      }
    } catch (_) {}
    return null
  })

  useEffect(() => {
    // Listen to last reading (atomic JSON written by firmware) for dynamic updates
    const q = query(ref(db, `devices/${DEVICE_ID}/readings`), orderByChild('ts'), limitToLast(1))
    const unsubscribe = onValue(q, (snap) => {
      let v = null
      snap.forEach((child) => { v = child.val() })
      if (v && typeof v.moisture === 'number' && typeof v.status === 'string' && typeof v.ts === 'number') {
        setLatest(v)
        try { localStorage.setItem('latestReading', JSON.stringify(v)) } catch (_) {}
      }
    })
    return () => unsubscribe()
  }, [])

  // Calibration removed per request; display actual data only

  if (!latest) {
    return (
      <section className="card compact smaller">
        <h2>Soil Moisture Sensor</h2>
        <p className="muted">Waiting for data...</p>
      </section>
    )
  }

  const { moisture, status, ts } = latest
  const when = ts ? new Date(ts).toLocaleString() : ''
  const bg = status === 'dry' ? '#c20000ff' : status === 'no_probe' ? '#bbbe00ff' : '#2fc401ff'
  const pct = Math.max(0, Math.min(100, Math.round((moisture / 4095) * 100)))

  return (
    <section className="card compact smaller">
      <h2>Soil Moisture Sensor</h2>
      <div style={{
        background: bg,
        color: '#ffffff',
        border: '1px solid var(--border)',
        borderRadius: 10,
        padding: 9,
        display: 'grid',
        gridTemplateColumns: '160px 1fr',
        gap: 8
      }}>
        <div className="muted" style={{ color: '#ffffff' }}>Moisture (0-4095)</div>
        <div style={{ color: '#ffffff' }}>{moisture}</div>
        <div className="muted" style={{ color: '#ffffff' }}>Status</div>
        <div style={{ color: '#ffffff' }}>{status} ({pct}%)</div>
        <div className="muted" style={{ color: '#ffffff' }}>Updated</div>
        <div style={{ color: '#ffffff' }}>{when}</div>
      </div>
    </section>
  )
}
