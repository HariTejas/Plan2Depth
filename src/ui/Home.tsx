import { lazy, Suspense, useMemo, useState } from 'react'
import { ArrowRight, Box, ChevronRight, FileInput, FolderOpen, Upload } from 'lucide-react'
import { createDemo } from '../domain/demo'
import type { ProjectSummary } from '../domain/storage'
import { PlanView } from './PlanView'

const Viewport = lazy(() => import('../scene/Viewport'))

export function Brand({ onClick }: { onClick?: () => void }) {
  const content = <><span className="plan-mark" aria-hidden="true" /><span>Plan2Depth</span></>
  return onClick ? <button className="brand" onClick={onClick} title="Go to projects">{content}</button> : <div className="brand">{content}</div>
}
export function Home({ projects, onUpload, onDemo, onImport, onOpen }: {
  projects: ProjectSummary[]; onUpload: () => void; onDemo: () => void; onImport: () => void; onOpen: (id: string) => void
}) {
  const demo = useMemo(createDemo, [])
  const [preview, setPreview] = useState<'Dollhouse' | 'Plan'>('Dollhouse')
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  return <div className="home">
    <header className="home-header">
      <div className="page-width home-nav"><Brand /></div>
    </header>
    <main className="page-width home-main">
      <div className="project-actions">
        <h1>Projects</h1>
        <div className="home-actions">
          <button className="button secondary" onClick={onImport}><FileInput size={16} /> Import project</button>
          <button className="button primary" onClick={onUpload}><Upload size={16} /> Upload floor plan</button>
        </div>
      </div>
      <figure className="home-preview">
        <figcaption>
          <p className="sample-label">Sample project</p>
          <h2>{demo.name}</h2>
          <p className="sample-details">2 bedrooms &middot; 6 rooms &middot; 96 m&sup2;</p>
          <button className="button demo-button" onClick={onDemo}>Try demo <ArrowRight size={16} /></button>
        </figcaption>
        <div className="preview-canvas">
          {preview === 'Plan' ? <PlanView compact image="/courtyard-plan.svg" aspect={demo.aspect} overlay={false} /> :
            <Suspense fallback={<div className="viewport-fallback">Loading preview…</div>}>
              <Viewport project={demo} mode="Dollhouse" readonly requestExport={false} reset={0} speed={2} transform="move" />
            </Suspense>}
        </div>
        <div className="segments preview-modes" role="group" aria-label="Demo preview mode">
          <button aria-pressed={preview === 'Dollhouse'} onClick={() => setPreview('Dollhouse')}>3D</button>
          <button aria-pressed={preview === 'Plan'} onClick={() => setPreview('Plan')}>Plan</button>
        </div>
      </figure>
      <section className="recent-projects" aria-labelledby="recent-heading">
        <div className="project-list-heading">
          <h2 id="recent-heading">Recent projects</h2><span>Saved on this device</span>
        </div>
        {projects.length ? <ul className="project-list">{projects.map(project => {
          const Icon = project.demo ? Box : FolderOpen
          const updated = new Date(project.updated)
          return <li key={project.id}>
            <button onClick={() => onOpen(project.id)} title={project.name}>
              <Icon size={18} aria-hidden="true" />
              <strong>{project.name}</strong>
              <span>{project.demo ? 'Demo project' : 'Floor plan project'}</span>
              <time>{Number.isFinite(updated.getTime()) ? dateFormat.format(updated) : 'Date unavailable'}</time>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </li>
        })}</ul> : <p className="recent-empty">No saved projects yet. Open the demo or upload a floor plan to get started.</p>}
      </section>
    </main>
  </div>
}
