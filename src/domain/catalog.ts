import { contains, distanceToSegment, interpolate, resolvedWalls, world } from './geometry'
import type { Furniture, FurnitureKind, Point, Project } from './schema'

type XYZ = [number, number, number]
export type Part = { position: XYZ; size: XYZ; color: string; shape?: 'cylinder' }
type CatalogEntry = { name: string; category: string; size: XYZ; parts: Part[] }
const wood = '#98704f', dark = '#493f35', cream = '#e5d6b9', linen = '#b9ad91', steel = '#a6aaa3'
const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: string): Part =>
  ({ position: [x, y, z], size: [w, h, d], color })
const cylinder = (x: number, y: number, z: number, diameter: number, h: number, color: string): Part =>
  ({ ...box(x, y, z, diameter, h, diameter, color), shape: 'cylinder' })
const legs = (w: number, d: number, h: number, color = dark) => [-1, 1].flatMap(x => [-1, 1].map(z => box(x * (w / 2 - .07), h / 2, z * (d / 2 - .07), .06, h, .06, color)))
const bed = (w: number, count: number): Part[] => [
  box(0, .19, 0, w, .27, 2.08, wood), box(0, .37, .02, w - .05, .17, 1.99, cream),
  box(0, .49, .28, w - .04, .09, 1.39, '#8a9a7d'), box(0, .46, -.99, w, .92, .1, wood),
  ...Array.from({ length: count }, (_, i) => box((i - (count - 1) / 2) * w / count, .51, -.66, w / count - .13, .12, .35, '#f0e5d2')),
]
const seat = (w: number, color: string): Part[] => [
  ...legs(w, .82, .13), box(0, .26, 0, w, .27, .82, color), box(0, .46, .03, w - .24, .17, .64, color),
  box(0, .64, -.34, w, .44, .16, color), ...[-1, 1].map(x => box(x * (w / 2 - .065), .51, .02, .13, .26, .76, color)),
]
const table = (w: number, h: number, d: number, color: string): Part[] =>
  [...legs(w, d, h - .07), box(0, h - .035, 0, w, .07, d, color)]
export const catalog: Record<FurnitureKind, CatalogEntry> = {
  'single-bed': { name: 'Single bed', category: 'Bedroom', size: [1.02, .92, 2.08], parts: bed(1.02, 1) },
  'double-bed': { name: 'Double bed', category: 'Bedroom', size: [1.68, .92, 2.08], parts: bed(1.68, 2) },
  sofa: { name: 'Sofa', category: 'Living', size: [2.16, .86, .82], parts: seat(2.16, '#82937d') },
  armchair: { name: 'Armchair', category: 'Living', size: [.89, .86, .82], parts: seat(.89, '#b37e63') },
  'coffee-table': { name: 'Coffee table', category: 'Living', size: [1.02, .42, .64], parts: [
    box(0, .38, 0, 1.02, .08, .64, wood), ...legs(1.02, .64, .34), box(.12, .437, -.06, .26, .034, .18, '#d4bf8e'),
  ] },
  'dining-table': { name: 'Dining table', category: 'Dining', size: [1.55, .75, .85], parts: table(1.55, .75, .85, '#b08a65') },
  'dining-chair': { name: 'Dining chair', category: 'Dining', size: [.48, .89, .5], parts: [
    ...table(.48, .46, .5, wood), box(0, .666, -.21, .44, .41, .07, '#a58365'), box(0, .48, .015, .41, .04, .4, linen),
  ] },
  wardrobe: { name: 'Wardrobe', category: 'Bedroom', size: [1.42, 2.04, .62], parts: [
    box(0, 1.02, -.02, 1.42, 2.04, .56, wood), ...[-1, 1].flatMap(x => [
      box(x * .35, 1.03, .275, .68, 1.91, .06, '#b99673'), box(x * .075, 1.05, .312, .025, .25, .025, dark),
    ]),
  ] },
  desk: { name: 'Study desk', category: 'Office', size: [1.22, .75, .6], parts: [
    ...table(1.22, .75, .6, '#aa8462'), box(.38, .42, -.02, .34, .55, .49, wood),
    box(.38, .54, .234, .15, .024, .02, dark), box(.38, .35, .234, .15, .024, .02, dark),
  ] },
  'office-chair': { name: 'Office chair', category: 'Office', size: [.62, .95, .62], parts: [
    cylinder(0, .07, 0, .62, .1, dark), cylinder(0, .25, 0, .10, .35, steel),
    box(0, .47, .015, .5, .12, .48, '#63716b'), box(0, .72, -.21, .47, .46, .105, '#63716b'),
  ] },
  'tv-cabinet': { name: 'TV cabinet', category: 'Living', size: [1.56, 1.12, .42], parts: [
    ...legs(1.56, .42, .1), box(0, .27, 0, 1.56, .34, .42, wood),
    box(0, .49, -.03, .37, .1, .1, dark), box(0, .81, -.05, 1.12, .62, .055, '#333a37'),
  ] },
  fridge: { name: 'Refrigerator', category: 'Kitchen', size: [.73, 1.85, .69], parts: [
    box(0, .925, -.022, .73, 1.85, .61, steel), box(0, 1.47, .301, .71, .73, .055, '#c5cac4'),
    box(0, .58, .301, .71, 1.01, .055, '#c5cac4'), box(-.24, .92, .338, .04, .19, .026, dark),
    box(-.24, 1.27, .338, .04, .16, .026, dark),
  ] },
}
export function footprint(item: Furniture): Point[] {
  const [w, , d] = catalog[item.kind].size
  const c = Math.cos(item.angle), s = Math.sin(item.angle)
  return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, z]) => [
    item.x + (c * x + s * z) * item.scale / 2, item.z + (-s * x + c * z) * item.scale / 2,
  ])
}
export function placementWarnings(p: Project, item: Furniture) {
  const corners = footprint(item)
  const samples: Point[] = [[item.x, item.z], ...corners, ...corners.map((a, i) => interpolate(a, corners[(i + 1) % corners.length], .5))]
  const rooms = p.plan.rooms.map(r => r.boundary.map(pt => world(p, pt)))
  const warnings = []
  if (!rooms.some(room => samples.every(pt => contains(pt, room)))) warnings.push('Furniture extends outside a single room boundary.')
  if (resolvedWalls(p).some(({ wall, openings }) => {
    const a = world(p, wall.a), b = world(p, wall.b)
    const cuts = [0, 1, ...openings.filter(o => o.kind === 'door').flatMap(o => [o.start, o.end])].sort((x, y) => x - y)
    return cuts.slice(1).some((end, index) => {
      const start = cuts[index], mid = (start + end) / 2
      if (openings.some(o => o.kind === 'door' && o.start < mid && o.end > mid)) return false
      const c = interpolate(a, b, start), d = interpolate(a, b, end)
      const margin = (wall.kind === 'exterior' ? .11 : .065)
      return samples.some(pt => distanceToSegment(pt, c, d) < margin) || [c, d, interpolate(c, d, .5)].some(pt => contains(pt, corners))
    })
  })) warnings.push('Furniture may intersect a wall.')
  return warnings
}
