import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { supabase, errorText } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { ErrorBox } from '../components/Layout'
import { useTitle } from './useTitle'

const redirectTo = (path: string) => `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}`

function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}

// One way in: a Google account. Writers and staff use the same button;
// the owner grants staff roles afterwards from the Team screen.
export function Login() {
  useTitle('الدخول')
  const { session } = useAuth()
  const [params] = useSearchParams()
  const next = params.get('next') || '/account'
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (session) return <Navigate to={next} replace />

  const google = async () => {
    setBusy(true); setError(null)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: redirectTo(next), queryParams: { prompt: 'select_account' } },
    })
    if (error) { setBusy(false); setError(errorText(error)) }
  }

  return (
    <div className="auth-box card">
      <h2>الدخول إلى حسابك</h2>
      <p className="muted">للكتّاب الراغبين في النشر، ولطاقم الدار. أول دخول ينشئ حسابك تلقائيًا.</p>
      <ErrorBox error={error} />
      <button className="btn secondary lg" style={{ width: '100%' }} onClick={google} disabled={busy}>
        <GoogleMark /> {busy ? 'جارٍ التحويل إلى Google…' : 'المتابعة بحساب Google'}
      </button>
      <p className="muted" style={{ marginTop: '1rem', fontSize: '.88rem' }}>
        نستعمل من حسابك اسمك وبريدك فقط، لنراسلك بخصوص طلباتك.
      </p>
    </div>
  )
}

// Old addresses (/signup, /forgot, /reset) lead to the same page.
export function ToLogin() {
  const [params] = useSearchParams()
  return <Navigate to={`/login${params.toString() ? `?${params}` : ''}`} replace />
}
