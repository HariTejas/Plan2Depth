import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { X } from 'lucide-react'
import { createDemo, DEMO_ID } from './domain/demo'
import type { Project } from './domain/schema'
import { deserialize, getSource, listProjects, loadProject, putSource, saveBaseline } from './domain/storage'
import { Home } from './ui/Home'
import { UploadDialog } from './ui/UploadDialog'
import './styles.css'

const Studio = lazy(() => import('./ui/Studio'))
function App() {
  const [project, setProject] = useState<Project>()
  const [image, setImage] = useState<string>()
  const [upload, setUpload] = useState(false)
  const [notice, setNotice] = useState('')
  const [session, setSession] = useState(0)
  const importer = useRef<HTMLInputElement>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const notify = useCallback((message: string) => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    setNotice(message)
    noticeTimer.current = setTimeout(() => setNotice(''), 6500)
  }, [])
  useEffect(() => () => clearTimeout(noticeTimer.current), [])
  function enter(next: Project, preview?: string) {
    setImage(preview)
    setProject(next)
    setSession(value => value + 1)
    try { saveBaseline(next) } catch { notify('There was no room to save the original project snapshot.') }
  }
  function open(id: string) {
    try { enter(loadProject(id)) }
    catch { notify('This saved project could not be read. Try importing a valid project JSON.') }
  }
  function demo() {
    if (listProjects().some(p => p.id === DEMO_ID)) open(DEMO_ID)
    else enter(createDemo())
  }
  useEffect(() => {
    if (!project?.sourceId || image) return
    let active = true
    void getSource(project.sourceId).then(source => {
      if (active && source) setImage(source.image)
      else if (active) notify('The original image is unavailable on this device. You can still edit the saved geometry.')
    }).catch(() => {
      if (active) notify('Could not read the original plan from browser storage.')
    })
    return () => { active = false }
  }, [project, image, notify])

  async function importProject(file?: File) {
    if (!file) return
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('Project JSON exceeds the 5 MB import limit.')
      const imported = deserialize(await file.text())
      enter({ ...imported, id: crypto.randomUUID(), updated: Date.now() })
    } catch (error) {
      notify(error instanceof Error && error.message.includes('import limit') ? error.message : 'This JSON file is not a valid Plan2Depth project.')
    }
  }
  return <>
    {project ? <Suspense fallback={<div className="viewport-fallback">Opening studio…</div>}>
      <Studio key={session} initial={project} sourceImage={image} notify={notify}
        home={() => { setProject(undefined); setImage(undefined) }} upload={() => setUpload(true)} />
    </Suspense> : <Home projects={listProjects()} onDemo={demo} onOpen={open} onUpload={() => setUpload(true)} onImport={() => importer.current?.click()} />}
    <input hidden type="file" ref={importer} accept=".json,application/json" aria-label="Import project JSON" onChange={event => {
      void importProject(event.target.files?.[0]); event.currentTarget.value = ''
    }} />
    {upload && <UploadDialog close={() => setUpload(false)} onProject={(next, file, preview, reused) => {
      setUpload(false)
      enter(next, preview)
      if (reused) notify('Opened saved analysis. No Gemini credits used.')
      void putSource(next.id, { file, image: preview }).catch(() =>
        notify('The original plan could not be saved in this browser. It will remain visible during this session.'))
    }} />}
    {notice && <div className="toast" role="status"><span>{notice}</span><button className="icon-button" aria-label="Dismiss message" onClick={() => setNotice('')}><X size={16} /></button></div>}
  </>
}
createRoot(document.getElementById('root')!).render(<App />)
