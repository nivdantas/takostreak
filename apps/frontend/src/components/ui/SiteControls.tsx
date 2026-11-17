import { useEffect, useState, useSyncExternalStore } from 'react'
import { isMuted, play, setMuted, subscribeMuted } from '@/lib/sound'

const icon = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  'aria-hidden': true,
} as const

type Theme = 'light' | 'dark'
const readTheme = (): Theme =>
  document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'

/** Sound and theme switches. Both choices are remembered on this device. */
export default function SiteControls() {
  const muted = useSyncExternalStore(subscribeMuted, isMuted, () => false)
  const [theme, setTheme] = useState<Theme>('light')
  useEffect(() => setTheme(readTheme()), [])

  const soundLabel = muted
    ? 'Turn on interface sounds'
    : 'Mute interface sounds'
  const themeLabel =
    theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
  return (
    <div className="site-controls">
      <button
        className="icon-button"
        type="button"
        data-sound="none"
        aria-label={soundLabel}
        aria-pressed={muted}
        title={soundLabel}
        onClick={() => {
          setMuted(!muted)
          if (muted) play('hello', { throttleMs: 0 })
        }}
      >
        <svg {...icon}>
          <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5Z" />
          {muted ? (
            <path d="m16 9.5 5 5m0-5-5 5" />
          ) : (
            <path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />
          )}
        </svg>
      </button>
      <button
        className="icon-button"
        type="button"
        data-sound="ink"
        aria-label={themeLabel}
        title={themeLabel}
        onClick={() => {
          const next: Theme = theme === 'dark' ? 'light' : 'dark'
          document.documentElement.dataset.theme = next
          setTheme(next)
          try {
            localStorage.setItem('tako-theme', next)
          } catch {
            /* The choice still applies to this visit. */
          }
        }}
      >
        <svg {...icon}>
          {theme === 'dark' ? (
            <>
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
            </>
          ) : (
            <path d="M20 15.4A8.5 8.5 0 0 1 8.6 4a8.5 8.5 0 1 0 11.4 11.4Z" />
          )}
        </svg>
      </button>
    </div>
  )
}
