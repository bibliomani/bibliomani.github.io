import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { site } from '../config'
import { supabase, errorText } from '../lib/supabase'
import { money } from '../lib/labels'
import type { Book, Pricing, QuoteOptions, StageTemplate } from '../lib/types'
import { BookCard, Cover } from '../components/BookCard'
import { Field, LoadError, Spinner } from '../components/Layout'
import { PriceCalculator, defaultOptions, usePricing } from '../components/PriceCalculator'
import { useTitle } from './useTitle'

function useBooks() {
  const [books, setBooks] = useState<Book[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    setError(null)
    supabase.from('books').select('*').eq('is_published', true)
      .order('featured', { ascending: false }).order('created_at', { ascending: false })
      .then(({ data, error }) => { if (error) setError(errorText(error)); else setBooks((data as Book[]) ?? []) },
        (e) => setError(errorText(e)))
  }, [attempt])
  return { books, error, retry: () => setAttempt((n) => n + 1) }
}

export function Home() {
  useTitle()
  const { books, error, retry } = useBooks()
  return (
    <>
      <section className="hero">
        <div className="container">
          <div>
            <h1>{site.tagline}</h1>
            <p className="lead">{site.about}</p>
            <div className="row" style={{ marginTop: '1.5rem' }}>
              <Link to="/publish" className="btn lg">انشر كتابك معنا</Link>
              <Link to="/books" className="btn secondary lg">تصفّح إصداراتنا</Link>
            </div>
          </div>
          <div className="hero-art" aria-hidden />
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="panel-title">
            <h2>أحدث الإصدارات</h2>
            <Link to="/books">كل الكتب</Link>
          </div>
          {error ? <LoadError error={error} onRetry={retry} /> : !books ? <Spinner /> : books.length === 0
            ? <div className="empty">ستُعرض إصدارات الدار هنا قريبًا.</div>
            : <div className="book-grid">{books.slice(0, 8).map((b) => <BookCard key={b.id} book={b} />)}</div>}
        </div>
      </section>

      <section className="section" style={{ background: 'var(--paper-2)' }}>
        <div className="container grid-2" style={{ alignItems: 'center' }}>
          <div>
            <h2>لديك مخطوط؟</h2>
            <p>احسب تكلفة النشر حسب عدد النسخ والمواصفات قبل أن ترسل أي شيء.</p>
            <Link to="/publish" className="btn">احسب التكلفة</Link>
          </div>
          <ol className="process">
            <li>ترسل مخطوطك وتختار مواصفات الطبعة.</li>
            <li>تدرسه لجنة القراءة وتردّ عليك في حسابك.</li>
            <li>بعد القبول تتابع التدقيق والإخراج والغلاف والطباعة، مرحلة بمرحلة.</li>
          </ol>
        </div>
      </section>
    </>
  )
}

export function Catalog() {
  useTitle('إصداراتنا')
  const { books, error, retry } = useBooks()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const cats = useMemo(() => [...new Set((books ?? []).map((b) => b.category).filter(Boolean))], [books])
  const shown = (books ?? []).filter((b) =>
    (!cat || b.category === cat) &&
    (!q || `${b.title} ${b.author_name}`.toLowerCase().includes(q.toLowerCase())))
  return (
    <div className="container section">
      <h1>إصداراتنا</h1>
      <div className="row" style={{ margin: '1rem 0 2rem' }}>
        <Field label="بحث في الكتب" hiddenLabel className="grow" style={{ maxWidth: 420, margin: 0 }}>
          <input type="search" placeholder="العنوان أو اسم الكاتب" value={q} onChange={(e) => setQ(e.target.value)} />
        </Field>
        {cats.length > 0 && (
          <Field label="التصنيف" hiddenLabel style={{ margin: 0 }}>
            <select value={cat} onChange={(e) => setCat(e.target.value)} style={{ width: 'auto' }}>
              <option value="">كل التصنيفات</option>
              {cats.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
        )}
      </div>
      {error ? <LoadError error={error} onRetry={retry} /> : !books ? <Spinner /> : shown.length === 0
        ? <div className="empty">لا توجد كتب مطابقة.</div>
        : <div className="book-grid">{shown.map((b) => <BookCard key={b.id} book={b} />)}</div>}
    </div>
  )
}

export function BookDetail() {
  const { slug } = useParams()
  const [book, setBook] = useState<Book | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    setError(null)
    supabase.from('books').select('*').eq('slug', slug ?? '').maybeSingle()
      .then(({ data, error }) => { if (error) setError(errorText(error)); else setBook((data as Book) ?? null) },
        (e) => setError(errorText(e)))
  }, [slug, attempt])
  useTitle(book?.title)
  if (error) return <div className="container section"><LoadError error={error} onRetry={() => setAttempt((n) => n + 1)} /></div>
  if (book === undefined) return <Spinner />
  if (book === null) return <NotFound />
  return (
    <div className="container section">
      <div className="book-detail">
        <Cover book={book} />
        <div>
          {book.category && <span className="badge">{book.category}</span>}
          <h1 style={{ marginTop: '.5rem' }}>{book.title}</h1>
          <p style={{ fontSize: '1.15rem', color: 'var(--ink-2)' }}>{book.author_name}</p>
          <dl className="meta-list">
            {book.price != null && <><dt>السعر</dt><dd>{money(book.price)}</dd></>}
            {book.pages && <><dt>عدد الصفحات</dt><dd>{book.pages}</dd></>}
            {book.publish_year && <><dt>سنة النشر</dt><dd>{book.publish_year}</dd></>}
            {book.isbn && <><dt>ردمك</dt><dd className="ltr" style={{ textAlign: 'start' }}>{book.isbn}</dd></>}
          </dl>
          <div style={{ whiteSpace: 'pre-wrap' }}>{book.description}</div>
          {book.buy_url && <a className="btn lg" href={book.buy_url} target="_blank" rel="noreferrer" style={{ marginTop: '1.5rem' }}>اطلب الكتاب</a>}
        </div>
      </div>
    </div>
  )
}

export function useStageTemplates() {
  const [list, setList] = useState<StageTemplate[]>([])
  useEffect(() => {
    supabase.from('stage_templates').select('*').eq('active', true).order('position')
      .then(({ data }) => setList((data as StageTemplate[]) ?? []))
  }, [])
  return list
}

export function Publish() {
  useTitle('انشر كتابك')
  const { pricing, error: pricingError, retry } = usePricing()
  const stages = useStageTemplates()
  const [opts, setOpts] = useState<QuoteOptions | null>(null)
  useEffect(() => { if (pricing && !opts) setOpts(defaultOptions(pricing)) }, [pricing, opts])
  return (
    <div className="container section stack">
      <div className="narrow" style={{ textAlign: 'center', marginBottom: '2rem' }}>
        <h1>انشر كتابك مع {site.shortName}</h1>
        <p className="lead muted">احسب التكلفة الآن، ثم أرسل مخطوطك للدراسة. بعد القبول تتابع كل مرحلة لحظة بلحظة من حسابك.</p>
        <Link to="/submit" className="btn lg" state={{ options: opts }}>أرسل مخطوطك</Link>
      </div>

      <h2>حاسبة التكلفة</h2>
      {pricingError ? <LoadError error={pricingError} onRetry={retry} /> : !pricing || !opts ? <Spinner /> : <PriceCalculator pricing={pricing as Pricing} value={opts} onChange={setOpts} />}

      {stages.length > 0 && (
        <>
          <h2 style={{ marginTop: '3rem' }}>مراحل نشر كتابك</h2>
          <div className="steps">
            <div className="step"><h3>إرسال المخطوط</h3><p>تملأ الطلب وترفع الملف.</p></div>
            <div className="step"><h3>الدراسة والقرار</h3><p>تدرس لجنة القراءة العمل وتردّ عليك.</p></div>
            {stages.map((s) => <div key={s.id} className="step"><h3>{s.name}</h3><p>{s.description}</p></div>)}
          </div>
        </>
      )}
      <div style={{ textAlign: 'center', marginTop: '2.5rem' }}>
        <Link to="/submit" className="btn lg" state={{ options: opts }}>أرسل مخطوطك الآن</Link>
      </div>
    </div>
  )
}

export function NotFound() {
  useTitle('الصفحة غير موجودة')
  return (
    <div className="narrow section empty">
      <h1>الصفحة غير موجودة</h1>
      <p>ربما نُقلت أو حُذفت.</p>
      <Link to="/" className="btn">العودة للرئيسية</Link>
    </div>
  )
}
