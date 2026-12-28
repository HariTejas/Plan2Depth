import type { Appearance, Measure, Opening, Point, Project, Unit, Wall } from './schema'

export const DEFAULT_HEIGHT = 2.7432
export const DEFAULT_APPEARANCE: Appearance = {
  color: '#e4decf', floor: 'Wood', temperature: 'Warm', intensity: 1, light: true,
}
export const meters = (value: number, unit: Unit) => value * { m: 1, cm: .01, ft: .3048, in: .0254 }[unit]
export const measured = (m: Measure | null, fallback: number) => m ? meters(m.value, m.unit) : fallback
export const wallHeight = (p: Project) => p.manualHeight !== null
  ? { value: p.manualHeight, source: 'Manual' }
  : p.plan.wallHeight?.source === 'extracted' && measured(p.plan.wallHeight, 0) >= .5 && measured(p.plan.wallHeight, 0) <= 15
    ? { value: measured(p.plan.wallHeight, DEFAULT_HEIGHT), source: 'Extracted' }
    : { value: DEFAULT_HEIGHT, source: 'Assumed · 9 ft' }
export const thickness = (wall: Wall) => Math.min(2, Math.max(.025, measured(wall.thickness, wall.kind === 'exterior' ? .22 : .12)))
export const hypot = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
export const interpolate = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
export function calibrate(a: Point, b: Point, aspect: number, value: number, unit: Unit) {
  const normalized = Math.hypot(a[0] - b[0], (a[1] - b[1]) / aspect)
  const width = meters(value, unit) / normalized
  if (normalized < .0001 || !Number.isFinite(width) || width <= 0 || width > 500) {
    throw new Error('Select two distinct points and enter a distance that produces a valid scale.')
  }
  return width
}
export function bounds(points: Point[]) {
  return points.reduce((b, [x, z]) => ({
    minX: Math.min(b.minX, x), maxX: Math.max(b.maxX, x), minZ: Math.min(b.minZ, z), maxZ: Math.max(b.maxZ, z),
  }), { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity })
}
export function planBounds(p: Project) {
  return bounds(p.plan.walls.flatMap(w => [w.a, w.b]).concat(p.plan.rooms.flatMap(r => r.boundary)))
}
export function initialCalibration(p: Pick<Project, 'plan' | 'aspect'>): Project['calibration'] {
  const b = bounds(p.plan.walls.flatMap(w => [w.a, w.b]))
  const width = p.plan.buildingWidth
  const depth = p.plan.buildingDepth
  const candidates = [
    [width, b.maxX - b.minX], [depth, (b.maxZ - b.minZ) / p.aspect],
    ...p.plan.rooms.flatMap(room => {
      const r = bounds(room.boundary)
      return [[room.width, r.maxX - r.minX], [room.depth, (r.maxZ - r.minZ) / p.aspect]]
    }),
  ] as [Measure | null, number][]
  for (const [measurement, span] of candidates) {
    if (measurement?.source !== 'extracted' || span < .01) continue
    const suggested = measured(measurement, 0) / span
    if (suggested > .2 && suggested <= 500) return { widthMetres: suggested, source: 'extracted' }
  }
  return { widthMetres: Math.min(500, 10 / Math.max(b.maxX - b.minX, .02)), source: 'assumed' }
}
export function world(p: Project, [x, y]: Point): Point {
  return [(x - .5) * p.calibration.widthMetres, (y - .5) * p.calibration.widthMetres / p.aspect]
}
export function area(points: Point[]) {
  return Math.abs(points.reduce((sum, a, i) => {
    const b = points[(i + 1) % points.length]
    return sum + a[0] * b[1] - b[0] * a[1]
  }, 0)) / 2
}
export function contains([x, y]: Point, polygon: Point[]) {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j]
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside
  }
  return inside
}
export function distanceToSegment(p: Point, a: Point, b: Point) {
  const dx = b[0] - a[0], dz = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / ((dx * dx + dz * dz) || 1)))
  return hypot(p, interpolate(a, b, t))
}
export function sameWall(a: Wall, b: Wall) {
  return (hypot(a.a, b.a) < .002 && hypot(a.b, b.b) < .002) || (hypot(a.a, b.b) < .002 && hypot(a.b, b.a) < .002)
}
function parameter(point: Point, wall: Wall) {
  const x = wall.b[0] - wall.a[0], z = wall.b[1] - wall.a[1]
  return ((point[0] - wall.a[0]) * x + (point[1] - wall.a[1]) * z) / (x * x + z * z)
}
function overlappingSpan(a: Wall, b: Wall): Point | null {
  const start = parameter(b.a, a), end = parameter(b.b, a)
  if (hypot(b.a, interpolate(a.a, a.b, start)) > .001 || hypot(b.b, interpolate(a.a, a.b, end)) > .001) return null
  const lo = Math.min(start, end), hi = Math.max(start, end)
  if ((Math.min(1, hi) - Math.max(0, lo)) * hypot(a.a, a.b) <= .001) return null
  return [lo, hi]
}
export function canonicalWalls(walls: Wall[]) {
  const groups: { wall: Wall; members: Wall[] }[] = []
  for (const wall of walls) {
    if (hypot(wall.a, wall.b) < .0001) continue
    let merged = { wall, members: [wall] }
    for (let i = groups.length - 1; i >= 0; i--) {
      const existing = groups[i]
      const duplicate = sameWall(existing.wall, merged.wall)
      const span = existing.wall.kind === merged.wall.kind && !duplicate ? overlappingSpan(existing.wall, merged.wall) : null
      if (!duplicate && !span) continue
      const canonical = existing.wall
      merged = {
        wall: span ? {
          ...canonical,
          a: interpolate(canonical.a, canonical.b, Math.min(0, span[0])),
          b: interpolate(canonical.a, canonical.b, Math.max(1, span[1])),
        } : canonical,
        members: [...existing.members, ...merged.members],
      }
      groups.splice(i, 1)
    }
    groups.push(merged)
  }
  const aliases = new Map<string, { id: string; start: number; end: number }>()
  for (const { wall, members } of groups) for (const member of members) {
    aliases.set(member.id, { id: wall.id, start: parameter(member.a, wall), end: parameter(member.b, wall) })
  }
  return { unique: groups.map(group => group.wall), aliases }
}
export function resolvedWalls(p: Project) {
  const { unique, aliases } = canonicalWalls(p.plan.walls)
  return unique.map(wall => {
    const openings: Opening[] = []
    for (const opening of p.plan.openings) {
      const target = aliases.get(opening.wallId)
      if (target?.id !== wall.id || opening.end <= opening.start) continue
      const from = target.start + (target.end - target.start) * opening.start
      const to = target.start + (target.end - target.start) * opening.end
      const adjusted = {
        ...opening, wallId: wall.id, start: Math.max(0, Math.min(1, Math.min(from, to))),
        end: Math.max(0, Math.min(1, Math.max(from, to))),
      }
      if (!openings.some(o => o.kind === adjusted.kind && Math.abs(o.start - adjusted.start) < .01 && Math.abs(o.end - adjusted.end) < .01)) openings.push(adjusted)
    }
    return { wall, openings }
  })
}
export interface WallPiece { start: number; end: number; bottom: number; top: number }
export function openingVertical(o: Opening, height: number) {
  const bottom = o.kind === 'door' ? 0 : Math.min(Math.max(0, height - .15), measured(o.sill, .9))
  return { bottom, top: Math.min(height, bottom + measured(o.height, o.kind === 'door' ? 2.05 : 1.1)) }
}
export function wallPieces(openings: Opening[], height: number): WallPiece[] {
  const cuts = openings.filter(o => o.end > o.start).map(o => ({ ...o, ...openingVertical(o, height) }))
  const boundaries = [...new Set([0, 1, ...cuts.flatMap(o => [o.start, o.end])])].sort((a, b) => a - b)
  const pieces: WallPiece[] = []
  boundaries.slice(1).forEach((end, index) => {
    const start = boundaries[index]
    const active = cuts.filter(o => o.start < end && o.end > start).sort((a, b) => a.bottom - b.bottom)
    let bottom = 0
    for (const cut of active) {
      if (cut.bottom > bottom) pieces.push({ start, end, bottom, top: cut.bottom })
      bottom = Math.max(bottom, cut.top)
    }
    if (height > bottom) pieces.push({ start, end, bottom, top: height })
  })
  return pieces
}
function intersects(a: Point, b: Point, c: Point, d: Point) {
  const side = (p: Point, q: Point, r: Point) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  return side(a, b, c) * side(a, b, d) < -1e-12 && side(c, d, a) * side(c, d, b) < -1e-12
}
export function invalidBoundary(points: Point[]) {
  return area(points) < .00001 || points.some((a, i) => {
    const b = points[(i + 1) % points.length]
    return hypot(a, b) < .0001 || points.some((c, j) => intersects(a, b, c, points[(j + 1) % points.length]))
  })
}
export function validateGeometry(p: Project) {
  const warnings = [...p.plan.warnings]
  if (p.calibration.source === 'assumed') warnings.push('Scale is assumed. Calibrate against a known distance before relying on dimensions.')
  const missing = p.plan.rooms.filter(r => !r.width || !r.depth)
  if (missing.length) warnings.push(`Recorded dimensions are missing for ${missing.map(r => r.name).join(', ')}. The studio shows geometry-derived dimensions.`)
  for (const room of p.plan.rooms) {
    if (invalidBoundary(room.boundary)) warnings.push(`${room.name} has an invalid boundary and will be omitted from floor generation.`)
  }
  const { unique, aliases } = canonicalWalls(p.plan.walls)
  if (unique.length !== p.plan.walls.length) warnings.push('Duplicate or overlapping wall segments will be combined. Zero-length walls will be omitted.')
  if (unique.some((a, i) => unique.slice(i + 1).some(b => a.kind !== b.kind && overlappingSpan(a, b)))) {
    warnings.push('Some interior and exterior wall segments overlap. Review their endpoints.')
  }
  const walls = resolvedWalls(p)
  if (p.plan.openings.some(o => !aliases.has(o.wallId) || o.end - o.start < .005)) warnings.push('An opening has a missing wall or an invalid span.')
  if (walls.some(({ openings }) => openings.some((a, i) => openings.slice(i + 1).some(b => Math.min(a.end, b.end) - Math.max(a.start, b.start) > .01)))) warnings.push('Some openings overlap on the same wall.')
  const overlapping = p.plan.rooms.some((a, i) => p.plan.rooms.slice(i + 1).some(b => {
    const box = bounds(a.boundary)
    let count = 0
    for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) {
      const pt: Point = [box.minX + (box.maxX - box.minX) * (x + .5) / 8, box.minZ + (box.maxZ - box.minZ) * (y + .5) / 8]
      if (contains(pt, a.boundary) && contains(pt, b.boundary)) count++
    }
    return count >= 3
  }))
  if (overlapping) warnings.push('Some room boundaries overlap significantly.')
  return [...new Set(warnings)]
}
