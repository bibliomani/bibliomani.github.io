import { useEffect, useState } from 'react'
import { supabase, coverUrl, errorText } from '../../lib/supabase'
import { roleLabel, staffRoles } from '../../lib/labels'
import type { Book, Pricing, Profile, Role, StageRole, StageTemplate } from '../../lib/types'
import { ErrorBox, Spinner } from '../../components/Layout'
import { useTitle } from '../useTitle'

// ---------------------------------------------------------------- Catalog
const emptyBook: Partial<Book> = { slug: '', title: '', author_name: '', description: '', category: '', isbn: '', buy_url: '', is_published: true, featured: false }

function slugify(s: string) {
  const latin = s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return latin || `book-${Math.random().toString(36).slice(2, 8)}`
}

export function BooksAdmin() {
  useTitle('الكتالوج')
  const [books, setBooks] = useState<Book[] | null>(null)
  const [edit, setEdit] = useState<Partial<Book> | null>(null)
  const [cover, setCover] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const load = () => supabase.from('books').select('*').order('created_at', { ascending: false }).then(({ data }) => setBooks((data as Book[]) ?? []))
  useEffect(() => { load() }, [])

  const save = async () => {
    if (!edit) return
    setBusy(true); setError(null)
    try {
      const row = { ...edit }
      row.slug = row.slug?.trim() || slugify(row.title ?? '')
      if (cover) {
        const ext = cover.name.split('.').pop()?.toLowerCase() || 'jpg'
        const path = `${row.slug}-${Date.now()}.${ext}`
        const up = await supabase.storage.from('covers').upload(path, cover, { contentType: cover.type, cacheControl: '31536000' })
        if (up.error) throw up.error
        if (row.cover_path) await supabase.storage.from('covers').remove([row.cover_path])
        row.cover_path = path
      }
      const fields = (({ slug, title, author_name, description, category, cover_path, price, pages, isbn, publish_year, buy_url, is_published, featured }) =>
        ({ slug, title, author_name, description, category, cover_path, price: price === undefined || price === null || String(price) === '' ? null : Number(price), pages: pages ? Number(pages) : null, isbn, publish_year: publish_year ? Number(publish_year) : null, buy_url, is_published, featured }))(row as Book)
      const res = row.id ? await supabase.from('books').update(fields).eq('id', row.id) : await supabase.from('books').insert(fields)
      if (res.error) throw res.error
      setEdit(null); setCover(null); load()
    } catch (e) { setError(errorText(e)) }
    setBusy(false)
  }
  const remove = async (b: Book) => {
    if (!window.confirm(`حذف "${b.title}" من الكتالوج؟`)) return
    const { error } = await supabase.from('books').delete().eq('id', b.id)
    if (error) { setError(errorText(error)); return }
    if (b.cover_path) await supabase.storage.from('covers').remove([b.cover_path])
    load()
  }
  const set = (k: keyof Book) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setEdit({ ...edit, [k]: e.target.value })

  return (
    <div className="stack">
      <div className="row between"><h1 style={{ margin: 0 }}>الكتالوج</h1><button className="btn" onClick={() => { setEdit({ ...emptyBook }); setCover(null) }}>إضافة كتاب</button></div>
      <ErrorBox error={error} />
      {edit && (
        <div className="card">
          <h3>{edit.id ? 'تعديل كتاب' : 'كتاب جديد'}</h3>
          <div className="grid-2" style={{ gap: '0 1.25rem' }}>
            <div className="field"><label>العنوان *</label><input value={edit.title ?? ''} onChange={set('title')} /></div>
            <div className="field"><label>الكاتب *</label><input value={edit.author_name ?? ''} onChange={set('author_name')} /></div>
            <div className="field"><label>التصنيف</label><input value={edit.category ?? ''} onChange={set('category')} placeholder="رواية، شعر…" /></div>
            <div className="field"><label>المعرّف في الرابط (slug)</label><input className="ltr" value={edit.slug ?? ''} onChange={set('slug')} placeholder="my-book" /><div className="hint">حروف لاتينية صغيرة وأرقام و-. يُولَّد تلقائيًا إن تُرك فارغًا.</div></div>
            <div className="field"><label>السعر (دج)</label><input type="number" value={edit.price ?? ''} onChange={set('price')} /></div>
            <div className="field"><label>عدد الصفحات</label><input type="number" value={edit.pages ?? ''} onChange={set('pages')} /></div>
            <div className="field"><label>سنة النشر</label><input type="number" value={edit.publish_year ?? ''} onChange={set('publish_year')} /></div>
            <div className="field"><label>ردمك ISBN</label><input className="ltr" value={edit.isbn ?? ''} onChange={set('isbn')} /></div>
          </div>
          <div className="field"><label>رابط الشراء (اختياري)</label><input className="ltr" value={edit.buy_url ?? ''} onChange={set('buy_url')} placeholder="https://…" /></div>
          <div className="field"><label>الوصف</label><textarea value={edit.description ?? ''} onChange={set('description')} /></div>
          <div className="field">
            <label>الغلاف (JPG/PNG/WebP، حتى 5 م.ب)</label>
            <div className="row">
              {edit.cover_path && !cover && <img src={coverUrl(edit.cover_path) ?? ''} alt="" style={{ width: 60, borderRadius: 6 }} />}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setCover(e.target.files?.[0] ?? null)} style={{ width: 'auto' }} />
            </div>
          </div>
          <label className="check"><input type="checkbox" checked={!!edit.is_published} onChange={(e) => setEdit({ ...edit, is_published: e.target.checked })} /> منشور في الموقع</label>
          <label className="check"><input type="checkbox" checked={!!edit.featured} onChange={(e) => setEdit({ ...edit, featured: e.target.checked })} /> مميّز (يظهر أولًا)</label>
          <div className="row" style={{ marginTop: '1rem' }}>
            <button className="btn" disabled={busy || !edit.title || !edit.author_name} onClick={save}>{busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
            <button className="btn ghost" onClick={() => setEdit(null)}>إلغاء</button>
          </div>
        </div>
      )}
      {!books ? <Spinner /> : (
        <div className="card table-wrap" style={{ padding: 0 }}>
          {books.length === 0 ? <div className="empty">الكتالوج فارغ.</div> : (
            <table>
              <thead><tr><th></th><th>العنوان</th><th>الكاتب</th><th>الحالة</th><th></th></tr></thead>
              <tbody>{books.map((b) => (
                <tr key={b.id}>
                  <td style={{ width: 56 }}>{b.cover_path && <img src={coverUrl(b.cover_path) ?? ''} alt="" style={{ width: 40, borderRadius: 4 }} />}</td>
                  <td><b>{b.title}</b>{b.featured && <span className="badge in_production" style={{ marginInlineStart: 6 }}>مميّز</span>}</td>
                  <td>{b.author_name}</td>
                  <td>{b.is_published ? <span className="badge done">منشور</span> : <span className="badge">مسودة</span>}</td>
                  <td className="row" style={{ justifyContent: 'flex-end' }}>
                    <button className="btn secondary sm" onClick={() => { setEdit(b); setCover(null) }}>تعديل</button>
                    <button className="btn danger sm" onClick={() => remove(b)}>حذف</button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </div>
      )}
      <p className="muted">صفحات الكتب الجديدة تظهر في الموقع فورًا. معاينات المشاركة على فيسبوك وجوجل تتحدّث مع إعادة البناء اليومية التلقائية.</p>
    </div>
  )
}

// ---------------------------------------------------------------- Pricing
type Col = { key: string; label: string; type?: 'number' | 'text' | 'bool'; width?: string }

function ListEditor<T extends object>({ title, items, cols, onChange, blank }: {
  title: string; items: T[]; cols: Col[]; onChange: (v: T[]) => void; blank: T
}) {
  const grid = cols.map((c) => c.width ?? '1fr').join(' ') + ' auto'
  return (
    <div className="card list-editor">
      <div className="panel-title"><h3>{title}</h3><button className="btn secondary sm" onClick={() => onChange([...items, { ...blank }])}>+ إضافة</button></div>
      {items.map((it, i) => (
        <div className="item" key={i} style={{ gridTemplateColumns: grid }}>
          {cols.map((c) => { const v = (it as Record<string, unknown>)[c.key]; return (
            <div key={c.key}>
              <label>{c.label}</label>
              {c.type === 'bool'
                ? <input type="checkbox" checked={!!v} onChange={(e) => onChange(items.map((x, j) => j === i ? { ...x, [c.key]: e.target.checked } : x))} />
                : <input type={c.type === 'number' ? 'number' : 'text'} step="any" className={c.key === 'id' ? 'ltr' : ''}
                    value={String(v ?? '')}
                    onChange={(e) => onChange(items.map((x, j) => j === i ? { ...x, [c.key]: c.type === 'number' ? Number(e.target.value) : e.target.value } : x))} />}
            </div>
          ) })}
          <button className="btn ghost sm" aria-label="حذف" onClick={() => onChange(items.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
    </div>
  )
}

export function PricingAdmin() {
  useTitle('الأسعار')
  const [p, setP] = useState<Pricing | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { supabase.from('settings').select('value').eq('key', 'pricing').single().then(({ data }) => setP(data?.value as Pricing)) }, [])
  if (!p) return <Spinner />
  const up = (patch: Partial<Pricing>) => { setP({ ...p, ...patch }); setMsg(null) }
  const save = async () => {
    setError(null)
    const ids = [p.sizes, p.papers, p.interior, p.covers, p.services].flat().map((x) => x.id)
    if (ids.some((x) => !/^[a-z0-9_]+$/.test(x))) { setError('كل معرّف (id) يجب أن يكون حروفًا لاتينية صغيرة أو أرقامًا أو _.'); return }
    const { error } = await supabase.from('settings').update({ value: p, updated_at: new Date().toISOString() }).eq('key', 'pricing')
    if (error) setError(errorText(error)); else setMsg('حُفظت الأسعار. الحاسبة تستعملها فورًا.')
  }
  const num = (k: keyof Pricing) => (e: React.ChangeEvent<HTMLInputElement>) => up({ [k]: Number(e.target.value) } as Partial<Pricing>)
  return (
    <div className="stack">
      <div className="row between"><h1 style={{ margin: 0 }}>الأسعار</h1><button className="btn" onClick={save}>حفظ التغييرات</button></div>
      <div className="alert info">
        سعر طباعة النسخة = عدد الصفحات × سعر الصفحة (حسب المقاس) × معامل الورق × معامل الطباعة + سعر الغلاف.
        ثم يُطرح تخفيض الكمية، وتُضاف الخدمات (مبلغ ثابت + سعر لكل صفحة)، ثم أتعاب الدار كنسبة من الطباعة.
        <br />المعرّف (id) لا يُغيَّر بعد استعماله، فالطلبات القديمة تحفظه.
      </div>
      <ErrorBox error={error} />
      {msg && <div className="alert ok">{msg}</div>}
      <div className="card">
        <div className="grid-3" style={{ gap: '0 1rem' }}>
          <div className="field"><label>العملة</label><input value={p.currency} onChange={(e) => up({ currency: e.target.value })} /></div>
          <div className="field"><label>أتعاب الدار %</label><input type="number" value={p.publisher_margin_percent} onChange={num('publisher_margin_percent')} /></div>
          <div className="field"><label>أقل عدد نسخ</label><input type="number" value={p.min_copies} onChange={num('min_copies')} /></div>
          <div className="field"><label>أكبر عدد نسخ</label><input type="number" value={p.max_copies} onChange={num('max_copies')} /></div>
          <div className="field"><label>أقل عدد صفحات</label><input type="number" value={p.min_pages} onChange={num('min_pages')} /></div>
          <div className="field"><label>أكبر عدد صفحات</label><input type="number" value={p.max_pages} onChange={num('max_pages')} /></div>
        </div>
        <div className="field"><label>ملاحظة تحت الحاسبة</label><input value={p.note ?? ''} onChange={(e) => up({ note: e.target.value })} /></div>
      </div>
      <ListEditor title="المقاسات" items={p.sizes} onChange={(v) => up({ sizes: v })} blank={{ id: '', name: '', page_cost: 0 }}
        cols={[{ key: 'id', label: 'id', width: '110px' }, { key: 'name', label: 'الاسم' }, { key: 'page_cost', label: 'سعر الصفحة', type: 'number', width: '120px' }]} />
      <ListEditor title="الورق" items={p.papers} onChange={(v) => up({ papers: v })} blank={{ id: '', name: '', factor: 1 }}
        cols={[{ key: 'id', label: 'id', width: '110px' }, { key: 'name', label: 'الاسم' }, { key: 'factor', label: 'المعامل', type: 'number', width: '120px' }]} />
      <ListEditor title="طباعة الصفحات" items={p.interior} onChange={(v) => up({ interior: v })} blank={{ id: '', name: '', factor: 1 }}
        cols={[{ key: 'id', label: 'id', width: '110px' }, { key: 'name', label: 'الاسم' }, { key: 'factor', label: 'المعامل', type: 'number', width: '120px' }]} />
      <ListEditor title="الأغلفة" items={p.covers} onChange={(v) => up({ covers: v })} blank={{ id: '', name: '', cost: 0 }}
        cols={[{ key: 'id', label: 'id', width: '110px' }, { key: 'name', label: 'الاسم' }, { key: 'cost', label: 'السعر للنسخة', type: 'number', width: '120px' }]} />
      <ListEditor title="الخدمات" items={p.services} onChange={(v) => up({ services: v })} blank={{ id: '', name: '', fixed: 0, per_page: 0 }}
        cols={[{ key: 'id', label: 'id', width: '110px' }, { key: 'name', label: 'الاسم' }, { key: 'fixed', label: 'مبلغ ثابت', type: 'number', width: '100px' }, { key: 'per_page', label: 'لكل صفحة', type: 'number', width: '90px' }, { key: 'required', label: 'إلزامية', type: 'bool', width: '60px' }, { key: 'default', label: 'مختارة مسبقًا', type: 'bool', width: '80px' }]} />
      <ListEditor title="تخفيضات الكمية" items={p.discounts} onChange={(v) => up({ discounts: v })} blank={{ from: 0, percent: 0 }}
        cols={[{ key: 'from', label: 'ابتداءً من (نسخة)', type: 'number' }, { key: 'percent', label: 'التخفيض %', type: 'number' }]} />
      <div><button className="btn" onClick={save}>حفظ التغييرات</button></div>
    </div>
  )
}

// ---------------------------------------------------------------- Stages
export function StagesAdmin() {
  useTitle('مراحل الإنتاج')
  const [list, setList] = useState<StageTemplate[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const load = () => supabase.from('stage_templates').select('*').order('position').then(({ data }) => setList((data as StageTemplate[]) ?? []))
  useEffect(() => { load() }, [])
  if (!list) return <Spinner />
  const up = (i: number, patch: Partial<StageTemplate>) => { setList(list.map((x, j) => j === i ? { ...x, ...patch } : x)); setMsg(null) }
  const move = (i: number, d: number) => {
    const j = i + d; if (j < 0 || j >= list.length) return
    const next = [...list];[next[i], next[j]] = [next[j], next[i]]; setList(next)
  }
  const save = async () => {
    setError(null)
    const rows = list.map((s, i) => ({ ...s, position: i + 1 }))
    const { error } = await supabase.from('stage_templates').upsert(rows)
    if (error) setError(errorText(error)); else { setMsg('حُفظت المراحل. تُطبَّق على الطلبات التي تُقبل من الآن.'); load() }
  }
  const add = async () => {
    const { error } = await supabase.from('stage_templates').insert({ position: list.length + 1, name: 'مرحلة جديدة', role: 'owner' })
    if (error) setError(errorText(error)); else load()
  }
  const remove = async (s: StageTemplate) => {
    if (!window.confirm(`حذف مرحلة "${s.name}"؟ (الطلبات الجارية تحتفظ بمراحلها)`)) return
    const { error } = await supabase.from('stage_templates').delete().eq('id', s.id)
    if (error) setError(errorText(error)); else load()
  }
  return (
    <div className="stack">
      <div className="row between"><h1 style={{ margin: 0 }}>مراحل الإنتاج</h1><div className="row"><button className="btn secondary" onClick={add}>+ مرحلة</button><button className="btn" onClick={save}>حفظ</button></div></div>
      <div className="alert info">هذه المراحل تُنسخ لكل كتاب عند قبوله. كل مرحلة مسندة إلى دور، وأصحاب ذلك الدور هم من يحدّثونها. مرحلة دور "الكاتب" تُفتح له تلقائيًا ليوافق أو يطلب تعديلًا.</div>
      <ErrorBox error={error} />
      {msg && <div className="alert ok">{msg}</div>}
      {list.map((s, i) => (
        <div key={s.id} className="card" style={{ opacity: s.active ? 1 : .55 }}>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <b style={{ fontSize: '1.3rem', width: 28 }}>{i + 1}</b>
            <div className="grow field" style={{ margin: 0 }}><label>الاسم</label><input value={s.name} onChange={(e) => up(i, { name: e.target.value })} /></div>
            <div className="field" style={{ margin: 0 }}><label>المسؤول</label>
              <select value={s.role} onChange={(e) => up(i, { role: e.target.value as StageRole })}>
                {(Object.keys(roleLabel) as StageRole[]).map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}
              </select>
            </div>
            <button className="btn ghost sm" onClick={() => move(i, -1)} aria-label="أعلى">▲</button>
            <button className="btn ghost sm" onClick={() => move(i, 1)} aria-label="أسفل">▼</button>
          </div>
          <div className="field" style={{ marginTop: '.75rem' }}><label>الوصف (يراه الكاتب)</label><input value={s.description} onChange={(e) => up(i, { description: e.target.value })} /></div>
          <div className="row between">
            <label className="check"><input type="checkbox" checked={s.active} onChange={(e) => up(i, { active: e.target.checked })} /> مفعّلة</label>
            <button className="btn danger sm" onClick={() => remove(s)}>حذف</button>
          </div>
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- Team
export function TeamAdmin() {
  useTitle('الطاقم')
  const [staff, setStaff] = useState<Profile[] | null>(null)
  const [email, setEmail] = useState('')
  const [roles, setRoles] = useState<Role[]>([])
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const load = () => supabase.from('profiles').select('*').neq('roles', '{}').order('created_at').then(({ data }) => setStaff((data as Profile[]) ?? []))
  useEffect(() => { load() }, [])
  const apply = async (mail: string, r: Role[]) => {
    setError(null); setMsg(null)
    const { error } = await supabase.rpc('set_user_roles', { p_email: mail, p_roles: r })
    if (error) { setError(errorText(error)); return false }
    load(); return true
  }
  const toggle = (r: Role) => setRoles(roles.includes(r) ? roles.filter((x) => x !== r) : [...roles, r])
  return (
    <div className="stack">
      <h1>الطاقم</h1>
      <div className="card">
        <h3>إضافة عضو أو تعديل صلاحياته</h3>
        <p className="muted">يُنشئ العضو حسابًا عاديًا من صفحة "حساب جديد"، ثم تمنحه هنا دوره ببريده.</p>
        <ErrorBox error={error} />
        {msg && <div className="alert ok">{msg}</div>}
        <div className="field" style={{ maxWidth: 380 }}><label>البريد الإلكتروني</label><input className="ltr" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div className="row" style={{ marginBottom: '1rem' }}>
          {staffRoles.map((r) => <label key={r} className="check"><input type="checkbox" checked={roles.includes(r)} onChange={() => toggle(r)} /> {roleLabel[r]}</label>)}
        </div>
        <button className="btn" disabled={!email.trim()} onClick={async () => { if (await apply(email, roles)) { setMsg('تم الحفظ.'); setEmail(''); setRoles([]) } }}>حفظ الصلاحيات</button>
      </div>
      {!staff ? <Spinner /> : (
        <div className="card table-wrap" style={{ padding: 0 }}>
          <table>
            <thead><tr><th>الاسم</th><th>البريد</th><th>الأدوار</th><th></th></tr></thead>
            <tbody>{staff.map((p) => (
              <tr key={p.id}>
                <td>{p.full_name}</td>
                <td className="ltr" style={{ textAlign: 'start' }}>{p.email}</td>
                <td>{p.roles.map((r) => <span key={r} className="badge" style={{ marginInlineEnd: 4 }}>{roleLabel[r]}</span>)}</td>
                <td className="row" style={{ justifyContent: 'flex-end' }}>
                  <button className="btn secondary sm" onClick={() => { setEmail(p.email); setRoles(p.roles); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>تعديل</button>
                  {!p.roles.includes('owner') && <button className="btn danger sm" onClick={() => window.confirm(`نزع كل صلاحيات ${p.full_name || p.email}؟`) && apply(p.email, [])}>إزالة</button>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  )
}
