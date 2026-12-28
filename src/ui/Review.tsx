import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Crosshair, Layers2, TriangleAlert } from 'lucide-react'
import { calibrate, meters, validateGeometry, wallHeight } from '../domain/geometry'
import { units, type Opening, type Point, type Project, type Room, type Unit, type Wall } from '../domain/schema'
import { DistanceField, NumberField } from './fields'
import { PlanView, type GeometrySelection } from './PlanView'

export type Commit = (change: (project: Project) => Project) => void
export function WallHeightField({ project, commit }: { project: Project; commit: Commit }) {
  const height = wallHeight(project)
  const [unit, setUnit] = useState<Unit>('m')
  return <>
    <div className="metric-pair"><span>Wall height</span><strong>{height.value.toFixed(4)} m</strong></div>
    <p className="field-note">{height.source}</p>
    <div className="distance-field">
      <NumberField label="Manual wall height" min={.5 / meters(1, unit)} max={15 / meters(1, unit)}
        placeholder={height.source === 'Extracted' ? 'Use extracted height' : 'Use default height'}
        value={project.manualHeight === null ? null : project.manualHeight / meters(1, unit)}
        onChange={value => commit(p => {
          const manualHeight = value === null ? null : meters(value, unit)
          return manualHeight === p.manualHeight || manualHeight !== null && p.manualHeight !== null && Math.abs(p.manualHeight - manualHeight) < .00005
            ? p : { ...p, manualHeight }
        })} />
      <select aria-label="Manual wall height unit" value={unit} onChange={e => setUnit(e.target.value as Unit)}>
        {units.map(option => <option key={option}>{option}</option>)}
      </select>
    </div>
  </>
}

interface ReviewProps { project: Project; image?: string; roomId?: string; commit: Commit; onGenerate: () => void }
export function Review({ project, image, roomId, commit, onGenerate }: ReviewProps) {
  const [selection, setSelection] = useState<GeometrySelection>()
  const [overlay, setOverlay] = useState(true)
  const [calibrating, setCalibrating] = useState(false)
  const [points, setPoints] = useState<Point[]>([])
  const [distance, setDistance] = useState('')
  const [unit, setUnit] = useState<Unit>('m')
  const [error, setError] = useState('')
  const [vertex, setVertex] = useState(0)
  useEffect(() => {
    if (roomId) { setSelection({ kind: 'room', id: roomId }); setVertex(0) }
  }, [roomId])
  const warnings = useMemo(() => validateGeometry(project), [project])
  const { plan } = project
  const room = selection?.kind === 'room' ? plan.rooms.find(r => r.id === selection.id) : undefined
  const wall = selection?.kind === 'wall' ? plan.walls.find(w => w.id === selection.id) : undefined
  const opening = selection?.kind === 'opening' ? plan.openings.find(o => o.id === selection.id) : undefined
  const select = (next?: GeometrySelection) => { setVertex(0); setSelection(next) }
  const patchRoom = (id: string, change: Partial<Room>) => commit(p => ({
    ...p, plan: { ...p.plan, rooms: p.plan.rooms.map(r => r.id === id ? { ...r, ...change } : r) },
  }))
  const patchWall = (id: string, change: Partial<Wall>) => commit(p => ({
    ...p, plan: { ...p.plan, walls: p.plan.walls.map(w => w.id === id ? { ...w, ...change } : w) },
  }))
  const patchOpening = (id: string, change: Partial<Opening>) => commit(p => ({
    ...p, plan: { ...p.plan, openings: p.plan.openings.map(o => o.id === id ? { ...o, ...change } : o) },
  }))
  function applyScale() {
    if (points.length !== 2) return
    try {
      const widthMetres = calibrate(points[0], points[1], project.aspect, Number(distance), unit)
      const pair: [Point, Point] = [points[0], points[1]]
      commit(p => {
        const ratio = widthMetres / p.calibration.widthMetres
        return { ...p, calibration: { widthMetres, source: 'calibrated', points: pair },
          furniture: p.furniture.map(item => ({ ...item, x: Math.max(-500, Math.min(500, item.x * ratio)), z: Math.max(-500, Math.min(500, item.z * ratio)) })) }
      })
      setCalibrating(false)
      setError('')
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The selected points could not be calibrated.')
    }
  }
  return <>
    <section className="review-center">
      <div className="review-toolbar"><div><h2>Review geometry</h2><span>Inspect the plan before building in 3D</span></div>
        <button className="button secondary small" aria-pressed={overlay} onClick={() => setOverlay(o => !o)}><Layers2 size={15} /> Overlay</button>
      </div>
      <PlanView image={image} aspect={project.aspect} plan={plan} overlay={overlay} selection={selection}
        points={calibrating ? points : project.calibration.points} calibrating={calibrating} onPick={select}
        onPoint={p => setPoints(previous => previous.length === 2 ? [p] : [...previous, p])}
        onWallPoint={(id, end, point) => patchWall(id, { [end]: point })} />
      <div className="review-footer"><div className="plan-legend"><span>Rooms</span><span>Walls</span><span>Doors</span><span>Windows</span></div>
        <button className="button primary" onClick={onGenerate}>Open 3D studio <ArrowRight size={16} /></button></div>
    </section>
    <aside className="sidebar right-sidebar review-inspector">
      <div className="sidebar-heading"><h2>Geometry</h2><p>Measurements and corrections</p></div>
      <section className="inspector-section">
        <h3>Measurement scale</h3>
        <p className="field-note">{project.calibration.source === 'extracted' ? 'Suggested from a recorded distance' : project.calibration.source === 'calibrated' ? 'Calibrated from two plan points' : 'Assumed scale · verify against a known distance'}</p>
        <div className="metric-pair"><span>Full image width</span><strong>{project.calibration.widthMetres.toFixed(2)} m</strong></div>
        <button className="button secondary full" onClick={() => {
          setCalibrating(c => !c); setPoints([]); setError('')
        }}><Crosshair size={15} /> {calibrating ? 'Cancel calibration' : 'Calibrate using two points'}</button>
        {calibrating && <form className="calibration-form" onSubmit={event => { event.preventDefault(); applyScale() }}>
          <div className="distance-field"><label className="field"><span>Actual distance</span>
            <input type="number" min=".0001" step="any" value={distance} onChange={event => setDistance(event.target.value)} required /></label>
            <select aria-label="Calibration distance unit" value={unit} onChange={e => setUnit(e.target.value as Unit)}>{units.map(u => <option key={u}>{u}</option>)}</select>
          </div>
          <button className="button primary small full" disabled={points.length !== 2}>Apply scale</button>
          {error && <p className="error-panel" role="alert">{error}</p>}
        </form>}
      </section>
      <section className="inspector-section"><h3>Building dimensions</h3>
        {(['buildingWidth', 'buildingDepth'] as const).map(key => {
          const value = plan[key]
          return <div key={key} className="metric-pair">
            <span>{key === 'buildingWidth' ? 'Recorded width' : 'Recorded depth'}</span>
            <strong>{value ? `${value.value} ${value.unit} · ${value.source}` : 'Missing'}</strong>
          </div>
        })}
        <WallHeightField project={project} commit={commit} />
      </section>
      <section className="inspector-section">
        <h3>Structural elements</h3>
        <label className="field"><span>Element</span><select value={selection?.id ?? ''} onChange={e => {
          const id = e.target.value
          select(!id ? undefined : { id, kind: plan.rooms.some(r => r.id === id) ? 'room' : plan.walls.some(w => w.id === id) ? 'wall' : 'opening' })
        }}>
          <option value="">Choose an element</option>
          <optgroup label="Rooms">{plan.rooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</optgroup>
          <optgroup label="Walls">{plan.walls.map((w, i) => <option key={w.id} value={w.id}>Wall {i + 1} · {w.kind}</option>)}</optgroup>
          <optgroup label="Openings">{plan.openings.map((o, i) => <option key={o.id} value={o.id}>{o.kind} {i + 1}</option>)}</optgroup>
        </select></label>
        {room && <>
          <label className="field"><span>Room name</span><input key={room.id} defaultValue={room.name} maxLength={100} onBlur={e => {
            const name = e.target.value.trim()
            if (name && name !== room.name) patchRoom(room.id, { name })
            else e.target.value = room.name
          }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
          <DistanceField label="Recorded width" value={room.width} onChange={width => patchRoom(room.id, { width })} />
          <DistanceField label="Recorded depth" value={room.depth} onChange={depth => patchRoom(room.id, { depth })} />
          <p className="field-note">Edit the polygon vertices to change the generated footprint. Recorded dimensions are measurement notes.</p>
          <label className="field"><span>Boundary vertex</span><select value={vertex} onChange={e => setVertex(Number(e.target.value))}>
            {room.boundary.map((_, i) => <option key={i} value={i}>Point {i + 1}</option>)}
          </select></label>
          <div className="two-fields">{([0, 1] as const).map(axis => <NumberField key={axis} label={axis === 0 ? 'X (%)' : 'Y (%)'} max={100}
            value={room.boundary[vertex][axis] * 100} onChange={value => {
              if (value === null || room.boundary[vertex][axis] === value / 100) return
              const point: Point = [...room.boundary[vertex]]
              point[axis] = value / 100
              patchRoom(room.id, { boundary: room.boundary.map((p, i) => i === vertex ? point : p) })
            }} />)}</div>
        </>}
        {wall && <>
          <p className="field-note">Drag the endpoint handles on the plan, or enter image coordinates below.</p>
          {(['a', 'b'] as const).map(end => <div key={end} className="two-fields">
            {([0, 1] as const).map(axis => <NumberField key={axis} label={`${end.toUpperCase()} ${axis === 0 ? 'X' : 'Y'} (%)`}
              max={100} value={wall[end][axis] * 100} onChange={value => {
                if (value === null || wall[end][axis] === value / 100) return
                const position: Point = [...wall[end]]
                position[axis] = value / 100
                patchWall(wall.id, { [end]: position })
              }} />)}
          </div>)}
          <DistanceField label="Wall thickness" value={wall.thickness} max={2} placeholder={wall.kind === 'exterior' ? '0.22 m assumed' : '0.12 m assumed'}
            onChange={thickness => patchWall(wall.id, { thickness })} />
        </>}
        {opening && <>
          <label className="field"><span>Host wall</span><select value={opening.wallId} onChange={e => patchOpening(opening.id, { wallId: e.target.value })}>
            {!plan.walls.some(w => w.id === opening.wallId) && <option value={opening.wallId}>Missing wall</option>}
            {plan.walls.map((w, i) => <option key={w.id} value={w.id}>Wall {i + 1} · {w.kind}</option>)}
          </select></label>
          <div className="two-fields">{(['start', 'end'] as const).map(end => <NumberField key={end}
            label={end === 'start' ? 'Start (%)' : 'End (%)'} max={100} value={opening[end] * 100}
            onChange={value => { if (value !== null && value / 100 !== opening[end]) patchOpening(opening.id, { [end]: value / 100 }) }} />)}</div>
          <DistanceField label="Opening height" value={opening.height} max={15} placeholder={opening.kind === 'door' ? '2.05 m assumed' : '1.10 m assumed'}
            onChange={height => patchOpening(opening.id, { height })} />
          {opening.kind === 'window' && <DistanceField label="Sill height" value={opening.sill} max={15} placeholder="0.90 m assumed"
            onChange={sill => patchOpening(opening.id, { sill })} />}
        </>}
      </section>
      <section className="inspector-section">
        <h3>Geometry checks</h3>
        {warnings.length ? <ul className="warning-list">{warnings.map(message => <li key={message}><TriangleAlert size={14} /> {message}</li>)}</ul>
          : <p className="field-note">No geometry warnings detected.</p>}
      </section>
    </aside>
  </>
}
