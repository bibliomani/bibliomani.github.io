import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom'
import { supabase, errorText } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { dateOnly, money, roleLabel, submissionStatusLabel } from '../../lib/labels'
import type { Profile, Stage, Submission, SubmissionStatus } from '../../lib/types'
import { ErrorBox, Field, LoadError, Spinner, rowOpen } from '../../components/Layout'
import { StageBadge, SubmissionBadge } from '../../components/Badges'
import { QuoteLines } from '../../components/PriceCalculator'
import { EventsFeed, FileList, MessagesPanel, Progress, StageTimeline, UploadBox, useSubmission } from '../../components/SubmissionParts'
import { ACCEPT_MANUSCRIPT } from '../../lib/files'
import { useTitle } from '../useTitle'

export function StaffLayout() {
  const { has, profile } = useAuth()
  return (
    <div className="container staff-layout">
      <nav className="staff-nav">
        <div className="muted" style={{ padding: '0 .85rem .5rem', fontSize: '.85rem' }}>
          {profile?.full_name}<br />{profile?.roles.map((r) => roleLabel[r]).join('، ')}
        </div>
        <NavLink to="/staff" end>مهامي</NavLink>
        <NavLink to="/staff/submissions">الطلبات</NavLink>
        {has('owner') && <>
          <NavLink to="/staff/books">الكتالوج</NavLink>
          <NavLink to="/staff/pricing">الأسعار</NavLink>
          <NavLink to="/staff/stages">مراحل الإنتاج</NavLink>
          <NavLink to="/staff/team">الطاقم</NavLink>
        </>}
      </nav>
      <div><Outlet /></div>
    </div>
  )
}

type TaskRow = Stage & { submissions: Pick<Submission, 'id' | 'ref' | 'title' | 'status'> }

export function MyTasks() {
  useTitle('مهامي')
  const { profile, has } = useAuth()
  const [tasks, setTasks] = useState<TaskRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [counts, setCounts] = useState<Record<string, number>>({})
  useEffect(() => {
    if (!profile) return
    let q = supabase.from('production_stages')
      .select('*, submissions!inner(id, ref, title, status)')
      .in('status', ['pending', 'in_progress', 'changes_requested'])
      .eq('submissions.status', 'in_production')
      .order('updated_at', { ascending: false })
    if (!has('owner')) q = q.in('role', profile.roles)
    setError(null)
    q.then(({ data, error }) => {
      if (error) { setError(errorText(error)); return }
      // Author approval stages are the author's job, not a staff task.
      setTasks(((data as TaskRow[]) ?? []).filter((t) => t.role !== 'author'))
    }, (e) => setError(errorText(e)))
    supabase.from('submissions').select('status').then(({ data }) => {
      const c: Record<string, number> = {}
      for (const r of (data ?? []) as { status: string }[]) c[r.status] = (c[r.status] ?? 0) + 1
      setCounts(c)
    })
  }, [profile, has, attempt])

  const active = (tasks ?? []).filter((t) => t.status !== 'pending')
  const waiting = (tasks ?? []).filter((t) => t.status === 'pending')
  return (
    <div className="stack">
      <h1>مهامي</h1>
      <div className="grid-3">
        {(['submitted', 'under_review', 'accepted', 'in_production'] as SubmissionStatus[]).map((s) => (
          <Link key={s} to={`/staff/submissions?status=${s}`} className="stat" style={{ color: 'inherit', textDecoration: 'none' }}>
            <div className="n">{counts[s] ?? 0}</div><div className="l">{submissionStatusLabel[s]}</div>
          </Link>
        ))}
      </div>
      {error ? <LoadError error={error} onRetry={() => setAttempt((n) => n + 1)} /> : !tasks ? <Spinner /> : (
        <>
          <TaskTable title="جارية أو تحتاج تعديلًا" rows={active} />
          <TaskTable title="لم تبدأ بعد" rows={waiting} />
        </>
      )}
    </div>
  )
}

function TaskTable({ title, rows }: { title: string; rows: TaskRow[] }) {
  const nav = useNavigate()
  return (
    <div className="card" style={{ padding: 0 }}>
      <h3 style={{ padding: '1.1rem 1.25rem 0' }}>{title} <small className="muted">({rows.length})</small></h3>
      {rows.length === 0 ? <div className="empty">لا شيء هنا.</div> : (
        <div className="table-wrap"><table>
          <thead><tr><th>الكتاب</th><th>المرحلة</th><th>المسؤول</th><th>الحالة</th></tr></thead>
          <tbody>{rows.map((t) => (
            <tr key={t.id} className="clickable" onClick={rowOpen(() => nav(`/staff/s/${t.submission_id}`))}>
              <td><Link to={`/staff/s/${t.submission_id}`}><b>{t.submissions.title}</b></Link> <small className="muted">#{t.submissions.ref}</small></td>
              <td>{t.position}. {t.name}</td>
              <td>{roleLabel[t.role]}</td>
              <td><StageBadge status={t.status} /></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  )
}

type SubRow = Submission & { profiles: Pick<Profile, 'full_name' | 'email'> | null }

export function SubmissionsList() {
  useTitle('الطلبات')
  const nav = useNavigate()
  const params = new URLSearchParams(window.location.search)
  const [status, setStatus] = useState(params.get('status') ?? '')
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<SubRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    setError(null)
    let query = supabase.from('submissions').select('*, profiles(full_name, email)').order('created_at', { ascending: false }).limit(500)
    if (status) query = query.eq('status', status)
    query.then(({ data, error }) => { if (error) setError(errorText(error)); else setRows((data as SubRow[]) ?? []) },
      (e) => setError(errorText(e)))
  }, [status, attempt])
  const shown = (rows ?? []).filter((r) => !q || `${r.title} ${r.profiles?.full_name} ${r.profiles?.email} ${r.ref}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="stack">
      <h1>طلبات النشر</h1>
      <div className="row">
        <Field label="بحث في الطلبات" hiddenLabel style={{ maxWidth: 360, margin: 0 }} className="grow">
          <input type="search" placeholder="العنوان أو الكاتب أو الرقم" value={q} onChange={(e) => setQ(e.target.value)} />
        </Field>
        <Field label="الحالة" hiddenLabel style={{ margin: 0 }}>
          <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 'auto' }}>
            <option value="">كل الحالات</option>
            {Object.entries(submissionStatusLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
      </div>
      {error ? <LoadError error={error} onRetry={() => setAttempt((n) => n + 1)} /> : !rows ? <Spinner /> : (
        <div className="card table-wrap" style={{ padding: 0 }}>
          {shown.length === 0 ? <div className="empty">لا طلبات.</div> : (
            <table>
              <thead><tr><th>#</th><th>العنوان</th><th>الكاتب</th><th>الحالة</th><th>التاريخ</th><th>التقدير</th></tr></thead>
              <tbody>{shown.map((r) => (
                <tr key={r.id} className="clickable" onClick={rowOpen(() => nav(`/staff/s/${r.id}`))}>
                  <td>{r.ref}</td>
                  <td><Link to={`/staff/s/${r.id}`}><b>{r.title}</b></Link>{r.genre && <small className="muted"> ({r.genre})</small>}</td>
                  <td>{r.profiles?.full_name || r.profiles?.email}</td>
                  <td><SubmissionBadge status={r.status} /></td>
                  <td>{dateOnly(r.created_at)}</td>
                  <td>{money(r.final_price ?? r.quote?.total, r.quote?.currency)}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </div>
      )}
    </div>
  )
}

export function StaffSubmission() {
  const { id } = useParams()
  const data = useSubmission(id)
  const { has } = useAuth()
  const [author, setAuthor] = useState<Profile | null>(null)
  const [note, setNote] = useState('')
  const [price, setPrice] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const s = data.submission
  useTitle(s?.title)
  useEffect(() => {
    if (!s) return
    supabase.from('profiles').select('*').eq('id', s.author_id).maybeSingle().then(({ data }) => setAuthor(data as Profile))
    setPrice(s.final_price != null ? String(s.final_price) : String(s.quote?.total ?? ''))
  }, [s?.author_id, s?.final_price, s?.quote?.total]) // eslint-disable-line react-hooks/exhaustive-deps

  if (data.loading) return <Spinner />
  if (!s) return <div className="alert error">{data.error}</div>

  const canDecide = has('owner') || has('reviewer')
  const decide = async (status: SubmissionStatus) => {
    const label = submissionStatusLabel[status]
    if (['rejected', 'cancelled', 'in_production', 'accepted'].includes(status) && !window.confirm(`تأكيد: ${label}؟`)) return
    setBusy(true); setError(null)
    const finalPrice = has('owner') && price.trim() !== '' && status === 'in_production' ? Number(price) : null
    const { error } = await supabase.rpc('set_submission_status', { p_id: s.id, p_status: status, p_note: note.trim() || null, p_final_price: finalPrice })
    setBusy(false)
    if (error) setError(errorText(error)); else { setNote(''); data.reload() }
  }
  const manuscripts = data.files.filter((f) => f.kind === 'manuscript')
  const authorFiles = data.files.filter((f) => f.kind === 'author')
  const o = s.options

  return (
    <div className="stack">
      <div>
        <Link to="/staff/submissions">كل الطلبات</Link>
        <div className="row between" style={{ marginTop: '.5rem' }}>
          <div>
            <small className="muted">طلب رقم {s.ref} · {dateOnly(s.created_at)}</small>
            <h1 style={{ marginBottom: '.25rem' }}>{s.title}</h1>
            <SubmissionBadge status={s.status} />
          </div>
        </div>
      </div>
      <ErrorBox error={error} />

      <div className="grid-2" style={{ gridTemplateColumns: 'minmax(0, 1.6fr) minmax(280px, 1fr)' }}>
        <div className="stack">
          <div className="card">
            <h3>عن العمل</h3>
            <dl className="meta-list" style={{ margin: '0 0 1rem' }}>
              <dt>الكاتب</dt><dd>{author?.full_name}، <span className="ltr">{author?.email}</span>{author?.phone && <>، <span className="ltr">{author.phone}</span></>}</dd>
              {s.genre && <><dt>النوع</dt><dd>{s.genre}</dd></>}
              {o.pages ? <>
                <dt>الصفحات</dt><dd>{o.pages}</dd>
                <dt>النسخ</dt><dd>{o.copies}</dd>
                <dt>المواصفات</dt><dd className="ltr" style={{ textAlign: 'start' }}>{[o.size, o.paper, o.interior, o.cover].join(', ')}</dd>
              </> : <><dt>المواصفات</dt><dd className="muted">يختارها الكاتب بعد القبول</dd></>}
            </dl>
            <b>الملخص</b>
            <p style={{ whiteSpace: 'pre-wrap' }}>{s.synopsis}</p>
            {s.author_bio && <><b>نبذة عن الكاتب</b><p style={{ whiteSpace: 'pre-wrap' }}>{s.author_bio}</p></>}
            <b>المخطوط</b>
            <FileList files={manuscripts} onChange={data.reload} />
            {manuscripts.length === 0 && <p className="muted">لم يُرفع ملف.</p>}
            {canDecide && ['submitted', 'under_review'].includes(s.status) && <UploadBox submissionId={s.id} kind="manuscript" accept={ACCEPT_MANUSCRIPT} onDone={data.reload} label="رفع نسخة من المخطوط نيابة عن الكاتب" />}
            {authorFiles.length > 0 && <><b style={{ display: 'block', marginTop: '1rem' }}>ملفات أرسلها الكاتب</b><FileList files={authorFiles} onChange={data.reload} /></>}
          </div>

          {canDecide && !['completed'].includes(s.status) && (
            <div className="card">
              <h3>القرار</h3>
              {s.decision_note && <p className="muted">آخر ملاحظة: {s.decision_note}</p>}
              <Field label="ملاحظة للكاتب"><textarea value={note} onChange={(e) => setNote(e.target.value)} style={{ minHeight: 70 }} /></Field>
              {s.status === 'accepted' && (
                s.quote
                  ? <div className="alert ok">اختار الكاتب مواصفات الطبعة. التقدير الآلي: <b>{money(s.quote.total, s.quote.currency)}</b>.{has('owner') ? ' ثبّت السعر النهائي وابدأ الإنتاج.' : ' بانتظار المدير لبدء الإنتاج.'}</div>
                  : <div className="alert info">مقبول. بانتظار أن يختار الكاتب مواصفات الطبعة من صفحة طلبه.</div>
              )}
              {has('owner') && s.status === 'accepted' && s.quote && (
                <Field label={`السعر النهائي (${s.quote.currency})`} hint={`التقدير الآلي: ${money(s.quote.total, s.quote.currency)}`} style={{ maxWidth: 280 }}>
                  <input type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} />
                </Field>
              )}
              <div className="row">
                {s.status === 'submitted' && <button className="btn teal" disabled={busy} onClick={() => decide('under_review')}>بدء الدراسة</button>}
                {['submitted', 'under_review'].includes(s.status) && <>
                  <button className="btn ok" disabled={busy} onClick={() => decide('accepted')}>قبول المخطوط</button>
                  <button className="btn danger" disabled={busy} onClick={() => decide('rejected')}>رفض</button>
                </>}
                {s.status === 'accepted' && has('owner') && <>
                  <button className="btn ok" disabled={busy || !s.quote} onClick={() => decide('in_production')}>تثبيت السعر وبدء الإنتاج</button>
                  <button className="btn danger" disabled={busy} onClick={() => decide('cancelled')}>إلغاء</button>
                </>}
                {['rejected', 'cancelled'].includes(s.status) && <button className="btn secondary" disabled={busy} onClick={() => decide('under_review')}>إعادة فتح للدراسة</button>}
                {s.status === 'in_production' && has('owner') && <button className="btn danger" disabled={busy} onClick={() => decide('cancelled')}>إلغاء المشروع</button>}
              </div>
            </div>
          )}

          {data.stages.length > 0 && (
            <div className="card">
              <Progress stages={data.stages} />
              <div style={{ marginTop: '1.5rem' }}><StageTimeline data={data} mode="staff" /></div>
            </div>
          )}
          <MessagesPanel data={data} staff />
        </div>
        <div className="stack">
          {(s.quote || s.final_price != null) && (
            <div className="card receipt" style={{ position: 'static' }}>
              <h3>التكلفة</h3>
              {s.final_price != null && <div className="alert ok">السعر المعتمد: <b>{money(s.final_price, s.quote?.currency)}</b></div>}
              {s.quote && <QuoteLines quote={s.quote} />}
            </div>
          )}
          <EventsFeed events={data.events} />
        </div>
      </div>
    </div>
  )
}
