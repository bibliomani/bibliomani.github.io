import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase, errorText } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { dateTime, fileSize, roleLabel } from '../lib/labels'
import { downloadFile, deleteFile, uploadFile, ACCEPT_STAGE } from '../lib/files'
import type { EventRow, FileRow, Message, Role, Stage, Submission } from '../lib/types'
import { StageBadge } from './Badges'
import { Field } from './Layout'

export interface SubmissionData {
  submission: Submission | null
  stages: Stage[]
  events: EventRow[]
  messages: Message[]
  files: FileRow[]
  loading: boolean
  error: string | null
  reload: () => Promise<void>
}

// Loads everything about one submission and reloads it live whenever staff
// or the author change something (Supabase Realtime, filtered by RLS).
export function useSubmission(id: string | undefined): SubmissionData {
  const [state, setState] = useState<Omit<SubmissionData, 'reload'>>({
    submission: null, stages: [], events: [], messages: [], files: [], loading: true, error: null,
  })
  const reload = useCallback(async () => {
    if (!id) return
    const [s, st, ev, ms, fs] = await Promise.all([
      supabase.from('submissions').select('*').eq('id', id).maybeSingle(),
      supabase.from('production_stages').select('*').eq('submission_id', id).order('position'),
      supabase.from('events').select('*').eq('submission_id', id).order('created_at', { ascending: false }).limit(200),
      supabase.from('messages').select('*').eq('submission_id', id).order('created_at'),
      supabase.from('files').select('*').eq('submission_id', id).eq('status', 'ready').order('created_at'),
    ])
    const err = s.error || st.error || ev.error || ms.error || fs.error
    setState({
      submission: (s.data as Submission) ?? null,
      stages: (st.data as Stage[]) ?? [],
      events: (ev.data as EventRow[]) ?? [],
      messages: (ms.data as Message[]) ?? [],
      files: (fs.data as FileRow[]) ?? [],
      loading: false,
      error: err ? errorText(err) : s.data ? null : 'الطلب غير موجود أو لا تملك صلاحية رؤيته.',
    })
  }, [id])

  useEffect(() => {
    if (!id) return
    reload()
    let timer: ReturnType<typeof setTimeout> | undefined
    const soon = () => { clearTimeout(timer); timer = setTimeout(reload, 150) }
    const ch = supabase.channel(`submission-${id}`)
    for (const table of ['production_stages', 'events', 'messages', 'files']) {
      ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `submission_id=eq.${id}` }, soon)
    }
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'submissions', filter: `id=eq.${id}` }, soon)
    ch.subscribe()
    return () => { clearTimeout(timer); supabase.removeChannel(ch) }
  }, [id, reload])

  return { ...state, reload }
}

export function Progress({ stages }: { stages: Stage[] }) {
  if (!stages.length) return null
  const done = stages.filter((s) => s.status === 'done').length
  const pct = Math.round((done / stages.length) * 100)
  return (
    <div>
      <div className="row between" style={{ marginBottom: '.35rem' }}>
        <b>التقدم</b><span className="muted">{done} من {stages.length} مراحل ({pct}%)</span>
      </div>
      <div className="progress"><div style={{ width: `${pct}%` }} /></div>
    </div>
  )
}

interface TimelineProps {
  data: SubmissionData
  mode: 'author' | 'staff'
}

export function StageTimeline({ data, mode }: TimelineProps) {
  const { stages, files } = data
  if (!stages.length) return <div className="empty">ستظهر مراحل الإنجاز هنا بعد قبول الطلب.</div>
  return (
    <ol className="timeline">
      {stages.map((st) => {
        const stageFiles = files.filter((f) => f.stage_id === st.id)
        return (
          <li key={st.id} className={st.status}>
            <span className="dot">{st.status === 'done' ? '✓' : st.position}</span>
            <div className="stage-head">
              <h3>{st.name}</h3>
              <StageBadge status={st.status} />
              <small>{roleLabel[st.role]}</small>
            </div>
            <div className="stage-body">
              {st.description && <div className="muted">{st.description}</div>}
              {st.completed_at && <small>اكتملت في {dateTime(st.completed_at)}</small>}
              {!st.completed_at && st.started_at && <small>بدأت في {dateTime(st.started_at)}</small>}
              {st.note && <div className="stage-note">{st.note}</div>}
              {stageFiles.length > 0 && <FileList files={stageFiles} onChange={data.reload} />}
              <StageActions stage={st} data={data} mode={mode} />
            </div>
          </li>
        )
      })}
    </ol>
  )
}

function StageActions({ stage, data, mode }: { stage: Stage; data: SubmissionData; mode: 'author' | 'staff' }) {
  const { has, session } = useAuth()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sub = data.submission
  if (!sub || !['in_production', 'completed'].includes(sub.status)) return null

  const isAuthorStage = stage.role === 'author'
  const authorCan = mode === 'author' && isAuthorStage && sub.author_id === session?.user.id
    && ['in_progress', 'changes_requested'].includes(stage.status)
  const staffCan = mode === 'staff' && (isAuthorStage ? has('owner') : has(stage.role as Role))
  if (!authorCan && !staffCan) return null

  const move = async (status: Stage['status']) => {
    setBusy(true); setError(null)
    const { error } = await supabase.rpc('update_stage', { p_stage: stage.id, p_status: status, p_note: note.trim() || null })
    setBusy(false)
    if (error) setError(errorText(error))
    else { setNote(''); data.reload() }
  }

  if (authorCan) {
    return (
      <div className="stage-actions">
        <p style={{ marginBottom: '.5rem' }}><b>مطلوب منك:</b> راجع الملفات أعلاه، ثم وافق أو اطلب تعديلًا.</p>
        <Field label="ملاحظاتك" hint="اختيارية عند الموافقة، وضرورية عند طلب تعديل." style={{ marginBottom: 0 }}>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error && <div className="alert error" style={{ marginTop: '.5rem' }}>{error}</div>}
        <div className="row" style={{ marginTop: '.6rem' }}>
          <button className="btn ok" disabled={busy} onClick={() => move('done')}>أوافق</button>
          <button className="btn secondary" disabled={busy || !note.trim()} onClick={() => move('changes_requested')}>أطلب تعديلًا</button>
        </div>
      </div>
    )
  }

  return (
    <div className="stage-actions">
      <Field label="ملاحظة للكاتب" hint="اختيارية، وتظهر في صفحة الكاتب." style={{ marginBottom: 0 }}>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} style={{ minHeight: 70 }} />
      </Field>
      {error && <div className="alert error" style={{ marginTop: '.5rem' }}>{error}</div>}
      <div className="row" style={{ marginTop: '.6rem' }}>
        {stage.status !== 'in_progress' && stage.status !== 'done' && <button className="btn teal sm" disabled={busy} onClick={() => move('in_progress')}>بدء العمل</button>}
        {stage.status !== 'done' && <button className="btn ok sm" disabled={busy} onClick={() => move('done')}>إنهاء المرحلة</button>}
        {stage.status === 'done' && <button className="btn secondary sm" disabled={busy} onClick={() => move('in_progress')}>إعادة فتح</button>}
        {note.trim() && stage.status !== 'done' && <button className="btn secondary sm" disabled={busy} onClick={() => move(stage.status)}>حفظ الملاحظة فقط</button>}
      </div>
      {!isAuthorStage && <UploadBox submissionId={stage.submission_id} stageId={stage.id} kind="stage" accept={ACCEPT_STAGE} onDone={data.reload} staff />}
    </div>
  )
}

export function FileList({ files, onChange }: { files: FileRow[]; onChange?: () => void }) {
  const { has, session } = useAuth()
  const [error, setError] = useState<string | null>(null)
  if (!files.length) return null
  const ext = (n: string) => (n.split('.').pop() || '').slice(0, 4).toUpperCase()
  return (
    <>
      {error && <div className="alert error">{error}</div>}
      <ul className="files">
        {files.map((f) => (
          <li key={f.id}>
            <span className="icon" aria-hidden>{ext(f.filename)}</span>
            <div className="grow">
              <div className="name">{f.filename}</div>
              <small>{fileSize(f.size)}، {f.uploader_name}، {dateTime(f.created_at)}{!f.visible_to_author && '، مخفي عن الكاتب'}</small>
            </div>
            <button className="btn secondary sm" aria-label={`تنزيل ${f.filename}`} onClick={() => downloadFile(f.id).catch((e) => setError(errorText(e)))}>تنزيل</button>
            {(has('owner') || f.uploaded_by === session?.user.id) && (
              <button className="btn danger sm" onClick={async () => {
                if (!window.confirm(`حذف "${f.filename}"؟`)) return
                try { await deleteFile(f.id); onChange?.() } catch (e) { setError(errorText(e)) }
              }}>حذف</button>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

interface UploadProps {
  submissionId: string
  stageId?: string | null
  kind: 'manuscript' | 'stage' | 'author'
  accept: string
  onDone?: () => void
  staff?: boolean
  label?: string
}

export function UploadBox({ submissionId, stageId, kind, accept, onDone, staff, label }: UploadProps) {
  const input = useRef<HTMLInputElement>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hidden, setHidden] = useState(false)
  const [over, setOver] = useState(false)

  const send = async (file: File | undefined) => {
    if (!file) return
    setError(null); setProgress(0)
    try {
      await uploadFile({ submissionId, stageId, kind, file, visibleToAuthor: !hidden, onProgress: setProgress })
      onDone?.()
    } catch (e) { setError(errorText(e)) }
    setProgress(null)
    if (input.current) input.current.value = ''
  }

  return (
    <div style={{ marginTop: '.75rem' }}>
      <label className={`dropzone ${over ? 'over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files[0]) }}>
        {progress == null
          ? <span>{label ?? 'اختر ملفًا أو اسحبه إلى هنا'}</span>
          : <span role="status">جارٍ الرفع… {Math.round(progress * 100)}%</span>}
        <input ref={input} type="file" accept={accept} className="sr-only" disabled={progress != null} onChange={(e) => send(e.target.files?.[0])} />
      </label>
      {staff && kind === 'stage' && (
        <label className="check" style={{ fontWeight: 400, fontSize: '.9rem' }}>
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /> ملف داخلي (لا يراه الكاتب)
        </label>
      )}
      {error && <div className="alert error" style={{ marginTop: '.5rem' }}>{error}</div>}
    </div>
  )
}

export function MessagesPanel({ data, staff }: { data: SubmissionData; staff?: boolean }) {
  const { session } = useAuth()
  const [body, setBody] = useState('')
  const [internal, setInternal] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [data.messages.length])

  const send = async () => {
    if (!body.trim() || !data.submission) return
    setError(null)
    const { error } = await supabase.from('messages').insert({ submission_id: data.submission.id, body: body.trim(), internal: staff ? internal : false })
    if (error) setError(errorText(error))
    else { setBody(''); data.reload() }
  }

  return (
    <div className="card">
      <h3>المراسلات</h3>
      <div className="messages">
        {data.messages.length === 0 && <div className="empty" style={{ padding: '1rem' }}>لا رسائل بعد.</div>}
        {data.messages.map((m) => (
          <div key={m.id} className={`msg ${m.sender_id === session?.user.id ? 'mine' : 'theirs'} ${m.internal ? 'internal' : ''}`}>
            <div className="who">{m.sender_name}{m.from_staff && ' (الدار)'}{m.internal && '، ملاحظة داخلية'}، {dateTime(m.created_at)}</div>
            {m.body}
          </div>
        ))}
        <div ref={end} />
      </div>
      <div style={{ marginTop: '.75rem' }}>
        <Field label="رسالة جديدة" style={{ marginBottom: 0 }}>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} style={{ minHeight: 70 }}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send() }} />
        </Field>
        {error && <div className="alert error" style={{ marginTop: '.5rem' }}>{error}</div>}
        <div className="row between" style={{ marginTop: '.5rem' }}>
          {staff
            ? <label className="check" style={{ fontWeight: 400 }}><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> داخلية (للطاقم فقط)</label>
            : <span />}
          <button className="btn sm" onClick={send} disabled={!body.trim()}>إرسال</button>
        </div>
      </div>
    </div>
  )
}

export function EventsFeed({ events }: { events: EventRow[] }) {
  return (
    <div className="card">
      <h3>سجل النشاط</h3>
      {events.length === 0 && <div className="empty" style={{ padding: '1rem' }}>لا نشاط بعد.</div>}
      <ul className="feed">
        {events.map((e) => (
          <li key={e.id}>
            <div>{e.message}{!e.visible_to_author && <small> (داخلي)</small>}</div>
            <div className="when">{e.actor_name && `${e.actor_name}، `}{dateTime(e.created_at)}</div>
          </li>
        ))}
      </ul>
    </div>
  )
}
