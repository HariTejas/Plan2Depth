import { catalog, footprint } from '../domain/catalog'
import { bounds, contains, distanceToSegment, interpolate, invalidBoundary, resolvedWalls, thickness, wallHeight, wallPieces, world } from '../domain/geometry'
import type { Point, Project } from '../domain/schema'

export const EYE_HEIGHT = 1.65
const RADIUS = .19
export function obstacles(project: Project) {
  const height = wallHeight(project).value
  const walls = resolvedWalls(project).flatMap(({ wall, openings }) => {
    const a = world(project, wall.a), b = world(project, wall.b)
    return wallPieces(openings, height).filter(piece => piece.bottom < EYE_HEIGHT + .08 && piece.top > .04)
      .map(piece => ({ a: interpolate(a, b, piece.start), b: interpolate(a, b, piece.end), radius: thickness(wall) / 2 + RADIUS }))
  })
  const furniture = project.furniture.filter(item => catalog[item.kind].size[1] * item.scale > .28).map(footprint)
  return (point: Point) => walls.some(wall => distanceToSegment(point, wall.a, wall.b) < wall.radius) ||
    furniture.some(polygon => contains(point, polygon) || polygon.some((a, i) =>
      distanceToSegment(point, a, polygon[(i + 1) % polygon.length]) < RADIUS))
}
export function spawnPoint(project: Project, blocked: ReturnType<typeof obstacles>, roomId?: string): Point | null {
  const rooms = [...project.plan.rooms].sort((a, b) => Number(b.id === roomId) - Number(a.id === roomId))
  for (const room of rooms) {
    if (invalidBoundary(room.boundary)) continue
    const polygon = room.boundary.map(point => world(project, point))
    const b = bounds(polygon)
    const candidates: Point[] = [[(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2]]
    for (let i = 1; i < 10; i++) for (let j = 1; j < 10; j++) {
      candidates.push([b.minX + (b.maxX - b.minX) * i / 10, b.minZ + (b.maxZ - b.minZ) * j / 10])
    }
    const free = candidates.find(point => contains(point, polygon) && !blocked(point))
    if (free) return free
  }
  return null
}
