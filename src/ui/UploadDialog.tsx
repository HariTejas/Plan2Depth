import { useEffect, useRef, useState } from 'react'
import { ArrowRight, FileText, LoaderCircle, Upload, X } from 'lucide-react'
import { extractPage, previewPage, uploadLimit, type Preview } from '../domain/api'
import { initialCalibration } from '../domain/geometry'
import type { Project } from '../domain/schema'
import { PlanView } from './PlanView'

export function UploadDialog({ close, onProject }: { close: () => void; onProject: (project: Project, file: File, image: string, reused: boolean) => void }) {
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState<Preview>()
  const [page, setPage] = useState(1)
  const [busy, setBusy] = useState<'preview' | 'extract'>()
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [limit, setLimit] = useState(20 * 1024 * 1024)
  const input = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const active = useRef<AbortController | null>(null)
  useEffect(() => {
    dialog.current?.showModal()
    let alive = true
    void uploadLimit().then(value => { if (alive) setLimit(value) })
    return () => { alive = false; active.current?.abort(); dialog.current?.close() }
  }, [])

  async function render(next: File, number: number) {
    setPage(number)
    setError('')
    setPreview(undefined)
    active.current?.abort()
    const controller = new AbortController()
    active.current = controller
    setBusy('preview')
    try {
      const result = await previewPage(next, number, controller.signal)
      if (!controller.signal.aborted) setPreview(result)
    } catch (problem) {
      if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : 'The plan could not be opened.')
    } finally {
      if (!controller.signal.aborted) setBusy(undefined)
    }
  }
  function choose(next?: File) {
    if (!next) return
    active.current?.abort()
    setBusy(undefined)
    setPreview(undefined)
    setFile(undefined)
    if (!/\.(pdf|png|jpe?g)$/i.test(next.name)) { setError('Choose a PDF, PNG, JPG, or JPEG file.'); return }
    if (!next.size || next.size > limit) {
      setError(next.size ? `The file exceeds the ${limit / 1024 ** 2} MB limit.` : 'The selected file is empty.')
      return
    }
    setFile(next)
    void render(next, 1)
  }
  async function analyze() {
    if (!file || !preview || busy) return
    const controller = new AbortController()
    active.current = controller
    setBusy('extract')
    setError('')
    try {
      const { plan, aspect, reused } = await extractPage(file, page, controller.signal)
      if (controller.signal.aborted) return
      const id = crypto.randomUUID()
      const project: Project = {
        version: 1, id, name: file.name.replace(/\.[^.]+$/, '').slice(0, 100) || 'Untitled floor plan', demo: false, sourceId: id,
        page, aspect, plan, calibration: initialCalibration({ plan, aspect }), manualHeight: null, appearance: {},
        wallColors: {}, lighting: { mode: 'Day', brightness: 1 }, furniture: [], stage: 'review', updated: Date.now(),
      }
      onProject(project, file, preview.image, reused)
    } catch (problem) {
      if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : 'Gemini could not analyze this page.')
    } finally {
      if (!controller.signal.aborted) setBusy(undefined)
    }
  }
  return <dialog ref={dialog} className="upload-dialog" onCancel={event => { event.preventDefault(); close() }} aria-labelledby="upload-title">
    <header className="dialog-header"><div><h2 id="upload-title">Upload floor plan</h2><p>Choose a single-floor residential plan with straight walls.</p></div>
      <button className="icon-button" title="Close" aria-label="Close upload" onClick={close}><X size={19} /></button>
    </header>
    <div className="dialog-body">
      <input ref={input} type="file" accept=".pdf,.png,.jpg,.jpeg" hidden onChange={event => {
        choose(event.target.files?.[0]); event.currentTarget.value = ''
      }} />
      {!file ? <button className={`drop-area ${dragging ? 'dragging' : ''}`} onClick={() => input.current?.click()}
        onDragOver={e => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)}
        onDrop={event => { event.preventDefault(); setDragging(false); choose(event.dataTransfer.files[0]) }}>
        <span className="action-icon"><Upload size={20} /></span>
        <strong>Drop a floor plan here or browse files</strong><span>PDF, PNG, JPG, or JPEG · up to {limit / 1024 ** 2} MB</span>
      </button> :
        <div className="selected-file">
          <FileText size={18} /><span>{file.name}</span>
          <button className="button ghost small" onClick={() => input.current?.click()} disabled={!!busy}>Replace</button>
        </div>}
      {preview && file && <div className="upload-preview">
        {preview.pages > 1 && <label className="page-select">PDF page
          <select value={page} disabled={!!busy} onChange={e => void render(file, Number(e.target.value))}>
            {Array.from({ length: preview.pages }, (_, index) => <option key={index} value={index + 1}>{index + 1} of {preview.pages}</option>)}
          </select></label>}
        <PlanView key={page} image={preview.image} aspect={preview.width / preview.height} overlay={false} />
      </div>}
      {busy && <div className="processing" role="status"><LoaderCircle className="spinner" size={18} />
        {busy === 'preview' ? 'Rendering floor plan…' : preview?.savedAnalysis ? 'Opening saved geometry…' : 'Gemini is tracing the selected page…'}</div>}
      {preview?.savedAnalysis && !busy && <p className="saved-analysis">Analysis is saved for this page. Opening it uses no Gemini credits.</p>}
      {error && <div className="error-panel" role="alert">{error}
        {file && !preview && <button className="button secondary small" onClick={() => void render(file, page)}>Retry preview</button>}
      </div>}
    </div>
    <footer className="dialog-footer">
      <button className="button secondary" onClick={close}>Cancel</button>
      <button className="button primary" disabled={!preview || !!busy} onClick={() => void analyze()}>
        {preview?.savedAnalysis ? 'Use saved analysis' : error && preview ? 'Retry analysis' : 'Analyze floor plan'} <ArrowRight size={16} />
      </button>
    </footer>
  </dialog>
}
