import { useEffect, useState } from 'react'
import { units, type Measure, type Unit } from '../domain/schema'
import { meters } from '../domain/geometry'

export function NumberField({ label, value, onChange, min = 0, max = 10000, step = .01, placeholder }: {
  label: string; value: number | null; onChange: (value: number | null) => void;
  min?: number; max?: number; step?: number; placeholder?: string
}) {
  const [draft, setDraft] = useState(value === null ? '' : String(Number(value.toFixed(4))))
  useEffect(() => setDraft(value === null ? '' : String(Number(value.toFixed(4)))), [value])
  function commit() {
    const numeric = draft.trim() ? Number(draft) : null
    if (numeric === null || Number.isFinite(numeric) && numeric >= min && numeric <= max) onChange(numeric)
    setDraft(numeric !== null && (!Number.isFinite(numeric) || numeric < min || numeric > max)
      ? value === null ? '' : String(Number(value.toFixed(4))) : draft)
  }
  return <label className="field"><span>{label}</span><input type="number" value={draft} min={min} max={max} step={step} placeholder={placeholder}
    onChange={e => setDraft(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
}
export function DistanceField({ label, value, onChange, max = 500, placeholder }: {
  label: string; value: Measure | null; onChange: (value: Measure | null) => void; max?: number; placeholder?: string
}) {
  const [unit, setUnit] = useState<Unit>(value?.unit ?? 'm')
  useEffect(() => setUnit(value?.unit ?? 'm'), [value?.unit])
  return <div className="measure-editor"><div className="distance-field">
    <NumberField label={label} value={value?.value ?? null} min={.0001} max={Math.min(10000, max / meters(1, unit))} placeholder={placeholder}
      onChange={numeric => {
        if (numeric === value?.value && unit === value.unit || numeric === null && value === null) return
        onChange(numeric === null ? null : { value: numeric, unit, source: 'manual' })
      }} />
    <select aria-label={label + ' unit'} value={unit} onChange={event => {
      const next = event.target.value as Unit
      setUnit(next)
      if (value) onChange({ ...value, value: meters(value.value, value.unit) / meters(1, next), unit: next })
    }}>{units.map(option => <option key={option}>{option}</option>)}</select>
  </div><small className="field-note">{value?.source === 'extracted' ? 'Extracted from the plan' : value?.source === 'estimated' ? 'Estimated from the drawing' : value?.source === 'manual' ? 'Manually entered' : 'No recorded measurement'}</small></div>
}
export function RangeField({ label, value, min = 0, max, step = .05, format, onChange, onPreview }: {
  label: string; value: number; max: number; min?: number; step?: number;
  format: (value: number) => string; onChange: (value: number) => void; onPreview?: (value: number) => void
}) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return <label className="field range-field">
    <span>{label}<output>{format(draft)}</output></span>
    <input type="range" aria-label={label} aria-valuetext={format(draft)} min={min} max={max} step={step} value={draft}
      onChange={event => {
        const next = Number(event.target.value)
        setDraft(next)
        onPreview?.(next)
      }}
      onPointerUp={event => onChange(Number(event.currentTarget.value))}
      onKeyUp={event => onChange(Number(event.currentTarget.value))}
      onBlur={event => onChange(Number(event.currentTarget.value))} />
  </label>
}
