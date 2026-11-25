import { useToasts } from '@/lib/store'

export default function Toasts() {
  const toasts = useToasts()
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((item) => (
        <p key={item.id} className="toast" data-tone={item.tone}>
          <span aria-hidden="true">{item.tone === 'error' ? '!' : '✓'}</span>
          {item.text}
        </p>
      ))}
    </div>
  )
}
