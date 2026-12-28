import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'
import type { Floor } from '../domain/schema'

export const floorColors: Record<Floor, string> = {
  Wood: '#ad8968', Marble: '#dfddd3', Ceramic: '#bfc5b6', Concrete: '#a8aaa1', Carpet: '#b7a68e',
}
const textures = new Map<Floor, CanvasTexture>()
export function floorTexture(floor: Floor) {
  const cached = textures.get(floor)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const context = canvas.getContext('2d')!
  context.fillStyle = floorColors[floor]
  context.fillRect(0, 0, 256, 256)
  let seed = 314159
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  if (floor === 'Wood') {
    for (let row = 0; row < 6; row++) {
      const y = row * 256 / 6
      context.fillStyle = row % 2 ? '#b48f6c' : '#a9825e'
      context.fillRect(0, y, 256, 256 / 6)
      context.fillStyle = '#856348'
      context.fillRect(0, y, 256, 1)
      context.fillRect(row * 83 % 256, y, 1, 256 / 6)
    }
  }
  if (floor === 'Ceramic' || floor === 'Marble') {
    context.strokeStyle = floor === 'Marble' ? '#bbbdb5' : '#989e92'
    context.lineWidth = 2
    context.strokeRect(0, 0, 256, 256)
    context.strokeRect(0, 0, 128, 128)
    context.strokeRect(128, 128, 128, 128)
    if (floor === 'Marble') {
      for (let i = 0; i < 9; i++) {
        const y = random() * 270 - 100
        context.strokeStyle = 'rgba(138,145,138,.26)'
        context.beginPath()
        context.moveTo(0, y)
        context.bezierCurveTo(65, y + 35, 90, y - 20, 256, y + 120)
        context.stroke()
      }
    }
  }
  for (let i = 0; i < (floor === 'Carpet' ? 3800 : 1400); i++) {
    context.fillStyle = random() > .55 ? 'rgba(255,255,240,.13)' : 'rgba(59,47,38,.12)'
    const length = floor === 'Wood' ? 5 + random() * 38 : 1 + random() * 2
    context.fillRect(random() * 256, random() * 256, length, 1)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.anisotropy = 4
  texture.name = `${floor} · procedural finish`
  textures.set(floor, texture)
  return texture
}
