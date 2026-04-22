// In dev: Vite proxy rewrites /api → localhost:8000, /ws → ws://localhost:8000
// In prod (Vercel): set VITE_API_URL and VITE_WS_URL to your backend host
export const API_BASE = import.meta.env.VITE_API_URL
  ? `${import.meta.env.VITE_API_URL}/api/v1`
  : '/api/v1'

export const WS_BASE = import.meta.env.VITE_WS_URL
  ? import.meta.env.VITE_WS_URL
  : `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}`
