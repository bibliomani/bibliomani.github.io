import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { supabase, errorText } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { dateOnly, money } from '../lib/labels'
import { uploadFile, ACCEPT_MANUSCRIPT } from '../lib/files'
import type { QuoteOptions, Submission } from '../lib/types'
import { ErrorBox, Field, LoadError, Spinner, rowOpen } from '../components/Layout'
import { SubmissionBadge } from '../components/Badges'
import { PriceCalculator, QuoteLines, defaultOptions, usePricing } from '../components/PriceCalculator'
import { EventsFeed, FileList, MessagesPanel, Progress, StageTimeline, UploadBox, useSubmission } from '../components/SubmissionParts'
import { useTitle } from './useTitle'

export function Submit() {
  useTitle('إرسال مخطوط')
  const nav = useNavigate()
  const [f, setF] = useState({ title: '', genre: '', synopsis: '', bio: '' })
  const [file, setFile] = useState<File | null>(null)
  const [agree, setAgree] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [stage, setStage] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!file) { setError('أرفق ملف المخطوط.'); return }
    if (file.size > 50 * 1024 * 1024) { setError('حجم الملف يتجاوز 50 م.ب.'); return }
    setError(null); setStage('جارٍ حفظ الطلب…')
    const { data, error } = await supabase.from('submissions')
      .insert({ title: f.title.trim(), genre: f.genre.trim(), synopsis: f.synopsis.trim(), author_bio: f.bio.trim() })
      .select('id').single()
    if (error || !data) { setStage(null); setError(errorText(error)); return }
    try {
      await uploadFile({ submissionId: data.id, kind: 'manuscript', file, onProgress: (p) => setStage(`جارٍ رفع المخطوط… ${Math.round(p * 100)}%`) })
    } catch (err) {
      // The request exists; let the author retry the upload from its page.
      nav(`/account/s/${data.id}`, { state: { uploadError: errorText(err) } })
      return
    }
    nav(`/account/s/${data.id}`, { state: { justSubmitted: true } })
  }

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value })
  return (
    <form className="container section stack" onSubmit={submit}>
      <h1>إرسال مخطوط للدراسة</h1>
      <p className="muted">ترسل الآن المخطوط فقط. إن قُبل، تختار مواصفات الطبعة وترى التكلفة من صفحة طلبك.</p>
      <div className="card">
        <h3>معلومات الكتاب</h3>
        <div className="grid-2" style={{ gap: '0 1.25rem' }}>
          <div className="field"><label htmlFor="t">عنوان الكتاب *</label><input id="t" required maxLength={200} value={f.title} onChange={set('title')} /></div>
          <div className="field"><label htmlFor="g">النوع الأدبي</label><input id="g" maxLength={80} placeholder="رواية، شعر، قصص، دراسة…" value={f.genre} onChange={set('genre')} /></div>
        </div>
        <div className="field"><label htmlFor="s">ملخص العمل *</label><textarea id="s" required maxLength={5000} value={f.synopsis} onChange={set('synopsis')} /></div>
        <div className="field"><label htmlFor="b">نبذة عنك</label><textarea id="b" maxLength={3000} value={f.bio} onChange={set('bio')} style={{ minHeight: 80 }} /></div>
        <div className="field">
          <b style={{ display: 'block', marginBottom: '.35rem' }}>ملف المخطوط *</b>
          <label className="dropzone"
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); setFile(e.dataTransfer.files[0] ?? null) }}>
            {file ? <b>{file.name}</b> : 'اختر ملف المخطوط أو اسحبه إلى هنا'}
            <input ref={fileInput} type="file" accept={ACCEPT_MANUSCRIPT} className="sr-only" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          <div className="hint">Word أو PDF أو ODT، حتى 50 م.ب.</div>
        </div>
      </div>

      <div className="card">
        <label className="check"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /> أقرّ بأن العمل من تأليفي وأملك حقوق نشره.</label>
        <ErrorBox error={error} />
        <button className="btn lg" disabled={!agree || stage != null} style={{ marginTop: '.75rem' }}>{stage ?? 'إرسال الطلب'}</button>
      </div>
    </form>
  )
}

export function Account() {
  useTitle('طلباتي')
  const { profile, refresh } = useAuth()
  const nav = useNavigate()
  const [subs, setSubs] = useState<Submission[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [edit, setEdit] = useState(false)
  const [p, setP] = useState({ full_name: '', phone: '' })
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!profile) return
    setP({ full_name: profile.full_name, phone: profile.phone })
    setLoadError(null)
    supabase.from('submissions').select('*').eq('author_id', profile.id).order('created_at', { ascending: false })
      .then(({ data, error }) => { if (error) setLoadError(errorText(error)); else setSubs((data as Submission[]) ?? []) },
        (e) => setLoadError(errorText(e)))
  }, [profile, attempt])
  const save = async () => {
    const { error } = await supabase.from('profiles').update(p).eq('id', profile!.id)
    if (error) setError(errorText(error)); else { setEdit(false); refresh() }
  }
  return (
    <div className="container section stack">
      <div className="row between">
        <div>
          <h1 style={{ marginBottom: 0 }}>مرحبًا {profile?.full_name || ''}</h1>
          <span className="muted ltr">{profile?.email}</span>
        </div>
        <div className="row">
          <button className="btn secondary" onClick={() => setEdit(!edit)}>بياناتي</button>
          <Link to="/submit" className="btn">طلب نشر جديد</Link>
        </div>
      </div>
      {profile && !profile.phone && !edit && (
        <div className="alert info">أضف رقم هاتفك لتتواصل معك الدار بسرعة. <button className="btn secondary sm" onClick={() => setEdit(true)}>إضافة الهاتف</button></div>
      )}
      {edit && (
        <div className="card">
          <ErrorBox error={error} />
          <div className="grid-2" style={{ gap: '0 1.25rem' }}>
            <Field label="الاسم الكامل"><input value={p.full_name} onChange={(e) => setP({ ...p, full_name: e.target.value })} autoComplete="name" /></Field>
            <Field label="الهاتف"><input type="tel" className="ltr" value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value })} autoComplete="tel" /></Field>
          </div>
          <button className="btn" onClick={save}>حفظ</button>
        </div>
      )}
      <h2>طلبات النشر</h2>
      {loadError ? <LoadError error={loadError} onRetry={() => setAttempt((n) => n + 1)} /> : !subs ? <Spinner /> : subs.length === 0 ? (
        <div className="card empty">
          <p>لم ترسل أي طلب بعد.</p>
          <Link to="/publish" className="btn">احسب التكلفة وأرسل مخطوطك</Link>
        </div>
      ) : (
        <div className="card table-wrap" style={{ padding: 0 }}>
          <table>
            <thead><tr><th>#</th><th>العنوان</th><th>الحالة</th><th>التاريخ</th><th>التكلفة</th></tr></thead>
            <tbody>
              {subs.map((s) => (
                <tr key={s.id} className="clickable" onClick={rowOpen(() => nav(`/account/s/${s.id}`))}>
                  <td>{s.ref}</td>
                  <td><Link to={`/account/s/${s.id}`}>{s.title}</Link></td>
                  <td><SubmissionBadge status={s.status} /></td>
                  <td>{dateOnly(s.created_at)}</td>
                  <td>{money(s.final_price ?? s.quote?.total, s.quote?.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

const statusExplain: Record<string, string> = {
  submitted: 'وصلنا طلبك، وسيبدأ فريق القراءة بدراسته قريبًا.',
  under_review: 'لجنة القراءة تدرس مخطوطك الآن.',
  accepted: 'قُبل مخطوطك. اختر الآن مواصفات الطبعة لترى التكلفة، ثم تؤكد الدار السعر وتبدأ الإنجاز.',
  rejected: 'نعتذر، لم يُقبل العمل للنشر هذه المرة.',
  in_production: 'قُبل كتابك للنشر، وهذه مراحل إنجازه. تتحدّث الصفحة وحدها مع كل خطوة.',
  completed: 'اكتمل كتابك. شكرًا لثقتك بنا.',
  cancelled: 'أُلغي هذا الطلب.',
}

export function SubmissionView() {
  const { id } = useParams()
  const data = useSubmission(id)
  const loc = useLocation()
  const flash = loc.state as { justSubmitted?: boolean; uploadError?: string } | null
  const [error, setError] = useState<string | null>(null)
  useTitle(data.submission?.title)
  if (data.loading) return <Spinner />
  if (!data.submission) return <div className="narrow section"><div className="alert error">{data.error}</div></div>
  const s = data.submission
  const manuscripts = data.files.filter((f) => f.kind === 'manuscript')
  const authorFiles = data.files.filter((f) => f.kind === 'author')
  const cancel = async () => {
    if (!window.confirm('إلغاء الطلب نهائيًا؟')) return
    const { error } = await supabase.rpc('cancel_submission', { p_id: s.id })
    if (error) setError(errorText(error)); else data.reload()
  }
  return (
    <div className="container section stack">
      {flash?.justSubmitted && <div className="alert ok">تم إرسال طلبك بنجاح. ستصلك الردود هنا.</div>}
      {flash?.uploadError && manuscripts.length === 0 && <div className="alert error">حُفظ الطلب لكن فشل رفع الملف: {flash.uploadError}. أعد رفعه أدناه.</div>}
      <ErrorBox error={error} />
      <div className="row between">
        <div>
          <small className="muted">طلب رقم {s.ref} · {dateOnly(s.created_at)}</small>
          <h1 style={{ marginBottom: '.25rem' }}>{s.title}</h1>
          <SubmissionBadge status={s.status} />
        </div>
        {['submitted', 'under_review', 'accepted'].includes(s.status) && <button className="btn danger" onClick={cancel}>إلغاء الطلب</button>}
      </div>
      <div className="alert info">{statusExplain[s.status]}{s.decision_note && <><br /><b>ملاحظة الدار:</b> {s.decision_note}</>}</div>

      <div className="grid-2" style={{ gridTemplateColumns: 'minmax(0, 1.6fr) minmax(280px, 1fr)' }}>
        <div className="stack">
          {s.status === 'accepted' && <ChooseSpecs submission={s} onDone={data.reload} />}
          {data.stages.length > 0 && (
            <div className="card">
              <Progress stages={data.stages} />
              <div style={{ marginTop: '1.5rem' }}><StageTimeline data={data} mode="author" /></div>
            </div>
          )}
          <div className="card">
            <h3>المخطوط</h3>
            <FileList files={manuscripts} onChange={data.reload} />
            {manuscripts.length === 0 && <p className="muted">لم يُرفع ملف بعد.</p>}
            {['submitted', 'under_review'].includes(s.status) && (
              <UploadBox submissionId={s.id} kind="manuscript" accept={ACCEPT_MANUSCRIPT} onDone={data.reload}
                label={manuscripts.length ? 'رفع نسخة محدّثة من المخطوط' : 'ارفع ملف المخطوط'} />
            )}
          </div>
          {['in_production', 'completed'].includes(s.status) && (
            <div className="card">
              <h3>ملفات أرسلتَها للدار</h3>
              <p className="muted">صور، نصوص معدّلة، سيرة ذاتية، صورتك الشخصية للغلاف…</p>
              <FileList files={authorFiles} onChange={data.reload} />
              <UploadBox submissionId={s.id} kind="author" accept=".doc,.docx,.pdf,.odt,.rtf,.txt,.zip,.jpg,.jpeg,.png,.webp" onDone={data.reload} />
            </div>
          )}
          <MessagesPanel data={data} />
        </div>
        <div className="stack">
          {(s.quote || s.final_price != null) && (
            <div className="card receipt" style={{ position: 'static' }}>
              <h3>التكلفة</h3>
              {s.final_price != null
                ? <div className="alert ok">السعر المعتمد: <b>{money(s.final_price, s.quote?.currency)}</b></div>
                : <div className="alert info">تقدير حسب المواصفات التي اخترتها، بانتظار تأكيد الدار.</div>}
              {s.quote && <QuoteLines quote={s.quote} />}
            </div>
          )}
          <EventsFeed events={data.events} />
        </div>
      </div>
    </div>
  )
}

// After acceptance: the author picks the print specs; the database prices them.
function ChooseSpecs({ submission, onDone }: { submission: Submission; onDone: () => void }) {
  const { pricing, error: pricingError, retry } = usePricing()
  const chosen = submission.quote != null
  const [opts, setOpts] = useState<QuoteOptions | null>(chosen ? (submission.options as QuoteOptions) : null)
  const [editing, setEditing] = useState(!chosen)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { if (pricing && !opts) setOpts(defaultOptions(pricing)) }, [pricing, opts])

  const confirm = async () => {
    if (!opts) return
    setBusy(true); setError(null)
    const { error } = await supabase.rpc('choose_options', { p_id: submission.id, p_options: opts })
    setBusy(false)
    if (error) setError(errorText(error)); else { setEditing(false); onDone() }
  }

  if (!editing) {
    return (
      <div className="card">
        <h3>مواصفات الطبعة</h3>
        <p>اخترت المواصفات، والتكلفة التقديرية معروضة بجانب الصفحة. ستؤكد الدار السعر النهائي ثم تبدأ مراحل الإنجاز.</p>
        <button className="btn secondary" onClick={() => setEditing(true)}>تعديل المواصفات</button>
      </div>
    )
  }
  return (
    <div className="stack">
      <h2>اختر مواصفات الطبعة</h2>
      {pricingError ? <LoadError error={pricingError} onRetry={retry} /> : !pricing || !opts ? <Spinner /> : (
        <>
          <PriceCalculator pricing={pricing} value={opts} onChange={setOpts} />
          <ErrorBox error={error} />
          <div className="row">
            <button className="btn lg" disabled={busy} onClick={confirm}>{busy ? 'جارٍ الحفظ…' : 'اعتماد هذه المواصفات'}</button>
            {chosen && <button className="btn ghost" onClick={() => setEditing(false)}>إلغاء</button>}
          </div>
        </>
      )}
    </div>
  )
}
