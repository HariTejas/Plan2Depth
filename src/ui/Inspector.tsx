import { Copy, Moon, Move, RotateCw, Sun, Trash2 } from 'lucide-react'
import { catalog, placementWarnings } from '../domain/catalog'
import { area, bounds, DEFAULT_APPEARANCE, measured, world } from '../domain/geometry'
import { floors, type Appearance, type Furniture, type Project, type Room } from '../domain/schema'
import { floorColors } from '../scene/materials'
import { NumberField, RangeField } from './fields'
import { type Commit, WallHeightField } from './Review'

type Tab = 'Room' | 'Lighting' | 'Object'
export type LightPreview = { value: number; roomId?: string }
const palette = [
  ['Linen', '#e4decf'], ['Sage', '#a9b59a'], ['Sand', '#cfb595'],
  ['Clay', '#ba8d79'], ['Mist', '#a6bab9'], ['Slate', '#818c8a'],
] as const

const floorNames = { Wood: 'Wood', Marble: 'Marble', Ceramic: 'Ceramic tiles', Concrete: 'Concrete', Carpet: 'Carpet' }
interface Props {
  project: Project; room?: Room; wallId?: string; item?: Furniture; tab: Tab; setTab: (tab: Tab) => void
  commit: Commit; transform: 'move' | 'rotate'; setTransform: (mode: 'move' | 'rotate') => void
  duplicate: (item: Furniture) => void; remove: (id: string) => void
  previewLight: (preview?: LightPreview) => void
}
export function Inspector({ project, room, wallId, item, tab, setTab, commit, transform, setTransform, duplicate, remove, previewLight }: Props) {
  const appearance = room ? project.appearance[room.id] ?? DEFAULT_APPEARANCE : undefined

  function updateRoom(change: Partial<Appearance>) {
    if (!room) return
    commit(p => {
      const current = p.appearance[room.id] ?? DEFAULT_APPEARANCE
      if (Object.entries(change).every(([key, value]) => current[key as keyof Appearance] === value)) return p
      return { ...p, appearance: { ...p.appearance, [room.id]: { ...current, ...change } } }
    })
  }
  function updateItem(change: Partial<Furniture>) {
    if (!item) return
    commit(p => {
      if (Object.entries(change).every(([key, value]) => item[key as keyof Furniture] === value)) return p
      return { ...p, furniture: p.furniture.map(existing => existing.id === item.id ? { ...existing, ...change } : existing) }
    })
  }
  const polygon = room?.boundary.map(pt => world(project, pt))
  const box = polygon ? bounds(polygon) : undefined
  const warnings = item ? placementWarnings(project, item) : []
  const itemSize = item ? catalog[item.kind].size.map(value => (value * item.scale).toFixed(2)) : []
  return <aside className="sidebar right-sidebar inspector">
    <div className="sidebar-heading"><h2>{tab === 'Object' && item ? catalog[item.kind].name : room?.name ?? 'Project settings'}</h2></div>
    <div className="sidebar-tabs">{(['Room', 'Lighting', 'Object'] as const).map(name => {
      
      return <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>
    })}</div>
    {tab === 'Room' && <>
      {room && appearance && box && polygon ? <>
        <section className="inspector-section">
          <h3>Room dimensions</h3>
          <div className="metric-pair"><span>Footprint</span><strong>{(box.maxX - box.minX).toFixed(2)} × {(box.maxZ - box.minZ).toFixed(2)} m</strong></div>
          <div className="metric-pair"><span>Floor area</span><strong>{area(polygon).toFixed(1)} m²</strong></div>
          
          {(room.width || room.depth) && <div className="metric-pair"><span>Recorded dimensions</span>
            <strong>{room.width ? measured(room.width, 0).toFixed(2) : '—'} × {room.depth ? measured(room.depth, 0).toFixed(2) : '—'} m</strong></div>}
        </section>
        <section className="inspector-section">
          <h3>Wall finish</h3><label className="color-control"><input aria-label="Room wall colour" type="color" value={appearance.color} onChange={e => updateRoom({ color: e.target.value })} /><span>{appearance.color.toUpperCase()}</span><span>Custom colour</span></label>
          <div className="swatches">{palette.map(([name, color]) => <button key={name} aria-label={name + ' wall colour'} title={name}
            aria-pressed={appearance.color === color} style={{ backgroundColor: color }} onClick={() => updateRoom({ color })} />)}</div>
          {wallId && <div className="wall-override">
            <label className="color-control"><input aria-label="Selected wall colour" type="color" value={project.wallColors[wallId] ?? appearance.color}
              onChange={e => { const color = e.target.value; commit(p => ({ ...p, wallColors: { ...p.wallColors, [wallId]: color } })) }} />
              <span>Selected wall</span><span>{project.wallColors[wallId] ? 'Override' : 'Room finish'}</span></label>
            {project.wallColors[wallId] && <button className="text-button" onClick={() => commit(p => {
              const wallColors = { ...p.wallColors }; delete wallColors[wallId]; return { ...p, wallColors }
            })}>Use room finish</button>}
          </div>}
        </section>
        <section className="inspector-section"><h3>Floor material</h3>
          <div className="floor-options">{floors.map(floor => <button key={floor} aria-pressed={appearance.floor === floor} onClick={() => updateRoom({ floor })}>
            <span className={'floor-sample floor-' + floor.toLowerCase()} style={{ backgroundColor: floorColors[floor] }} />{floorNames[floor]}
          </button>)}</div>
          <button className="text-button" onClick={() => updateRoom({ color: DEFAULT_APPEARANCE.color, floor: DEFAULT_APPEARANCE.floor })}>Reset room appearance</button>
        </section>
      </> : <div className="inspector-section"><p className="field-note">Select a room in the model or room list to edit its finishes.</p></div>}
      <section className="inspector-section"><h3>Building height</h3><WallHeightField project={project} commit={commit} /></section>
    </>}
    {tab === 'Lighting' && <>
      <section className="inspector-section"><h3>Scene lighting</h3>
        <div className="segments stretch">{(['Day', 'Night'] as const).map(mode => <button key={mode} aria-pressed={project.lighting.mode === mode}
          onClick={() => commit(p => p.lighting.mode === mode ? p : { ...p, lighting: { ...p.lighting, mode } })}>
          {mode === 'Day' ? <Sun size={15} /> : <Moon size={15} />}{mode}</button>)}</div>
        <RangeField label="Global brightness" value={project.lighting.brightness} max={3} format={v => Math.round(v * 100) + '%'}
          onPreview={value => previewLight({ value })}
          onChange={brightness => {
            commit(p => p.lighting.brightness === brightness ? p : { ...p, lighting: { ...p.lighting, brightness } })
            previewLight()
          }} />
      </section>
      <section className="inspector-section"><h3>{room ? room.name : 'Room light'}</h3>
        {appearance ? <>
          <label className="switch-field"><span>Room light</span><input type="checkbox" checked={appearance.light} onChange={e => updateRoom({ light: e.target.checked })} /></label>
          <RangeField key={room?.id} label="Room brightness" value={appearance.intensity} max={3} format={v => Math.round(v * 100) + '%'}
            onPreview={value => previewLight({ value, roomId: room?.id })}
            onChange={intensity => { updateRoom({ intensity }); previewLight() }} />
          <label className="field"><span>Temperature</span><select value={appearance.temperature} onChange={e => updateRoom({ temperature: e.target.value as Appearance['temperature'] })}>
            <option>Warm</option><option>Neutral</option><option>Cool</option>
          </select></label>
        </> : <p className="field-note">Select a room to change its light.</p>}
      </section>
    </>}
    {tab === 'Object' && <section className="inspector-section"><h3>Furniture properties</h3>
      {!item ? <p className="field-note">Select furniture in the 3D view to move, rotate, or resize it.</p> : <>
        <div className="metric-pair"><span>W × D × H</span><strong>{itemSize[0]} × {itemSize[2]} × {itemSize[1]} m</strong></div>
        <div className="segments stretch">
          <button aria-pressed={transform === 'move'} onClick={() => setTransform('move')}><Move size={15} /> Move</button>
          <button aria-pressed={transform === 'rotate'} onClick={() => setTransform('rotate')}><RotateCw size={15} /> Rotate</button>
        </div>
        <div className="two-fields">
          <NumberField label="X (m)" min={-500} max={500} value={item.x} onChange={value => { if (value !== null) updateItem({ x: value }) }} />
          <NumberField label="Z (m)" min={-500} max={500} value={item.z} onChange={value => { if (value !== null) updateItem({ z: value }) }} />
        </div>
        <NumberField label="Rotation (°)" min={-360} max={360} step={1} value={item.angle * 180 / Math.PI}
          onChange={value => { if (value !== null && Math.abs(value - item.angle * 180 / Math.PI) > .001) updateItem({ angle: value * Math.PI / 180 }) }} />
        <RangeField label="Uniform scale" value={item.scale} min={.25} max={3} format={v => Math.round(v * 100) + '%'} onChange={scale => updateItem({ scale })} />
        {warnings.map(warning => <p className="error-panel compact" key={warning}>{warning}</p>)}
        <div className="two-fields">
          <button className="button secondary small" onClick={() => duplicate(item)}><Copy size={14} /> Duplicate</button>
          <button className="button danger small" onClick={() => remove(item.id)}><Trash2 size={14} /> Delete</button>
        </div>
      </>}
    </section>}
  </aside>
}
