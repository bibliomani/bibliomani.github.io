import { useEffect, useState } from 'react'
import { supabase, errorText } from '../lib/supabase'
import { money } from '../lib/labels'
import type { Pricing, Quote, QuoteOptions } from '../lib/types'

export function usePricing() {
  const [pricing, setPricing] = useState<Pricing | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    setError(null)
    supabase.from('settings').select('value').eq('key', 'pricing').maybeSingle()
      .then(({ data, error }) => {
        if (error) setError(errorText(error))
        else if (!data) setError('جدول الأسعار غير مُعدّ بعد.')
        else setPricing(data.value as Pricing)
      }, (e) => setError(errorText(e)))
  }, [attempt])
  return { pricing, error, retry: () => setAttempt((n) => n + 1) }
}

export function defaultOptions(p: Pricing): QuoteOptions {
  return {
    pages: 160,
    copies: Math.max(p.min_copies, Math.min(300, p.max_copies)),
    size: p.sizes[0]?.id ?? '',
    paper: p.papers[0]?.id ?? '',
    interior: p.interior[0]?.id ?? '',
    cover: p.covers[0]?.id ?? '',
    services: p.services.filter((s) => s.default && !s.required).map((s) => s.id),
  }
}

// The quote is computed by the database (same function that prices real
// submissions), so the number shown is always the number stored.
export function useQuote(options: QuoteOptions | null) {
  const [quote, setQuote] = useState<Quote | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const key = JSON.stringify(options)
  useEffect(() => {
    if (!options) return
    let alive = true
    setLoading(true)
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc('quote', { p_options: options })
      if (!alive) return
      setLoading(false)
      if (error) { setError(errorText(error)); return }
      setError(null)
      setQuote(data as Quote)
    }, 250)
    return () => { alive = false; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return { quote, error, loading }
}

interface Props {
  pricing: Pricing
  value: QuoteOptions
  onChange: (v: QuoteOptions) => void
  showReceipt?: boolean
}

export function PriceCalculator({ pricing, value, onChange, showReceipt = true }: Props) {
  const { quote, error, loading } = useQuote(value)
  const set = <K extends keyof QuoteOptions>(k: K, v: QuoteOptions[K]) => onChange({ ...value, [k]: v })
  const toggle = (id: string) =>
    set('services', value.services.includes(id) ? value.services.filter((s) => s !== id) : [...value.services, id])

  return (
    <div className="calc">
      <div className="card">
        <div className="two">
          <div className="field">
            <label htmlFor="pages">عدد صفحات الكتاب (تقريبًا)</label>
            <input id="pages" type="number" min={pricing.min_pages} max={pricing.max_pages} value={value.pages}
              onChange={(e) => set('pages', Number(e.target.value))} />
            <div className="hint">بين {pricing.min_pages} و {pricing.max_pages} صفحة، بعد الإخراج.</div>
          </div>
          <div className="field">
            <label htmlFor="copies">عدد النسخ المطبوعة</label>
            <input id="copies" type="number" min={pricing.min_copies} max={pricing.max_copies} step={50} value={value.copies}
              onChange={(e) => set('copies', Number(e.target.value))} />
            <div className="hint">
              أقل عدد {pricing.min_copies} نسخة.
              {pricing.discounts.length > 0 && ' تخفيض ابتداءً من ' + pricing.discounts.map((d) => `${d.from} نسخة (${d.percent}%)`).join('، ')}
            </div>
          </div>
          <div className="field">
            <label htmlFor="size">المقاس</label>
            <select id="size" value={value.size} onChange={(e) => set('size', e.target.value)}>
              {pricing.sizes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="paper">نوع الورق</label>
            <select id="paper" value={value.paper} onChange={(e) => set('paper', e.target.value)}>
              {pricing.papers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="interior">طباعة الصفحات</label>
            <select id="interior" value={value.interior} onChange={(e) => set('interior', e.target.value)}>
              {pricing.interior.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="cover">الغلاف</label>
            <select id="cover" value={value.cover} onChange={(e) => set('cover', e.target.value)}>
              {pricing.covers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        </div>
        <fieldset className="plain">
          <legend>الخدمات</legend>
          {pricing.services.map((s) => (
            <label key={s.id} className="check">
              <input type="checkbox" checked={s.required || value.services.includes(s.id)} disabled={s.required}
                onChange={() => toggle(s.id)} />
              {s.name}
              {s.required && <small>(إلزامية)</small>}
            </label>
          ))}
        </fieldset>
      </div>

      {showReceipt && (
        <div className={`card receipt ${loading ? 'loading' : ''}`} aria-live="polite">
          <h3>التكلفة التقديرية</h3>
          {error && <div className="alert error">{error}</div>}
          {quote && <QuoteLines quote={quote} />}
          {pricing.note && <p className="muted" style={{ marginTop: '1rem', fontSize: '.88rem' }}>{pricing.note}</p>}
        </div>
      )}
    </div>
  )
}

export function QuoteLines({ quote }: { quote: Quote }) {
  const c = quote.currency
  return (
    <>
      <div className="line"><span>الطباعة ({quote.copies} نسخة × {money(quote.per_copy_print, c)})</span><b>{money(quote.printing, c)}</b></div>
      {quote.discount > 0 && <div className="line sub"><span>تخفيض الكمية {quote.discount_percent}%</span><span>− {money(quote.discount, c)}</span></div>}
      {quote.services.map((s) => <div key={s.id} className="line sub"><span>{s.name}</span><span>{money(s.amount, c)}</span></div>)}
      <div className="line"><span>مجموع الخدمات</span><b>{money(quote.services_total, c)}</b></div>
      <div className="line"><span>أتعاب الدار</span><b>{money(quote.publisher_fee, c)}</b></div>
      <div className="line total"><span>الإجمالي</span><span>{money(quote.total, c)}</span></div>
      <div className="muted" style={{ fontSize: '.9rem' }}>أي {money(quote.per_copy_total, c)} للنسخة الواحدة</div>
      <div className="share"><span>حصة الدار (خدمات + أتعاب)</span><span>{money(quote.publisher_share, c)}</span></div>
    </>
  )
}
