import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined

export const configured = Boolean(url && key)

export const supabase = createClient(url || 'https://placeholder.supabase.co', key || 'placeholder', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

export function coverUrl(path: string | null | undefined): string | null {
  if (!path) return null
  return `${url}/storage/v1/object/public/covers/${path}`
}

// Turn database/function errors into Arabic messages people can act on.
export function errorText(e: unknown): string {
  const m = (e as { message?: string })?.message || String(e)
  const map: [RegExp, string][] = [
    [/provider is not enabled|Unsupported provider/i, 'الدخول بحساب Google غير مفعّل بعد.'],
    [/Invalid login credentials/i, 'البريد أو كلمة المرور غير صحيحة.'],
    [/Email not confirmed/i, 'لم يُؤكَّد البريد بعد. افتح الرسالة التي وصلتك.'],
    [/User already registered/i, 'هذا البريد مسجَّل من قبل. سجّل الدخول.'],
    [/Password should be/i, 'كلمة المرور قصيرة: 8 أحرف على الأقل.'],
    [/rate limit/i, 'محاولات كثيرة. انتظر قليلًا ثم أعد المحاولة.'],
    [/not allowed|permission denied|row-level security/i, 'لا تملك صلاحية هذا الإجراء.'],
    [/pages out of range/i, 'عدد الصفحات خارج الحدود المسموحة.'],
    [/copies out of range/i, 'عدد النسخ خارج الحدود المسموحة.'],
    [/no account with this email/i, 'لا يوجد حساب بهذا البريد. اطلب منه التسجيل أولًا.'],
    [/remove your own owner/i, 'لا يمكنك نزع صلاحية المدير عن نفسك.'],
    [/invalid transition/i, 'لا يمكن الانتقال إلى هذه الحالة من الحالة الحالية.'],
    [/duplicate key.*slug/i, 'هذا المعرّف (slug) مستعمل لكتاب آخر.'],
    [/Failed to fetch|NetworkError/i, 'تعذّر الاتصال. تحقّق من الإنترنت.'],
    [/schema cache|PGRST20[0-9]|relation .* does not exist/i, 'الموقع قيد الإعداد ولم تُجهَّز بياناته بعد.'],
  ]
  for (const [re, t] of map) if (re.test(m)) return t
  // Our own messages are Arabic; anything else is a technical message people can't act on.
  if (/[\u0600-\u06FF]/.test(m)) return m
  console.error(m)
  return 'حدث خطأ غير متوقع. أعد المحاولة بعد قليل، وإن تكرر فراسل الدار.'
}
