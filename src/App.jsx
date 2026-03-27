import React, { useEffect, useRef, useState } from 'react'
import SensorView from './components/SensorView.jsx'
import WateringStats from './components/WateringStats.jsx'
import SensorGraph from './components/SensorGraph.jsx'
import EventDurations from './components/EventDurations.jsx'
import { db } from './lib/firebase'
import { ref, onValue, query, orderByChild, limitToLast } from 'firebase/database'

export default function App() {
  const [menuOpen, setMenuOpen] = useState(false)
  const profileRef = useRef(null)
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('theme')
      if (saved === 'light' || saved === 'dark') return saved
    } catch (_) {}
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark'
    return 'light'
  })

  useEffect(() => {
    function onDocClick(e) {
      if (!profileRef.current) return
      if (!profileRef.current.contains(e.target)) setMenuOpen(false)
    }
    document.addEventListener('click', onDocClick)
    return () => document.removeEventListener('click', onDocClick)
  }, [])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    try { localStorage.setItem('theme', theme) } catch (_) {}
  }, [theme])

  // Online indicator (realtime)
  const [online, setOnline] = useState(false)
  const lastSeenRef = useRef(0)
  const serverOffsetRef = useRef(0)
  useEffect(() => {
    const DEVICE_ID = 'esp32-01'
    const offRef = ref(db, '.info/serverTimeOffset')
    const unsubOff = onValue(offRef, (snap) => {
      const off = snap.val(); if (typeof off === 'number') serverOffsetRef.current = off
    })
    const q = query(ref(db, `devices/${DEVICE_ID}/readings`), orderByChild('ts'), limitToLast(1))
    const unsub = onValue(q, (snap) => {
      let v = null; snap.forEach((c) => { v = c.val() })
      const ts = v && typeof v.ts === 'number' ? v.ts : null
      if (ts) {
        lastSeenRef.current = ts
        const serverNow = Date.now() + serverOffsetRef.current
        setOnline(serverNow - ts < 3500)
      }
    })
    const interval = setInterval(() => {
      const serverNow = Date.now() + serverOffsetRef.current
      const ts = lastSeenRef.current || 0
      setOnline(serverNow - ts < 3500)
    }, 1000)
    return () => { clearInterval(interval); unsub(); unsubOff() }
  }, [])

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>Smart Moisture Alert <span className={online ? 'status-dot online' : 'status-dot offline'} aria-label={online ? 'Online' : 'Offline'} /></h1>
        <div className="header-right" ref={profileRef}>
          <button
            type="button"
            className="theme-toggle switch"
            role="switch"
            aria-checked={theme === 'dark'}
            aria-label="Toggle theme"
            title="Toggle theme"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          >
            <span className="switch-track" aria-hidden></span>
            <span className="switch-thumb" aria-hidden></span>
          </button>
          <button
            type="button"
            className="profile-button"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            title="User menu"
          >
            <span className="profile-avatar" aria-hidden>Me</span>
          </button>
          {menuOpen && (
            <div className="profile-menu" role="menu">
              <button role="menuitem" className="menu-item" onClick={() => setMenuOpen(false)}>Profile</button>
              <button role="menuitem" className="menu-item" onClick={() => setMenuOpen(false)}>Settings</button>
              <button role="menuitem" className="menu-item" onClick={() => setMenuOpen(false)}>Logout</button>
            </div>
          )}
        </div>
      </header>

      <main className="app-main" aria-label="Main content area">
        <div className="main-grid">
          <div style={{ gridColumn: '1 / -1' }}>
            <SensorGraph />
          </div>
          <SensorView />
          <EventDurations />
          <WateringStats />
        </div>
      </main>

      <footer className="app-footer">
        <small>Ac {new Date().getFullYear()}Test-project</small>
      </footer>
    </div>
  )
}

