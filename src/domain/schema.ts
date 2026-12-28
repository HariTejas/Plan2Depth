import { z } from 'zod'

export const point = z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)])
export const units = ['m', 'cm', 'ft', 'in'] as const
const measure = z.object({ value: z.number().positive().max(10000), unit: z.enum(units), source: z.enum(['extracted', 'estimated', 'manual']) })
const id = z.string().min(1).max(80)
const label = z.string().min(1).max(100)
const room = z.object({
  id, name: label, type: label, boundary: z.array(point).min(3).max(80),
  width: measure.nullable(), depth: measure.nullable(),
})
const wall = z.object({
  id, a: point, b: point, kind: z.enum(['interior', 'exterior']), thickness: measure.nullable(),
})
const opening = z.object({
  id, wallId: id, kind: z.enum(['door', 'window']), start: z.number().min(0).max(1),
  end: z.number().min(0).max(1), height: measure.nullable(), sill: measure.nullable(),
})
export const planSchema = z.object({
  rooms: z.array(room).min(1).max(60), walls: z.array(wall).min(1).max(240),
  openings: z.array(opening).max(160),
  buildingWidth: measure.nullable(), buildingDepth: measure.nullable(), wallHeight: measure.nullable(),
  warnings: z.array(z.string().max(400)).max(30),
}).refine(plan => {
  const ids = [...plan.rooms, ...plan.walls, ...plan.openings].map(element => element.id)
  return new Set(ids).size === ids.length
}, 'Structural IDs must be unique')

export const floors = ['Wood', 'Marble', 'Ceramic', 'Concrete', 'Carpet'] as const
const color = z.string().regex(/^#[0-9a-f]{6}$/i)
const appearance = z.object({
  color, floor: z.enum(floors), intensity: z.number().min(0).max(3), light: z.boolean(),
  temperature: z.enum(['Warm', 'Neutral', 'Cool']),
})
export const furnitureKinds = ['single-bed', 'double-bed', 'sofa', 'armchair', 'coffee-table', 'dining-table', 'dining-chair', 'wardrobe', 'desk', 'office-chair', 'tv-cabinet', 'fridge'] as const
const furniture = z.object({
  id, kind: z.enum(furnitureKinds), x: z.number().min(-500).max(500), z: z.number().min(-500).max(500),
  angle: z.number().min(-Math.PI * 2).max(Math.PI * 2), scale: z.number().min(.25).max(3),
})
const calibration = z.object({
  widthMetres: z.number().positive().max(500), source: z.enum(['calibrated', 'extracted', 'assumed']),
  points: z.tuple([point, point]).optional(),
})
export const projectSchema = z.object({
  version: z.literal(1), id, name: label, demo: z.boolean(), sourceId: id.nullable(),
  page: z.number().int().min(1).max(500), aspect: z.number().min(.01).max(100),
  plan: planSchema, calibration, manualHeight: z.number().min(.5).max(15).nullable(),
  appearance: z.record(z.string(), appearance), wallColors: z.record(z.string(), color),
  lighting: z.object({ mode: z.enum(['Day', 'Night']), brightness: z.number().min(0).max(3) }),
  furniture: z.array(furniture).max(250), stage: z.enum(['review', 'studio']),
  updated: z.number().nonnegative(),
}).refine(p => new Set(p.furniture.map(item => item.id)).size === p.furniture.length, 'Furniture IDs must be unique')

export type Point = z.infer<typeof point>
export type Unit = typeof units[number]
export type Measure = z.infer<typeof measure>
export type Plan = z.infer<typeof planSchema>
export type Room = z.infer<typeof room>
export type Wall = z.infer<typeof wall>
export type Opening = z.infer<typeof opening>
export type Project = z.infer<typeof projectSchema>
export type Appearance = z.infer<typeof appearance>
export type Furniture = z.infer<typeof furniture>
export type FurnitureKind = typeof furnitureKinds[number]
export type Floor = typeof floors[number]
