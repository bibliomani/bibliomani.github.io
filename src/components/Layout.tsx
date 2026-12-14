import { cloneElement, useId, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react'
import { Link, NavLink, Navigate, useLocation } from 'react-router-dom'
import { site } from '../config'
import { useAuth } from '../lib/auth'
import { configured } from '../lib/supabase'

export function Layout({ children }: { children: ReactNode }) {
  const { session, isStaff, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  return (
    <>
      <header className="header">
        <div className="container">
          <Link to="/" className="brand" onClick={close} aria-label={site.name}>
            <img src={`${import.meta.env.BASE_URL}brand/logo.png`} alt={site.name} width={68} height={46} />
          </Link>
          <nav className={`nav ${open ? 'open' : ''}`} onClick={close}>
            <NavLink to="/" end>الرئيسية</NavLink>
            <NavLink to="/books">إصداراتنا</NavLink>
            <NavLink to="/publish">انشر كتابك</NavLink>
            {session && <NavLink to="/account">طلباتي</NavLink>}
            {isStaff && <NavLink to="/staff">لوحة الدار</NavLink>}
            <span className="mobile-only">
              {session
                ? <button className="btn ghost" onClick={signOut}>خروج</button>
                : <Link to="/login" className="btn sm">دخول</Link>}
            </span>
          </nav>
          <div className="actions row">
            {session
              ? <button className="btn ghost sm" onClick={signOut}>خروج</button>
              : <>
                  <Link to="/login" className="btn ghost sm">دخول</Link>
                  <Link to="/signup" className="btn sm">حساب جديد</Link>
                </>}
          </div>
          <button className="btn ghost menu-btn" aria-label="القائمة" onClick={() => setOpen(!open)}>☰</button>
        </div>
      </header>
      {!configured && (
        <div className="container" style={{ marginTop: '1rem' }}>
          <div className="alert warn">لم يُربط الموقع بـ Supabase بعد: أضف VITE_SUPABASE_URL و VITE_SUPABASE_KEY.</div>
        </div>
      )}
      <main>{children}</main>
      <footer className="footer">
        <div className="container grid-3">
          <div>
            <img className="brand-logo" src={`${import.meta.env.BASE_URL}brand/logo-light.png`} alt={site.name} />
            <p>{site.tagline}</p>
          </div>
          <div>
            <h3>روابط</h3>
            <p><Link to="/books">إصداراتنا</Link><br /><Link to="/publish">انشر كتابك</Link><br /><Link to="/account">بوابة الكاتب</Link></p>
          </div>
          <div>
            <h3>تواصل معنا</h3>
            <p>
              <a href={`mailto:${site.email}`}>{site.email}</a><br />
              <a href={`tel:${site.phoneIntl}`} className="ltr" style={{ display: 'inline-block' }}>{site.phone}</a><br />
              {site.address}<br />
              {site.socials.map((s, i) => <span key={s.url}>{i > 0 && ' · '}<a href={s.url} target="_blank" rel="noreferrer">{s.name}</a></span>)}
            </p>
          </div>
        </div>
        <div className="container copy">© {new Date().getFullYear()} {site.name}. جميع الحقوق محفوظة.</div>
      </footer>
    </>
  )
}

export function Spinner() { return <div className="spinner" role="status" aria-label="جارٍ التحميل" /> }

export function RequireAuth({ children, staff = false }: { children: ReactNode; staff?: boolean }) {
  const { session, loading, isStaff, profile } = useAuth()
  const loc = useLocation()
  if (loading || (session && !profile)) return <Spinner />
  if (!session) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />
  if (staff && !isStaff) return <div className="narrow section"><div className="alert error">هذه الصفحة لطاقم الدار فقط.</div></div>
  return <>{children}</>
}

export function ErrorBox({ error }: { error: string | null }) {
  return error ? <div className="alert error" role="alert">{error}</div> : null
}

// A label tied to its control (screen readers read it; clicking it focuses the field).
export function Field({ label, hint, children, className, style, hiddenLabel }: {
  label: ReactNode
  hint?: ReactNode
  children: ReactElement<{ id?: string; 'aria-describedby'?: string }>
  className?: string
  style?: CSSProperties
  hiddenLabel?: boolean
}) {
  const auto = useId()
  const id = children.props.id ?? auto
  const hintId = hint ? `${id}-hint` : undefined
  return (
    <div className={`field ${className ?? ''}`} style={style}>
      <label htmlFor={id} className={hiddenLabel ? 'sr-only' : undefined}>{label}</label>
      {cloneElement(children, { id, 'aria-describedby': hintId })}
      {hint && <div className="hint" id={hintId}>{hint}</div>}
    </div>
  )
}

// A failed request says so and offers a retry, instead of looking empty.
export function LoadError({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return (
    <div className="alert error" role="alert">
      تعذّر التحميل: {error}
      {onRetry && <> <button className="btn secondary sm" onClick={onRetry} style={{ marginInlineStart: '.5rem' }}>إعادة المحاولة</button></>}
    </div>
  )
}

// Clicking anywhere on a table row opens it; the link inside stays the real control.
export function rowOpen(go: () => void) {
  return (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('a, button, input, select, textarea')) return
    if (window.getSelection()?.toString()) return
    go()
  }
}
