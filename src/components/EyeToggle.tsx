import { useState } from 'react'
import { setValuesHidden, valuesHidden } from '../lib/format'
import { useApp } from '../store'

export function EyeToggle() {
  const { bump } = useApp()
  const [hidden, setHidden] = useState(valuesHidden())
  return (
    <button
      type="button"
      className="eye-toggle"
      onClick={() => { const next = !hidden; setValuesHidden(next); setHidden(next); bump() }}
      aria-label={hidden ? 'Mostrar valores' : 'Ocultar valores'}
      aria-pressed={hidden}
      title={hidden ? 'Mostrar valores' : 'Ocultar valores'}
    >
      {hidden ? (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" /><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" /><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" /><line x1="2" x2="22" y1="2" y2="22" /></svg>
      ) : (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></svg>
      )}
    </button>
  )
}
