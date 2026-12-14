import { supabase } from './supabase'

// Files live in a private Cloudflare R2 bucket. The `files` Edge Function
// checks permissions and hands out short-lived signed links.

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('files', { body })
  if (error) {
    let msg = error.message
    try {
      const ctx = (error as { context?: Response }).context
      if (ctx) msg = ((await ctx.json()) as { error?: string }).error || msg
    } catch { /* keep the generic message */ }
    throw new Error(msg)
  }
  return data as T
}

export interface UploadArgs {
  submissionId: string
  stageId?: string | null
  kind: 'manuscript' | 'stage' | 'author'
  file: File
  visibleToAuthor?: boolean
  onProgress?: (fraction: number) => void
}

export async function uploadFile(a: UploadArgs): Promise<string> {
  const mime = a.file.type || 'application/octet-stream'
  const r = await call<{ file_id: string; upload_url: string }>({
    action: 'upload',
    submission_id: a.submissionId,
    stage_id: a.stageId ?? null,
    kind: a.kind,
    filename: a.file.name,
    size: a.file.size,
    mime,
    visible_to_author: a.visibleToAuthor ?? true,
  })
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', r.upload_url)
    xhr.setRequestHeader('Content-Type', mime)
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) a.onProgress?.(e.loaded / e.total) }
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`فشل الرفع (${xhr.status})`)))
    xhr.onerror = () => reject(new Error('انقطع الاتصال أثناء الرفع.'))
    xhr.send(a.file)
  })
  await call({ action: 'confirm', file_id: r.file_id })
  return r.file_id
}

export async function downloadFile(fileId: string): Promise<void> {
  const r = await call<{ url: string }>({ action: 'download', file_id: fileId })
  window.location.href = r.url
}

export async function deleteFile(fileId: string): Promise<void> {
  await call({ action: 'delete', file_id: fileId })
}

export const ACCEPT_MANUSCRIPT = '.doc,.docx,.pdf,.odt,.rtf'
export const ACCEPT_STAGE = '.doc,.docx,.pdf,.odt,.rtf,.zip,.jpg,.jpeg,.png,.webp,.psd,.ai,.indd,.idml,.txt'
