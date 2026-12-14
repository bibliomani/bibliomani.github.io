// Supabase Edge Function `files`: the only door to the private R2 bucket.
//
//   upload   → checks the caller may upload here, records the file, returns a
//              10-minute signed PUT link (the browser uploads straight to R2)
//   confirm  → checks the object really arrived and is within the size limit
//   download → returns a 5-minute signed GET link if the caller may see it
//   delete   → owner, or the uploader, removes a file
//
// Secrets (supabase secrets set ...): R2_ACCOUNT_ID, R2_ACCESS_KEY_ID,
// R2_SECRET_ACCESS_KEY, R2_BUCKET, ALLOWED_ORIGINS (comma list), MAX_FILE_MB.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided
// by Supabase automatically.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { AwsClient } from 'npm:aws4fetch@1.0.20'

const env = (k: string) => Deno.env.get(k) ?? ''
// Supabase provides legacy keys and/or the new key sets (JSON {"default": "..."}).
function key(legacy: string, modern: string): string {
  try {
    const set = JSON.parse(env(modern) || '{}') as Record<string, string>
    return set.default || Object.values(set)[0] || env(legacy)
  } catch { return env(legacy) }
}
const ANON_KEY = key('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEYS')
const SERVICE_KEY = key('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS')
const MAX_BYTES = Number(env('MAX_FILE_MB') || '50') * 1024 * 1024
const ALLOWED_EXT = new Set([
  'doc', 'docx', 'pdf', 'odt', 'rtf', 'txt', 'zip',
  'jpg', 'jpeg', 'png', 'webp', 'psd', 'ai', 'indd', 'idml',
])
const MANUSCRIPT_EXT = new Set(['doc', 'docx', 'pdf', 'odt', 'rtf'])

const r2 = new AwsClient({
  accessKeyId: env('R2_ACCESS_KEY_ID'),
  secretAccessKey: env('R2_SECRET_ACCESS_KEY'),
  service: 's3',
  region: 'auto',
})
const objectUrl = (key: string) =>
  `https://${env('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com/${env('R2_BUCKET')}/${key.split('/').map(encodeURIComponent).join('/')}`

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? ''
  const allowed = env('ALLOWED_ORIGINS').split(',').map((s) => s.trim()).filter(Boolean)
  return {
    'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0] ?? '',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

function safeName(name: string): string {
  const cleaned = name.replace(/[\\/\u0000-\u001f"<>|:*?]+/g, '_').replace(/\s+/g, ' ').trim()
  return (cleaned || 'file').slice(0, 150)
}

async function presign(key: string, method: 'PUT' | 'GET', seconds: number, extra: Record<string, string> = {}) {
  const url = new URL(objectUrl(key))
  url.searchParams.set('X-Amz-Expires', String(seconds))
  for (const [k, v] of Object.entries(extra)) url.searchParams.set(k, v)
  const signed = await r2.sign(new Request(url, { method }), { aws: { signQuery: true } })
  return signed.url
}

Deno.serve(async (req) => {
  const headers = { ...cors(req), 'Content-Type': 'application/json' }
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers })

  try {
    if (req.method !== 'POST') throw new HttpError(405, 'method not allowed')
    const auth = req.headers.get('Authorization') ?? ''
    // As the caller: every read goes through Row Level Security.
    const asUser = createClient(env('SUPABASE_URL'), ANON_KEY, {
      global: { headers: { Authorization: auth } },
      auth: { persistSession: false },
    })
    // As the server: only after the checks below have passed.
    const admin = createClient(env('SUPABASE_URL'), SERVICE_KEY, {
      auth: { persistSession: false },
    })

    const { data: userData } = await asUser.auth.getUser(auth.replace(/^Bearer\s+/i, ''))
    const user = userData?.user
    if (!user) throw new HttpError(401, 'يجب تسجيل الدخول.')

    const body = await req.json().catch(() => ({}))
    const action = String(body.action ?? '')

    if (action === 'upload') {
      const submissionId = String(body.submission_id ?? '')
      const stageId = body.stage_id ? String(body.stage_id) : null
      const kind = String(body.kind ?? '')
      const filename = safeName(String(body.filename ?? ''))
      const size = Number(body.size ?? 0)
      const mime = String(body.mime ?? 'application/octet-stream').slice(0, 120)
      const ext = filename.includes('.') ? filename.split('.').pop()!.toLowerCase() : ''

      if (!['manuscript', 'stage', 'author'].includes(kind)) throw new HttpError(400, 'نوع ملف غير معروف.')
      if (!(kind === 'manuscript' ? MANUSCRIPT_EXT : ALLOWED_EXT).has(ext)) {
        throw new HttpError(400, 'صيغة الملف غير مقبولة.')
      }
      if (!(size > 0) || size > MAX_BYTES) {
        throw new HttpError(400, `حجم الملف يتجاوز الحد (${Math.round(MAX_BYTES / 1024 / 1024)} م.ب).`)
      }

      const { data: allowed, error } = await asUser.rpc('authorize_upload', {
        p_submission: submissionId, p_stage: stageId, p_kind: kind,
      })
      if (error || allowed !== true) throw new HttpError(403, 'لا تملك صلاحية رفع ملف هنا.')

      const { data: prof } = await admin.from('profiles').select('full_name, email').eq('id', user.id).single()
      const fileId = crypto.randomUUID()
      const key = `submissions/${submissionId}/${fileId}/${filename}`
      const { error: insErr } = await admin.from('files').insert({
        id: fileId,
        submission_id: submissionId,
        stage_id: stageId,
        kind,
        object_key: key,
        filename,
        size,
        mime,
        uploaded_by: user.id,
        uploader_name: prof?.full_name || prof?.email || '',
        // Only staff may hide a file from the author (e.g. internal drafts).
        visible_to_author: kind === 'stage' ? body.visible_to_author !== false : true,
        status: 'pending',
      })
      if (insErr) throw new HttpError(500, insErr.message)

      return reply(200, { file_id: fileId, upload_url: await presign(key, 'PUT', 600) })
    }

    if (action === 'confirm') {
      const { data: f } = await admin.from('files').select('*').eq('id', String(body.file_id ?? '')).single()
      if (!f || f.uploaded_by !== user.id) throw new HttpError(404, 'الملف غير موجود.')
      const head = await r2.fetch(objectUrl(f.object_key), { method: 'HEAD' })
      if (!head.ok) throw new HttpError(400, 'لم يصل الملف إلى التخزين.')
      const real = Number(head.headers.get('content-length') ?? 0)
      if (real > MAX_BYTES) {
        await r2.fetch(objectUrl(f.object_key), { method: 'DELETE' })
        await admin.from('files').delete().eq('id', f.id)
        throw new HttpError(400, 'حجم الملف يتجاوز الحد.')
      }
      await admin.from('files').update({ status: 'ready', size: real }).eq('id', f.id)
      return reply(200, { ok: true })
    }

    if (action === 'download') {
      // RLS decides: authors only get their own visible files, staff get all.
      const { data: f } = await asUser.from('files').select('id, object_key, filename, status')
        .eq('id', String(body.file_id ?? '')).maybeSingle()
      if (!f || f.status !== 'ready') throw new HttpError(404, 'الملف غير موجود.')
      const disposition = `attachment; filename*=UTF-8''${encodeURIComponent(f.filename)}`
      return reply(200, { url: await presign(f.object_key, 'GET', 300, { 'response-content-disposition': disposition }) })
    }

    if (action === 'delete') {
      const { data: f } = await asUser.from('files').select('id, object_key, uploaded_by')
        .eq('id', String(body.file_id ?? '')).maybeSingle()
      if (!f) throw new HttpError(404, 'الملف غير موجود.')
      const { data: isOwner } = await asUser.rpc('is_owner')
      if (!(isOwner === true || f.uploaded_by === user.id)) throw new HttpError(403, 'لا تملك صلاحية الحذف.')
      await r2.fetch(objectUrl(f.object_key), { method: 'DELETE' })
      await admin.from('files').delete().eq('id', f.id)
      return reply(200, { ok: true })
    }

    throw new HttpError(400, 'unknown action')
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500
    if (status === 500) console.error(e)
    return reply(status, { error: e instanceof Error ? e.message : 'error' })
  }
})
