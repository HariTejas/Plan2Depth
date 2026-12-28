import { lazy, Suspense, useCallback, useEffect, useReducer, useRef, useState } from 'react'
import {
  Armchair, Box, Check, ChevronDown, ChevronRight, Download, FileImage, FileJson, Footprints,
  Grid2X2, Minus, Plus, Redo2, Orbit, Save, ScanLine, Undo2, Upload, X,
} from 'lucide-react'
import { catalog } from '../domain/catalog'
import { createDemo } from '../domain/demo'
import { area, contains, DEFAULT_APPEARANCE, invalidBoundary, world } from '../domain/geometry'
import { furnitureKinds, type Furniture, type FurnitureKind, type Point, type Project } from '../domain/schema'
import { download, loadBaseline, saveProject, serialize } from '../domain/storage'
import type { ViewMode } from '../scene/Building'
import type { ViewportHandle } from '../scene/Viewport'
import { FurnitureCatalog } from './FurnitureCatalog'
import { Brand } from './Home'
import { Inspector, type LightPreview } from './Inspector'
import { PlanView } from './PlanView'
import { Review, type Commit } from './Review'

const Viewport = lazy(() => import('../scene/Viewport'))
type History = { past: Project[]; current: Project; future: Project[] }
type Action = { type: 'undo' | 'redo' } | { type: 'change'; change: (project: Project) => Project }
function history(state: History, action: Action): History {
  if (action.type === 'change') {
    const next = action.change(state.current)
    return next === state.current ? state : {
      past: [...state.past.slice(-39), state.current], current: { ...next, updated: Date.now() }, future: [],
    }
  }
  if (action.type === 'undo' && state.past.length) return {
    past: state.past.slice(0, -1), current: { ...state.past[state.past.length - 1], updated: Date.now() },
    future: [state.current, ...state.future],
  }
  if (action.type === 'redo' && state.future.length) return {
    past: [...state.past, state.current], current: { ...state.future[0], updated: Date.now() }, future: state.future.slice(1),
  }
  return state
}
interface Props { initial: Project; sourceImage?: string; home: () => void; upload: () => void; notify: (message: string) => void }
export default function Studio({ initial, sourceImage, home, upload, notify }: Props) {
  const [state, dispatch] = useReducer(history, initial, current => ({ current, past: [], future: [] }))
  const p = state.current
  const commit: Commit = useCallback(change => dispatch({ type: 'change', change }), [])
  const [selectedRoom, setRoom] = useState(p.plan.rooms[0]?.id)
  const [itemId, setItem] = useState<string>()
  const [wallId, setWall] = useState<string>()
  const [mode, setMode] = useState<ViewMode>('Dollhouse')
  const [previousMode, setPreviousMode] = useState<ViewMode>('Dollhouse')
  const [tab, setTab] = useState<'Room' | 'Lighting' | 'Object'>('Room')
  const [panel, setPanel] = useState<'Rooms' | 'Furniture'>('Rooms')
  const [transform, setTransform] = useState<'move' | 'rotate'>('move')
  const [placing, setPlacing] = useState<FurnitureKind>()
  const [cameraReset, setCameraReset] = useState(0)
  const [speed, setSpeed] = useState(2)
  const [lightPreview, setLightPreview] = useState<LightPreview>()
  const [exporting, setExporting] = useState(false)
  const [saved, setSaved] = useState(true)
  const viewport = useRef<ViewportHandle>(null)
  const menu = useRef<HTMLDetailsElement>(null)
  const exportStarted = useRef(false)
  const room = p.plan.rooms.find(r => r.id === selectedRoom)
  const item = p.furniture.find(entry => entry.id === itemId)
  const review = p.stage === 'review'
  const rig = useCallback(() => setCameraReset(n => n + 1), [])
  const exitWalk = useCallback(() => setMode(previousMode), [previousMode])
  const viewportProject = lightPreview?.roomId ? {
    ...p, appearance: { ...p.appearance, [lightPreview.roomId]: {
      ...(p.appearance[lightPreview.roomId] ?? DEFAULT_APPEARANCE), intensity: lightPreview.value,
    } },
  } : lightPreview ? { ...p, lighting: { ...p.lighting, brightness: lightPreview.value } } : p

  function save(manual = false) {
    try {
      saveProject(p)
      setSaved(true)
      if (manual) notify('Project saved on this device.')
    } catch {
      setSaved(false)
      if (manual) notify('Local storage is unavailable or full. Export JSON to keep a copy.')
    }
  }
  useEffect(() => { save() }, [p])

  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (mode === 'Walkthrough') exitWalk()
        else setPlacing(undefined)
      }
      if (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable]')) return
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        dispatch({ type: event.shiftKey ? 'redo' : 'undo' })
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault(); dispatch({ type: 'redo' })
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [exitWalk, mode])

  function pickRoom(id: string) {
    setRoom(id); setWall(undefined); setItem(undefined)
    if (tab === 'Object') setTab('Room')
  }
  function pickItem(id: string) {
    setItem(id); setWall(undefined); setTab('Object'); setTransform('move')
    const picked = p.furniture.find(value => value.id === id)
    const owner = picked && p.plan.rooms.find(r => contains([picked.x, picked.z], r.boundary.map(pt => world(p, pt))))
    if (owner) setRoom(owner.id)
  }
  function put(kind: FurnitureKind, position: Point, id: string) {
    if (p.furniture.length >= 250) { notify('This project already has 250 furniture items.'); return }
    const entry: Furniture = { id: crypto.randomUUID(), kind, x: position[0], z: position[1], angle: 0, scale: 1 }
    commit(current => ({ ...current, furniture: [...current.furniture, entry] }))
    setRoom(id); setItem(entry.id); setWall(undefined); setTab('Object'); setTransform('move'); setPlacing(undefined)
  }
  function switchView(next: ViewMode) {
    if (next === 'Walkthrough' && mode !== 'Walkthrough') {
      setPreviousMode(mode)
      setPlacing(undefined)
    }
    setMode(next)
  }
  function resetProject() {
    try {
      const restored = p.demo ? createDemo() : loadBaseline(p.id)
      if (!restored) { notify('The original project snapshot is unavailable.'); return }
      if (!window.confirm('Reset this project to its original state? You can undo the reset.')) return
      commit(current => ({ ...restored, id: current.id }))
      setItem(undefined); setWall(undefined); setRoom(restored.plan.rooms[0]?.id); setMode('Dollhouse')
      setPlacing(undefined); rig()
    } catch {
      notify('The original project could not be loaded.')
    }
  }
  const filename = p.name.replace(/[<>:"/\\|?*]/g, '-').trim() || 'Plan2Depth'
  function exportAction(format: 'JSON' | 'GLB' | 'PNG') {
    if (menu.current) menu.current.open = false
    if (format === 'JSON') {
      try { download(new Blob([serialize(p)], { type: 'application/json' }), filename + '.json') }
      catch { notify('Could not export an invalid project.') }
      return
    }
    if (!viewport.current) { notify('The 3D viewport is not ready.'); return }
    if (format === 'PNG') {
      void viewport.current.screenshot().then(blob => download(blob, filename + '.png'))
        .catch(() => notify('The screenshot could not be captured.'))
      return
    }
    exportStarted.current = false
    setExporting(true)
  }
  const exportModel = useCallback(() => {
    if (exportStarted.current) return
    exportStarted.current = true
    void viewport.current?.exportModel().then(buffer => download(new Blob([buffer], { type: 'model/gltf-binary' }), filename + '.glb'))
      .catch(() => notify('The GLB could not be exported.')).finally(() => setExporting(false))
  }, [filename, notify])

  const source = p.demo ? '/courtyard-plan.svg' : sourceImage
  return <div className="studio">
    <header className="studio-top">
      <div className="studio-project"><Brand onClick={() => { save(); home() }} /><ChevronRight size={15} />
        <input aria-label="Project name" key={p.name} defaultValue={p.name} maxLength={100} onBlur={event => {
          const name = event.target.value.trim()
          if (name && name !== p.name) commit(current => ({ ...current, name }))
          else event.target.value = p.name
        }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} /></div>
      <div className="studio-actions">
        <div className="toolbar-group">
          <button className="icon-button" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!state.past.length} onClick={() => dispatch({ type: 'undo' })}><Undo2 size={17} /></button>
          <button className="icon-button" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!state.future.length} onClick={() => dispatch({ type: 'redo' })}><Redo2 size={17} /></button>
          <button hidden={mode !== "Walkthrough"} className="icon-button" title="Reset camera or walkthrough position" aria-label="Reset camera" disabled={review} onClick={rig}><ScanLine size={17} /></button>
        </div>
        <button className="button ghost small" aria-label="Upload" onClick={() => { save(); upload() }}><Upload size={15} /> <span>Upload</span></button>
        <button className="button ghost small" aria-label="Save" onClick={() => save(true)}><Save size={15} /> <span>Save</span></button>
        <details className="export-menu" ref={menu}>
          <summary className="button primary small"><Download size={15} /> {exporting ? 'Exporting…' : 'Export'} <ChevronDown size={13} /></summary>
          <div className="dropdown">
            <button onClick={() => exportAction('JSON')}><FileJson size={15} /> Project JSON</button>
            <button disabled={review || exporting} onClick={() => exportAction('GLB')}><Box size={15} /> GLB model</button>
            <button disabled={review} onClick={() => exportAction('PNG')}><FileImage size={15} /> PNG screenshot</button>
          </div>
        </details>
      </div>
    </header>
    <div className="studio-layout">
      <aside className="sidebar left-sidebar">
        <div className="sidebar-heading"><h2>Floor plan</h2><span>Page {p.page}</span></div>
        <div className="left-plan">
          <PlanView compact image={source} aspect={p.aspect} plan={p.plan} overlay={!source} />
          <button className="button secondary small full" disabled={review || exporting} onClick={() => {
            exitWalk(); commit(current => ({ ...current, stage: 'review' }))
          }}>Review floor plan</button>
        </div>
        <div className="sidebar-tabs">{(['Rooms', 'Furniture'] as const).map(name => <button key={name} disabled={review && name === 'Furniture'}
          aria-pressed={panel === name && !review || review && name === 'Rooms'} onClick={() => setPanel(name)}>
          {name === 'Rooms' ? <Grid2X2 size={14} /> : <Armchair size={14} />} {name}</button>)}</div>
        {panel === 'Rooms' || review ? <div className="room-list">
          {p.plan.rooms.map(r => <button key={r.id} aria-pressed={r.id === selectedRoom} onClick={() => pickRoom(r.id)}>
            <span className="room-dot" style={{ backgroundColor: p.appearance[r.id]?.color ?? '#d8dacc' }} />
            <span>{r.name}</span><small>{area(r.boundary.map(pt => world(p, pt))).toFixed(1)} m²</small>
          </button>)}
        </div> : <FurnitureCatalog placing={placing} place={kind => {
          if (mode === 'Walkthrough') exitWalk()
          setPlacing(previous => previous === kind ? undefined : kind)
        }} />}
        <div className="sidebar-bottom"><button className="text-button" onClick={resetProject}>{p.demo ? 'Reset demo' : 'Reset project'}</button></div>
      </aside>
      {review ? <Review project={p} image={source} roomId={selectedRoom} commit={commit} onGenerate={() => {
        if (!p.plan.rooms.some(r => !invalidBoundary(r.boundary))) { notify('Repair at least one room boundary before generating the building.'); return }
        if (!p.plan.walls.some(w => Math.hypot(w.a[0] - w.b[0], w.a[1] - w.b[1]) >= .0001)) {
          notify('Repair at least one wall before generating the building.'); return
        }
        commit(current => ({ ...current, stage: 'studio' }))
      }} /> : <>
        <section className="studio-center">
          <div className="view-toolbar">
            <div className="segments view-modes" aria-label="View mode">{(['Dollhouse', 'Orbit', 'Top'] as const).map(value => <button key={value}
              aria-pressed={mode === value} onClick={() => switchView(value)}>{value === 'Dollhouse' ? <Box size={15} /> : value === 'Orbit' ? <Orbit size={15} /> : <Grid2X2 size={14} />}
              {value === 'Top' ? 'Top view' : value}</button>)}</div>
            <button className={`button small ${mode === 'Walkthrough' ? 'primary' : 'secondary'}`} aria-pressed={mode === 'Walkthrough'}
              onClick={() => mode === 'Walkthrough' ? exitWalk() : switchView('Walkthrough')}><Footprints size={16} /> {mode === 'Walkthrough' ? 'Exit walkthrough' : 'Walkthrough'}</button>
          </div>
          <div className={`studio-viewport ${placing ? 'is-placing' : ''}`} onDragOver={event => {
            if (event.dataTransfer.types.includes('application/x-architwin-furniture')) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy' }
          }} onDrop={event => {
            event.preventDefault()
            const kind = event.dataTransfer.getData('application/x-architwin-furniture') as FurnitureKind
            if (mode === 'Walkthrough' || !furnitureKinds.includes(kind)) return
            const point = viewport.current?.floorPoint(event.clientX, event.clientY)
            const target = point && p.plan.rooms.find(r => !invalidBoundary(r.boundary) && contains(point, r.boundary.map(pt => world(p, pt))))
            if (target && point) put(kind, point, target.id)
            else notify('Drop furniture on a room floor.')
          }}>
            <Suspense fallback={<div className="viewport-fallback">Loading 3D viewport…</div>}>
              <Viewport ref={viewport} project={viewportProject} roomId={selectedRoom} itemId={itemId} mode={mode} speed={speed} reset={cameraReset}
                transform={transform} placing={!!placing} requestExport={exporting} onModelReady={exportModel} onExit={exitWalk} onNotice={notify}
                clearSelection={() => { if (!placing) { setItem(undefined); setWall(undefined) } }}
                onRoom={(id, position) => placing ? put(placing, position, id) : pickRoom(id)}
                onWall={(id, owner) => { if (owner) pickRoom(owner); setWall(id); setItem(undefined); setTab('Room') }}
                onItem={pickItem} onTransform={next => commit(current => ({
                  ...current, furniture: current.furniture.map(value => value.id === next.id ? next : value),
                }))} />
            </Suspense>
            {placing && <div className="viewport-message" role="status">Click a room floor to place {catalog[placing].name.toLowerCase()}
              <button className="icon-button" aria-label="Cancel furniture placement" onClick={() => setPlacing(undefined)}><X size={16} /></button></div>}
            {mode === 'Walkthrough' ? <>
              <span className="walk-crosshair" aria-hidden="true">+</span>
              <div className="walk-controls"><span><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> Move</span><span>Click or drag to look</span><span><kbd>Esc</kbd> Exit</span>
                <label>Speed <input type="range" aria-label="Walkthrough speed" min=".6" max="5" step=".1" value={speed} onChange={e => {
                  setSpeed(Number(e.target.value)); e.currentTarget.blur()
                }} /></label></div>
            </> : <div className="viewport-zoom">
              <button className="icon-button" title="Zoom in" aria-label="Zoom in" onClick={() => viewport.current?.zoom(.82)}><Plus size={17} /></button>
              <button className="icon-button" title="Zoom out" aria-label="Zoom out" onClick={() => viewport.current?.zoom(1.22)}><Minus size={17} /></button>
              <button className="icon-button" title="Reset camera" aria-label="Reset viewport camera" onClick={rig}><ScanLine size={16} /></button>
            </div>}
          </div>
          <div className="viewport-footer"><span>{mode === 'Walkthrough' ? 'Eye height · 1.65 m' : `${p.plan.rooms.length} rooms · ${p.furniture.length} furniture items`}</span>
            <span>{mode === 'Top' ? 'Drag to pan · Scroll to zoom' : mode === 'Walkthrough' ? 'Walkthrough' : 'Drag to orbit · Right drag to pan · Scroll to zoom'}</span></div>
        </section>
        <Inspector project={p} room={room} wallId={wallId} item={item} tab={tab} setTab={next => { setTab(next); setLightPreview(undefined) }}
          transform={transform} setTransform={setTransform} commit={commit} previewLight={setLightPreview}
          duplicate={original => {
            if (p.furniture.length >= 250) { notify('This project already has 250 furniture items.'); return }
            const copy = { ...original, id: crypto.randomUUID(), x: Math.min(500, original.x + .35), z: Math.min(500, original.z + .35) }
            commit(current => ({ ...current, furniture: [...current.furniture, copy] })); setItem(copy.id)
          }} remove={id => { commit(current => ({ ...current, furniture: current.furniture.filter(value => value.id !== id) })); setItem(undefined) }} />
      </>}
    </div>
    <footer className="studio-status"><span>{saved ? <><Check size={13} /> Saved locally</> : 'Changes could not be saved locally'}</span><span>Metres · {p.calibration.source} scale</span></footer>
  </div>
}
