import { useRef, useState, type PointerEvent } from 'react'
import { Crosshair, Minus, Plus, RotateCcw } from 'lucide-react'
import { interpolate } from '../domain/geometry'
import type { Plan, Point } from '../domain/schema'

export type GeometrySelection = { kind: 'room' | 'wall' | 'opening'; id: string }
interface Props {
  image?: string
  aspect: number
  plan?: Plan
  overlay?: boolean
  selection?: GeometrySelection
  points?: Point[]
  calibrating?: boolean
  onPick?: (selection: GeometrySelection) => void
  onPoint?: (point: Point) => void
  onWallPoint?: (id: string, end: 'a' | 'b', point: Point) => void
  compact?: boolean
}
const SCALE = 1000
export function PlanView({ image, aspect, plan, overlay = true, selection, points = [], calibrating, onPick, onPoint, onWallPoint, compact }: Props) {
  const height = SCALE / aspect
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<{ x: number; y: number; moved: boolean; endpoint?: 'a' | 'b'; id?: string } | null>(null)
  const hoverPoint = useRef<Point | null>(null)
  const [draft, setDraft] = useState<{ id: string; end: 'a' | 'b'; point: Point }>()
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState<Point>([0, 0])
  const left = (SCALE - SCALE / zoom) / 2 + pan[0]
  const top = (height - height / zoom) / 2 + pan[1]
  const projection = (clientX: number, clientY: number): Point | null => {
    const matrix = svg.current?.getScreenCTM()
    if (!matrix) return null
    const local = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse())
    return [Math.max(0, Math.min(1, local.x / SCALE)), Math.max(0, Math.min(1, local.y / height))]
  }
  function down(event: PointerEvent<SVGSVGElement>) {
    if (compact || event.button > 1) return
    const handle = (event.target as Element).closest('[data-endpoint]') as SVGElement | null
    const endpoint = handle?.dataset.endpoint as 'a' | 'b' | undefined
    drag.current = { x: event.clientX, y: event.clientY, moved: false, endpoint, id: handle?.dataset.wall }
  }
  function move(event: PointerEvent<SVGSVGElement>) {
    const current = drag.current
    if (!current || event.buttons === 0) return
    const dx = event.clientX - current.x, dy = event.clientY - current.y
    if (!current.moved && Math.hypot(dx, dy) < 4) return
    current.moved = true
    event.currentTarget.setPointerCapture(event.pointerId)
    if (current.endpoint && current.id) {
      const point = projection(event.clientX, event.clientY)
      if (point) { hoverPoint.current = point; setDraft({ id: current.id, end: current.endpoint, point }) }
    } else {
      const factor = svg.current?.getScreenCTM()?.a ?? 1
      setPan(([x, y]) => [x - dx / factor, y - dy / factor])
      current.x = event.clientX
      current.y = event.clientY
    }
  }
  function finish(event: PointerEvent<SVGSVGElement>) {
    const current = drag.current
    if (current?.endpoint && current.id && current.moved && hoverPoint.current) {
      onWallPoint?.(current.id, current.endpoint, hoverPoint.current)
    } else if (current && !current.moved && calibrating) {
      const point = projection(event.clientX, event.clientY)
      if (point) onPoint?.(point)
    }
    hoverPoint.current = null
    setDraft(undefined)
    if (svg.current?.hasPointerCapture(event.pointerId)) svg.current.releasePointerCapture(event.pointerId)
  }
  const walls = plan?.walls.map(w => draft?.id === w.id ? { ...w, [draft.end]: draft.point } : w)
  const selectedWall = walls?.find(w => selection?.kind === 'wall' && w.id === selection.id)
  function pick(item: GeometrySelection) {
    if (!drag.current?.moved && !calibrating) onPick?.(item)
  }
  return <div className={`plan-view ${compact ? 'plan-compact' : ''} ${calibrating ? 'is-calibrating' : ''}`}>
    <svg ref={svg} viewBox={`${left} ${top} ${SCALE / zoom} ${height / zoom}`} role="img" aria-label="Floor plan drawing"
      onPointerDown={down} onPointerMove={move} onPointerUp={finish}
      onPointerCancel={() => { drag.current = null; setDraft(undefined) }}>
      <rect width={SCALE} height={height} fill="#f5f4ec" />
      {image && <image href={image} width={SCALE} height={height} />}
      {overlay && plan && <>
        {plan.rooms.map(room => <polygon key={room.id} points={room.boundary.map(([x, y]) => `${x * SCALE},${y * height}`).join(' ')}
          fill={selection?.id === room.id ? '#6e9a63' : '#91ab81'} fillOpacity={selection?.id === room.id ? .42 : .15}
          className={onPick ? 'plan-hit' : undefined} onClick={() => pick({ kind: 'room', id: room.id })} />)}
        {walls?.map(wall => <g key={wall.id}>
          <line x1={wall.a[0] * SCALE} y1={wall.a[1] * height} x2={wall.b[0] * SCALE} y2={wall.b[1] * height}
            stroke={selection?.id === wall.id ? '#214926' : '#577354'} strokeWidth={selection?.id === wall.id ? 3.5 : 2} vectorEffect="non-scaling-stroke" />
          <line x1={wall.a[0] * SCALE} y1={wall.a[1] * height} x2={wall.b[0] * SCALE} y2={wall.b[1] * height}
            stroke="transparent" strokeWidth="12" vectorEffect="non-scaling-stroke" className={onPick ? 'plan-hit' : undefined}
            onClick={() => pick({ kind: 'wall', id: wall.id })} />
        </g>)}
        {plan.openings.map(opening => {
          const wall = walls?.find(w => w.id === opening.wallId)
          if (!wall) return null
          const a = interpolate(wall.a, wall.b, opening.start), b = interpolate(wall.a, wall.b, opening.end)
          return <line key={opening.id} x1={a[0] * SCALE} y1={a[1] * height} x2={b[0] * SCALE} y2={b[1] * height}
            stroke={opening.kind === 'door' ? '#bf733c' : '#34888f'} strokeWidth={selection?.id === opening.id ? 7 : 5}
            vectorEffect="non-scaling-stroke" className={onPick ? 'plan-hit' : undefined} onClick={() => pick({ kind: 'opening', id: opening.id })} />
        })}
        {!calibrating && selectedWall && onWallPoint && (['a', 'b'] as const).map(end =>
          <circle key={end} cx={selectedWall[end][0] * SCALE} cy={selectedWall[end][1] * height} r={13 / zoom}
            fill="#f6fbf2" stroke="#2f5930" strokeWidth={2} vectorEffect="non-scaling-stroke"
            data-endpoint={end} data-wall={selectedWall.id} className="plan-handle" />)}
      </>}
      {points.length === 2 && <line x1={points[0][0] * SCALE} y1={points[0][1] * height} x2={points[1][0] * SCALE} y2={points[1][1] * height}
        stroke="#354725" strokeWidth="2" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" pointerEvents="none" />}
      {points.map(([x, y], i) => <g key={i} pointerEvents="none">
        <circle cx={x * SCALE} cy={y * height} r={12 / zoom} fill="#496740" stroke="white" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <text x={x * SCALE + 20 / zoom} y={y * height - 14 / zoom} fill="#263c21" fontSize={24 / zoom} fontWeight="700">{i + 1}</text>
      </g>)}
    </svg>
    {!compact && <div className="plan-controls">
      {calibrating && <span className="plan-instruction"><Crosshair size={14} /> {points.length === 2 ? 'Enter the real distance in the inspector' : `Pick point ${points.length + 1} on the plan`}</span>}
      <button className="icon-button" title="Zoom out" aria-label="Zoom plan out" disabled={zoom <= .7} onClick={() => setZoom(z => Math.max(.7, z / 1.25))}><Minus size={16} /></button>
      <button className="icon-button" title="Zoom in" aria-label="Zoom plan in" disabled={zoom >= 7} onClick={() => setZoom(z => Math.min(7, z * 1.25))}><Plus size={16} /></button>
      <button className="icon-button" title="Reset plan view" aria-label="Reset plan view" onClick={() => { setZoom(1); setPan([0, 0]) }}><RotateCcw size={15} /></button>
    </div>}
  </div>
}
