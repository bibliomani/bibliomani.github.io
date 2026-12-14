import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase, errorText } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { ErrorBox } from '../components/Layout'
import { useTitle } from './useTitle'

const redirectTo = (path: string) => `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}`

export function Login() {
  useTitle('تسجيل الدخول')
  const { session } = useAuth()
  const [params] = useSearchParams()
  const next = params.get('next') || '/account'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const nav = useNavigate()
  if (session) return <Navigate to={next} replace />
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) setError(errorText(error)); else nav(next, { replace: true })
  }
  return (
    <div className="auth-box card">
      <h2>تسجيل الدخول</h2>
      <form onSubmit={submit}>
        <ErrorBox error={error} />
        <div className="field"><label htmlFor="email">البريد الإلكتروني</label><input id="email" type="email" className="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></div>
        <div className="field"><label htmlFor="pw">كلمة المرور</label><input id="pw" type="password" className="ltr" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></div>
        <button className="btn" style={{ width: '100%' }} disabled={busy}>دخول</button>
      </form>
      <p style={{ marginTop: '1rem' }}><Link to="/forgot">نسيت كلمة المرور؟</Link></p>
      <p>ليس لديك حساب؟ <Link to={`/signup?next=${encodeURIComponent(next)}`}>أنشئ حسابًا</Link></p>
    </div>
  )
}

export function Signup() {
  useTitle('حساب جديد')
  const { session } = useAuth()
  const [params] = useSearchParams()
  const next = params.get('next') || '/account'
  const [f, setF] = useState({ name: '', phone: '', email: '', password: '' })
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const nav = useNavigate()
  if (session) return <Navigate to={next} replace />
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (f.password.length < 8) { setError('كلمة المرور قصيرة: 8 أحرف على الأقل.'); return }
    setBusy(true); setError(null)
    const { data, error } = await supabase.auth.signUp({
      email: f.email.trim(),
      password: f.password,
      options: { data: { full_name: f.name.trim(), phone: f.phone.trim() }, emailRedirectTo: redirectTo(next) },
    })
    setBusy(false)
    if (error) { setError(errorText(error)); return }
    if (data.session) nav(next, { replace: true }); else setSent(true)
  }
  if (sent) return (
    <div className="auth-box card">
      <h2>تحقّق من بريدك</h2>
      <p>أرسلنا رابط تفعيل إلى <b className="ltr">{f.email}</b>. افتحه لإكمال التسجيل.</p>
    </div>
  )
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })
  return (
    <div className="auth-box card">
      <h2>حساب جديد</h2>
      <p className="muted">للكتّاب الراغبين في النشر، ولطاقم الدار.</p>
      <form onSubmit={submit}>
        <ErrorBox error={error} />
        <div className="field"><label htmlFor="name">الاسم الكامل</label><input id="name" required value={f.name} onChange={set('name')} autoComplete="name" /></div>
        <div className="field"><label htmlFor="phone">رقم الهاتف</label><input id="phone" type="tel" className="ltr" value={f.phone} onChange={set('phone')} autoComplete="tel" /></div>
        <div className="field"><label htmlFor="email">البريد الإلكتروني</label><input id="email" type="email" className="ltr" required value={f.email} onChange={set('email')} autoComplete="email" /></div>
        <div className="field"><label htmlFor="pw">كلمة المرور</label><input id="pw" type="password" className="ltr" required minLength={8} value={f.password} onChange={set('password')} autoComplete="new-password" /><div className="hint">8 أحرف على الأقل.</div></div>
        <button className="btn" style={{ width: '100%' }} disabled={busy}>إنشاء الحساب</button>
      </form>
      <p style={{ marginTop: '1rem' }}>لديك حساب؟ <Link to={`/login?next=${encodeURIComponent(next)}`}>سجّل الدخول</Link></p>
    </div>
  )
}

export function Forgot() {
  useTitle('استعادة كلمة المرور')
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError(null)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirectTo('/reset') })
    if (error) setError(errorText(error)); else setSent(true)
  }
  return (
    <div className="auth-box card">
      <h2>استعادة كلمة المرور</h2>
      {sent ? <div className="alert ok">إن كان البريد مسجّلًا فستصلك رسالة فيها رابط لتعيين كلمة مرور جديدة.</div> : (
        <form onSubmit={submit}>
          <ErrorBox error={error} />
          <div className="field"><label htmlFor="email">البريد الإلكتروني</label><input id="email" type="email" className="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <button className="btn" style={{ width: '100%' }}>إرسال الرابط</button>
        </form>
      )}
    </div>
  )
}

export function Reset() {
  useTitle('كلمة مرور جديدة')
  const { session, loading } = useAuth()
  const [pw, setPw] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (pw.length < 8) { setError('كلمة المرور قصيرة: 8 أحرف على الأقل.'); return }
    const { error } = await supabase.auth.updateUser({ password: pw })
    if (error) setError(errorText(error)); else setDone(true)
  }
  if (!loading && !session) return <div className="auth-box card"><div className="alert error">الرابط غير صالح أو انتهت مدته. اطلب رابطًا جديدًا.</div><Link to="/forgot">طلب رابط جديد</Link></div>
  return (
    <div className="auth-box card">
      <h2>كلمة مرور جديدة</h2>
      {done ? <div className="alert ok">تم الحفظ. <Link to="/account">انتقل إلى حسابك</Link></div> : (
        <form onSubmit={submit}>
          <ErrorBox error={error} />
          <div className="field"><label htmlFor="pw">كلمة المرور الجديدة</label><input id="pw" type="password" className="ltr" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></div>
          <button className="btn" style={{ width: '100%' }}>حفظ</button>
        </form>
      )}
    </div>
  )
}
