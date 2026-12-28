import { describe, expect, it } from 'vitest'
import { createDemo } from './demo'
import { calibrate, DEFAULT_HEIGHT, initialCalibration, meters, resolvedWalls, validateGeometry, wallHeight, wallPieces } from './geometry'
import { deserialize, serialize } from './storage'
import { obstacles, spawnPoint } from '../scene/walk'

describe('measurements', () => {
  it('converts metres, centimetres, feet and inches', () => {
    expect(meters(2, 'm')).toBe(2)
    expect(meters(200, 'cm')).toBe(2)
    expect(meters(9, 'ft')).toBeCloseTo(2.7432, 10)
    expect(meters(108, 'in')).toBeCloseTo(2.7432, 10)
  })
  it('uses exactly 2.7432 m when wall height is missing or estimated', () => {
    const p = createDemo()
    expect(DEFAULT_HEIGHT).toBe(2.7432)
    expect(wallHeight(p).value).toBe(2.7432)
    p.plan.wallHeight = { value: 3, unit: 'm', source: 'estimated' }
    expect(wallHeight(p).value).toBe(2.7432)
  })
  it('uses explicit wall height and prioritizes a manual override', () => {
    const p = createDemo()
    p.plan.wallHeight = { value: 300, unit: 'cm', source: 'extracted' }
    expect(wallHeight(p)).toEqual({ value: 3, source: 'Extracted' })
    p.manualHeight = 2.6
    expect(wallHeight(p)).toEqual({ value: 2.6, source: 'Manual' })
  })
  it('calibrates vertical and diagonal distances using the image aspect ratio', () => {
    expect(calibrate([0, 0], [0, .5], 2, 250, 'cm')).toBe(10)
    expect(calibrate([0, 0], [.3, .8], 2, 5, 'm')).toBe(10)
    expect(() => calibrate([0, 0], [0, 0], 2, 5, 'm')).toThrow()
    expect(() => calibrate([0, 0], [.3, .8], 2, -1, 'm')).toThrow()
    const suggested = initialCalibration(createDemo())
    expect(suggested.source).toBe('extracted')
    expect(suggested.widthMetres).toBeCloseTo(14, 10)
  })
})
describe('geometry', () => {
  it('reports invalid rooms, duplicate walls, and dangling openings', () => {
    const p = createDemo()
    expect(validateGeometry(p)).toEqual([])
    p.plan.rooms[0].boundary = [[0, 0], [1, 1], [0, 1], [1, 0]]
    p.plan.walls.push({ ...p.plan.walls[0], id: 'repeat-wall', a: p.plan.walls[0].b, b: p.plan.walls[0].a })
    p.plan.openings[0].wallId = 'absent'
    expect(validateGeometry(p).join(' ')).toMatch(/invalid boundary.*Duplicate.*missing wall/)
    expect(resolvedWalls(p)).toHaveLength(p.plan.walls.length - 1)
  })
  it('keeps clear space at doors and creates window sills and lintels', () => {
    const p = createDemo()
    const south = resolvedWalls(p).find(w => w.wall.id === 'south')!
    const pieces = wallPieces(south.openings, DEFAULT_HEIGHT)
    expect(pieces.filter(piece => piece.start < .60 && piece.end > .60)).toEqual([
      { start: .56, end: .65, bottom: 2.05, top: DEFAULT_HEIGHT },
    ])
    expect(pieces.filter(piece => piece.start < .2 && piece.end > .2)).toEqual([
      { start: .11, end: .29, bottom: 0, top: .9 },
      { start: .11, end: .29, bottom: 2, top: DEFAULT_HEIGHT },
    ])
    const blocked = obstacles(p)
    expect(blocked([1.25, 4])).toBe(false)
    expect(blocked([-3.6, 4])).toBe(true)
    expect(spawnPoint(p, blocked, 'living')).toBeTruthy()
  })
  it('combines overlapping wall traces and maps reversed openings to the merged wall', () => {
    const p = createDemo()
    p.plan.walls = [
      { id: 'first', a: [.1, .2], b: [.6, .2], kind: 'interior', thickness: null },
      { id: 'second', a: [.9, .2], b: [.4, .2], kind: 'interior', thickness: null },
    ]
    p.plan.openings = [{ id: 'door', wallId: 'second', kind: 'door', start: .2, end: .4, height: null, sill: null }]
    const segments = resolvedWalls(p)
    expect(segments).toHaveLength(1)
    expect(segments[0].wall.b[0]).toBeCloseTo(.9)
    expect(segments[0].openings[0].start).toBeCloseTo(.75)
    expect(segments[0].openings[0].end).toBeCloseTo(.875)
  })
})
describe('project serialization', () => {
  it('round-trips finishes, scale, lights and furniture, and rejects malformed data', () => {
    const p = createDemo()
    p.furniture[0].angle = 1
    p.lighting.mode = 'Night'
    p.manualHeight = 2.9
    expect(deserialize(serialize(p))).toEqual(p)
    expect(() => deserialize('{"version": 1}')).toThrow()
    const broken = { ...p, furniture: [{ ...p.furniture[0], kind: 'unknown' }] }
    expect(() => deserialize(JSON.stringify(broken))).toThrow()
  })
})
