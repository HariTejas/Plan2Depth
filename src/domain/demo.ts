import { DEFAULT_APPEARANCE } from './geometry'
import { projectSchema, type Furniture, type Measure, type Opening, type Plan, type Point, type Project, type Room, type Wall } from './schema'

const width = 14, depth = 10
const pt = (x: number, z: number): Point => [(x + 1) / width, (z + 1) / depth]
const m = (value: number): Measure => ({ value, unit: 'm', source: 'extracted' })
function room(id: string, name: string, type: string, corners: Point[], w: number, d: number): Room {
  return { id, name, type, boundary: corners.map(([x, z]) => pt(x, z)), width: m(w), depth: m(d) }
}
const rect = (x: number, z: number, w: number, d: number): Point[] => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]]
const rooms = [
  room('living', 'Living room', 'Living', rect(0, 3.4, 5, 4.6), 5, 4.6),
  room('dining', 'Dining area', 'Dining', [[5, 3.4], [12, 3.4], [12, 5.6], [9, 5.6], [9, 8], [5, 8]], 7, 4.6),
  room('kitchen', 'Kitchen', 'Kitchen', rect(8, 0, 4, 3.4), 4, 3.4),
  room('primary', 'Primary bedroom', 'Bedroom', rect(0, 0, 4, 3.4), 4, 3.4),
  room('guest', 'Second bedroom', 'Bedroom', rect(4, 0, 4, 3.4), 4, 3.4),
  room('bath', 'Bathroom', 'Bathroom', rect(9, 5.6, 3, 2.4), 3, 2.4),
]
const walls: Wall[] = []
function wall(id: string, a: Point, b: Point, kind: Wall['kind'] = 'interior') {
  walls.push({ id, a: pt(...a), b: pt(...b), kind, thickness: m(kind === 'exterior' ? .22 : .13) })
}
wall('north', [0, 0], [12, 0], 'exterior')
wall('east', [12, 0], [12, 8], 'exterior')
wall('south', [0, 8], [12, 8], 'exterior')
wall('west', [0, 0], [0, 8], 'exterior')
wall('bed-divide', [4, 0], [4, 3.4])
wall('kitchen-divide', [8, 0], [8, 3.4])
wall('primary-entry', [0, 3.4], [4, 3.4])
wall('second-entry', [4, 3.4], [8, 3.4])
wall('kitchen-entry', [8, 3.4], [12, 3.4])
wall('living-wing', [5, 3.4], [5, 4.25])
wall('bath-west', [9, 5.6], [9, 8])
wall('bath-north', [9, 5.6], [12, 5.6])
const openings: Opening[] = []
function opening(id: string, wallId: string, kind: Opening['kind'], start: number, end: number) {
  openings.push({ id, wallId, kind, start, end, height: null, sill: null })
}
opening('entry', 'south', 'door', .56, .65)
opening('living-light', 'south', 'window', .11, .29)
opening('bath-light', 'south', 'window', .83, .92)
opening('primary-light', 'north', 'window', .08, .24)
opening('guest-light', 'north', 'window', .43, .56)
opening('kitchen-light', 'north', 'window', .75, .92)
opening('dining-light', 'east', 'window', .47, .64)
opening('living-west-light', 'west', 'window', .61, .78)
opening('primary-door', 'primary-entry', 'door', .66, .91)
opening('guest-door', 'second-entry', 'door', .25, .51)
opening('kitchen-door', 'kitchen-entry', 'door', .34, .68)
opening('bath-door', 'bath-north', 'door', .13, .43)

export const demoPlan: Plan = {
  rooms, walls, openings, buildingWidth: m(12), buildingDepth: m(8), wallHeight: null, warnings: [],
}
function item(kind: Furniture['kind'], x: number, z: number, degrees = 0): Furniture {
  return { id: 'demo-' + kind, kind, x: x - 6, z: z - 4, angle: degrees * Math.PI / 180, scale: 1 }
}
const furniture = [
  item('double-bed', 1.4, 1.46), item('single-bed', 5.3, 1.45),
  item('wardrobe', 3.45, 1.05, 90), item('desk', 7.4, 1.42, -90), item('office-chair', 6.85, 1.42, 90),
  item('fridge', 11.46, .62, -90), item('sofa', 2.05, 6.95, 180),
  item('coffee-table', 2.06, 5.83), item('armchair', 3.63, 5.96, -70), item('tv-cabinet', 2.02, 3.81, 180),
  item('dining-table', 7.12, 5.53, 90), item('dining-chair', 6.45, 5.53, 90),
  { ...item('dining-chair', 7.79, 5.53, -90), id: 'demo-dining-chair-2' },
]
export const DEMO_ID = 'courtyard-demo'
export function createDemo(): Project {
  return projectSchema.parse({
    version: 1, id: DEMO_ID, name: 'Courtyard Apartment', demo: true, sourceId: null, page: 1, aspect: width / depth,
    plan: demoPlan, calibration: { widthMetres: width, source: 'extracted' }, manualHeight: null,
    appearance: Object.fromEntries(rooms.map((r, i) => [r.id, {
      ...DEFAULT_APPEARANCE, color: ['#dddcc8', '#e7deca', '#cdd8c4', '#ded2bf', '#dbd9c8', '#d3dfd9'][i],
      floor: ['Wood', 'Wood', 'Ceramic', 'Wood', 'Carpet', 'Ceramic'][i],
    }])),
    wallColors: {}, lighting: { mode: 'Day', brightness: 1 }, furniture, stage: 'studio', updated: Date.now(),
  })
}
