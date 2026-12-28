import { useEffect, useMemo } from 'react'
import { BufferAttribute, ExtrudeGeometry, Shape, ShapeGeometry } from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import { catalog, type Part } from '../domain/catalog'
import { bounds, contains, DEFAULT_APPEARANCE, hypot, interpolate, invalidBoundary, openingVertical, planBounds, resolvedWalls, thickness, wallHeight, wallPieces, world } from '../domain/geometry'
import type { Furniture, Opening, Point, Project, Room, Wall } from '../domain/schema'
import { floorTexture } from './materials'

export const lightColor = { Warm: '#ffc17c', Neutral: '#fff6e2', Cool: '#a9cbff' }
type RoomPick = (room: string, position: Point, event: ThreeEvent<MouseEvent>) => void

function FloorMesh({ room, project, onPick, selected }: { room: Room; project: Project; onPick?: RoomPick; selected?: boolean }) {
  const appearance = project.appearance[room.id] ?? DEFAULT_APPEARANCE
  const [surface, slab] = useMemo(() => {
    const shape = new Shape()
    room.boundary.map(pt => world(project, pt)).forEach(([x, z], i) => i ? shape.lineTo(x, -z) : shape.moveTo(x, -z))
    shape.closePath()
    const surface = new ShapeGeometry(shape)
    const positions = surface.attributes.position
    const uv = []
    for (let i = 0; i < positions.count; i++) uv.push(positions.getX(i) * .65, positions.getY(i) * .65)
    surface.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
    return [surface, new ExtrudeGeometry(shape, { depth: .14, bevelEnabled: false })]
  }, [room.boundary, project.calibration.widthMetres, project.aspect])
  useEffect(() => () => { surface.dispose(); slab.dispose() }, [surface, slab])
  const warm = appearance.temperature === 'Warm' ? '#f8daa8' : appearance.temperature === 'Cool' ? '#bad6fc' : '#f5eee1'
  return <group name={room.name}>
    <mesh geometry={slab} rotation-x={-Math.PI / 2} position-y={-.143} castShadow receiveShadow>
      <meshStandardMaterial color="#858377" roughness={.95} />
    </mesh>
    <mesh geometry={surface} rotation-x={-Math.PI / 2} position-y={.003} receiveShadow
      onClick={onPick ? event => { event.stopPropagation(); onPick(room.id, [event.point.x, event.point.z], event) } : undefined}>
      <meshStandardMaterial map={floorTexture(appearance.floor)} roughness={.91}
        emissive={selected ? '#91a56e' : warm} emissiveIntensity={(selected ? .045 : 0) + (appearance.light ? appearance.intensity * (project.lighting.mode === 'Night' ? .055 : .018) : 0) * project.lighting.brightness} />
    </mesh>
  </group>
}
function Frame({ opening, height, length, depth }: { opening: Opening; height: number; length: number; depth: number }) {
  const { bottom, top } = openingVertical(opening, height)
  const width = (opening.end - opening.start) * length
  const center = ((opening.start + opening.end) / 2 - .5) * length
  const h = top - bottom
  if (width < .045 || h < .045) return null
  const trim = Math.min(.034, width / 6, h / 6)
  const frameColor = opening.kind === 'door' ? '#a79477' : '#65736b'
  return <group name={opening.kind === 'door' ? 'Door frame' : 'Window frame'} position={[center, bottom, 0]}>
    {[-1, 1].map(side => <mesh key={side} position={[side * (width - trim) / 2, h / 2, 0]}>
      <boxGeometry args={[trim, h, depth + .016]} /><meshStandardMaterial color={frameColor} />
    </mesh>)}
    <mesh position={[0, h - trim / 2, 0]}>
      <boxGeometry args={[width, trim, depth + .016]} /><meshStandardMaterial color={frameColor} />
    </mesh>
    {opening.kind === 'window' && <>
      <mesh position={[0, trim / 2, 0]}><boxGeometry args={[width, trim, depth + .016]} /><meshStandardMaterial color={frameColor} /></mesh>
      <mesh position={[0, h / 2, 0]}>
        <boxGeometry args={[width - trim * 2, h - trim * 2, .016]} />
        <meshStandardMaterial color="#94b9b6" transparent opacity={.33} roughness={.18} metalness={.13} depthWrite={false} />
      </mesh>
    </>}
  </group>
}
export function Furnishing({ item, onClick }: { item: Furniture; onClick?: (event: ThreeEvent<MouseEvent>) => void }) {
  return <group name={catalog[item.kind].name} position={[item.x, .005, item.z]} rotation-y={item.angle} scale={item.scale} onClick={onClick}>
    {catalog[item.kind].parts.map((part: Part, index) => <mesh key={index} position={part.position} castShadow receiveShadow>
      {part.shape === 'cylinder'
        ? <cylinderGeometry args={[part.size[0] / 2, part.size[0] / 2, part.size[1], 12]} />
        : <boxGeometry args={part.size} />}
      <meshStandardMaterial color={part.color} roughness={.78} />
    </mesh>)}
  </group>
}
export type ViewMode = 'Orbit' | 'Top' | 'Dollhouse' | 'Walkthrough'
export function displayedWallHeight(wall: Wall, height: number, plot: ReturnType<typeof planBounds>, mode: ViewMode) {
  if (mode === 'Top') return .14
  if (mode !== 'Dollhouse') return height
  if (wall.kind === 'interior') return Math.min(1.42, height)
  const [x, z] = interpolate(wall.a, wall.b, .5)
  return x >= plot.maxX - .035 || z >= plot.maxZ - .035 ? Math.min(.38, height) : height
}
export function Building({ project, mode, selectedRoom, onRoom, onWall, furnitureSlot }: {
  project: Project; mode: ViewMode; selectedRoom?: string; onRoom?: RoomPick; onWall?: (id: string, room?: string) => void;
  furnitureSlot?: (item: Furniture) => React.ReactNode
}) {
  const p = project
  const height = wallHeight(p).value
  const plot = planBounds(p)
  const walls = useMemo(() => resolvedWalls(p), [p.plan.walls, p.plan.openings])
  const rooms = useMemo(() => p.plan.rooms.filter(r => !invalidBoundary(r.boundary)), [p.plan.rooms])
  const polygons = useMemo(() => rooms.map(room => ({ room, polygon: room.boundary.map(pt => world(p, pt)) })), [rooms, p.aspect, p.calibration.widthMetres])
  return <>
    {rooms.map(room => <FloorMesh key={room.id} project={p} room={room} selected={selectedRoom === room.id} onPick={onRoom} />)}
    {walls.map(({ wall, openings }) => {
      const a = world(p, wall.a), b = world(p, wall.b)
      const length = hypot(a, b)
      if (length < .001) return null
      const [x, z] = interpolate(a, b, .5)
      const angle = -Math.atan2(b[1] - a[1], b[0] - a[0])
      const depth = thickness(wall)
      const h = displayedWallHeight(wall, height, plot, mode)
      const pieces = wallPieces(openings, height).filter(piece => piece.bottom < h)
      function sideRoom(side: number, t: number) {
        const [mx, mz] = interpolate(a, b, t)
        const offset = (depth + .035) * side
        return polygons.find(({ polygon }) => contains([mx + Math.sin(angle) * offset, mz + Math.cos(angle) * offset], polygon))?.room.id
      }
      // Split surfaces at room vertices so a long exterior wall can have different finishes in adjoining rooms.
      const joins = new Set<number>()
      for (const { polygon } of polygons) for (const [px, pz] of polygon) {
        const t = ((px - a[0]) * (b[0] - a[0]) + (pz - a[1]) * (b[1] - a[1])) / (length * length)
        if (t > .002 && t < .998 && hypot([px, pz], interpolate(a, b, t)) < depth + .025) joins.add(Math.round(t * 10000) / 10000)
      }
      return <group key={wall.id} name={wall.id} position={[x, 0, z]} rotation-y={angle}>
        {pieces.flatMap(piece => {
          const cuts = [piece.start, ...[...joins].filter(t => t > piece.start + .0001 && t < piece.end - .0001).sort((a, b) => a - b), piece.end]
          return cuts.slice(1).map((end, index) => {
            const start = cuts[index], t = (start + end) / 2
            const top = Math.min(h, piece.top)
            const front = sideRoom(1, t), back = sideRoom(-1, t)
            const override = p.wallColors[wall.id]
            const color = (room?: string) => override ?? (room ? (p.appearance[room] ?? DEFAULT_APPEARANCE).color : '#d1cdbd')
            return <mesh key={`${start}-${piece.bottom}`} position={[(t - .5) * length, (top + piece.bottom) / 2, 0]}
              castShadow receiveShadow onClick={onWall ? event => {
                event.stopPropagation()
                onWall(wall.id, (event.face?.normal.z ?? 0) < 0 ? back ?? front : front ?? back)
              } : undefined}>
              <boxGeometry args={[(end - start) * length, top - piece.bottom, depth]} />
              {[color(front), color(back), '#eeece0', color(front), color(front), color(back)].map((value, i) =>
                <meshStandardMaterial key={i} attach={'material-' + i} color={value} roughness={.9} />)}
            </mesh>
          })
        })}
        {mode !== 'Top' && openings.filter(o => openingVertical(o, height).top <= h + .001).map(o =>
          <Frame key={o.id} opening={o} height={height} length={length} depth={depth} />)}
      </group>
    })}
    {p.furniture.map(item => furnitureSlot ? furnitureSlot(item) : <Furnishing key={item.id} item={item} />)}
  </>
}
export function RoomLights({ project, roomId }: { project: Project; roomId: string }) {
  const visible = project.plan.rooms.filter(r => !invalidBoundary(r.boundary) && (project.appearance[r.id] ?? DEFAULT_APPEARANCE).light)
    .sort((a, b) => Number(b.id === roomId) - Number(a.id === roomId)).slice(0, 8)
  const night = project.lighting.mode === 'Night'
  return <>{visible.map(room => {
    const box = bounds(room.boundary.map(pt => world(project, pt)))
    const settings = project.appearance[room.id] ?? DEFAULT_APPEARANCE
    return <pointLight key={room.id} position={[(box.minX + box.maxX) / 2, Math.min(2.35, wallHeight(project).value - .14), (box.minZ + box.maxZ) / 2]}
      color={lightColor[settings.temperature]} intensity={settings.intensity * project.lighting.brightness * (night ? 10 : 4)} distance={5.8} decay={2} />
  })}</>
}
