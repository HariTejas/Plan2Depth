import { useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { catalog, type Part } from '../domain/catalog'
import { furnitureKinds, type FurnitureKind } from '../domain/schema'

function faces(part: Part) {
  const [x, y, z] = part.position, [w, h, d] = part.size
  const project = (a: number, b: number, c: number) => [(a - c) * .88, (a + c) * .36 - b]
  const nodes = [
    project(x - w / 2, y + h / 2, z - d / 2), project(x + w / 2, y + h / 2, z - d / 2),
    project(x + w / 2, y + h / 2, z + d / 2), project(x - w / 2, y + h / 2, z + d / 2),
    project(x + w / 2, y - h / 2, z - d / 2), project(x + w / 2, y - h / 2, z + d / 2),
    project(x - w / 2, y - h / 2, z + d / 2),
  ]
  return [[1, 2, 5, 4], [3, 2, 5, 6], [0, 1, 2, 3]].map(face => face.map(i => nodes[i].join(',')).join(' '))
}
function Thumbnail({ kind }: { kind: FurnitureKind }) {
  const item = catalog[kind]
  const span = Math.max(...item.size) * 1.7
  const sorted = [...item.parts].sort((a, b) => {
    const depth = (p: Part) => p.position[0] + p.position[2] + p.position[1] * 1.7
    return depth(a) - depth(b)
  })
  return <svg viewBox={`${-span / 2} ${-span / 2 - item.size[1] * .35} ${span} ${span}`} aria-hidden="true">
    {sorted.map((part, i) => faces(part).map((points, j) =>
      <g key={i + '-' + j}><polygon points={points} fill={part.color} /><polygon points={points} fill={j === 2 ? '#fff' : '#253328'} opacity={[.2, .1, .16][j]} /></g>))}
  </svg>
}
export function FurnitureCatalog({ placing, place }: { placing?: FurnitureKind; place: (kind: FurnitureKind) => void }) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All categories')
  const categories = ['All categories', ...new Set(Object.values(catalog).map(item => item.category))]
  return <div className="catalog">
    <label className="search-field"><Search size={15} /><input aria-label="Search furniture" placeholder="Search furniture" value={search} onChange={e => setSearch(e.target.value)} /></label>
    <select aria-label="Furniture category" value={category} onChange={e => setCategory(e.target.value)}>{categories.map(c => <option key={c}>{c}</option>)}</select>
    <div className="catalog-grid">{furnitureKinds.filter(kind => {
      const item = catalog[kind]
      return (category === 'All categories' || category === item.category) && item.name.toLowerCase().includes(search.trim().toLowerCase())
    }).map(kind => {
      const item = catalog[kind]
      return <button key={kind} className="catalog-item" draggable aria-pressed={placing === kind} title={`Place ${item.name}`} onClick={() => place(kind)}
        onDragStart={e => { e.dataTransfer.setData('application/x-architwin-furniture', kind); e.dataTransfer.effectAllowed = 'copy' }}>
        <div className="catalog-thumb"><Thumbnail kind={kind} /><Plus size={13} /></div>
        <strong>{item.name}</strong><small>{item.size[0]} × {item.size[2]} m</small>
      </button>
    })}</div>
    <p className="field-note">Select an item, then click a room floor to place it.</p>
  </div>
}
