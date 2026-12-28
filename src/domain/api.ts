import { planSchema } from './schema'

export const apiBase = (import.meta.env.VITE_API_BASE ?? '').replace(/\/$/, '')
export interface Preview { image: string; width: number; height: number; pages: number; savedAnalysis?: boolean }
export async function uploadLimit() {
  try {
    const response = await fetch(apiBase + '/api/health', { signal: AbortSignal.timeout(3000) })
    const data = await response.json()
    if (typeof data.maxUploadBytes === 'number' && data.maxUploadBytes > 0) return data.maxUploadBytes
  } catch { /* The upload endpoint supplies the actionable connection error. */ }
  return 20 * 1024 * 1024
}
async function send(file: File, page: number, method: string, signal?: AbortSignal) {
  const data = new FormData()
  data.append('file', file, file.name)
  data.append('page', String(page))
  let response
  try {
    response = await fetch(apiBase + '/api/' + method, { method: 'POST', body: data, signal })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error('Could not connect to the floor plan backend. Check that FastAPI is running and retry.')
  }
  const payload = await response.json().catch(() => null)
  if (!response.ok || !payload) throw new Error(typeof payload?.detail === 'string'
    ? payload.detail : 'The floor plan backend is unavailable or returned an invalid response. Retry after checking the server.')
  return payload
}
export const previewPage = async (file: File, page: number, signal: AbortSignal): Promise<Preview> => {
  const p = await send(file, page, 'preview', signal)
  if (typeof p.image !== 'string' || !p.image.startsWith('data:image/png;base64,') ||
    !Number.isInteger(p.width) || p.width < 1 || !Number.isInteger(p.height) || p.height < 1 ||
    !Number.isInteger(p.pages) || p.pages < 1 || p.pages > 500) {
    throw new Error('The server returned an invalid preview.')
  }
  return p
}
export const extractPage = async (file: File, page: number, signal: AbortSignal) => {
  const data = await send(file, page, 'extract', signal)
  const parsed = planSchema.safeParse(data.plan)
  if (!parsed.success || typeof data.aspect !== 'number' || !(data.aspect >= .01 && data.aspect <= 100)) {
    throw new Error('The backend returned incomplete floor plan geometry.')
  }
  return { plan: parsed.data, aspect: data.aspect, reused: data.reused === true }
}
