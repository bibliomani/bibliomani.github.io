import type { Role, StageRole, StageStatus, SubmissionStatus } from './types'

export const roleLabel: Record<StageRole, string> = {
  owner: 'المدير',
  reviewer: 'لجنة القراءة',
  proofreader: 'المدقق اللغوي',
  formatter: 'المنسق (الإخراج)',
  designer: 'المصمم',
  author: 'الكاتب',
}

export const staffRoles: Role[] = ['owner', 'reviewer', 'proofreader', 'formatter', 'designer']

export const submissionStatusLabel: Record<SubmissionStatus, string> = {
  submitted: 'مُستلَم',
  under_review: 'قيد الدراسة',
  accepted: 'مقبول، بانتظار المواصفات',
  rejected: 'مرفوض',
  in_production: 'قيد الإنجاز',
  completed: 'مكتمل',
  cancelled: 'ملغى',
}

export const stageStatusLabel: Record<StageStatus, string> = {
  pending: 'لم تبدأ',
  in_progress: 'جارية',
  changes_requested: 'تعديلات مطلوبة',
  done: 'مكتملة',
}

export function money(n: number | null | undefined, currency = 'دج'): string {
  if (n == null || Number.isNaN(Number(n))) return '—'
  // Grouped with spaces (118 353): a dot reads as a decimal point in Algeria.
  return `${Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 2 }).replace(/\u202f|\u00a0/g, ' ')} ${currency}`
}

export function dateTime(s: string | null | undefined): string {
  if (!s) return ''
  return new Date(s).toLocaleString('ar-DZ', { dateStyle: 'medium', timeStyle: 'short' })
}

export function dateOnly(s: string | null | undefined): string {
  if (!s) return ''
  return new Date(s).toLocaleDateString('ar-DZ', { dateStyle: 'medium' })
}

export function fileSize(b: number): string {
  if (b < 1024) return `${b} بايت`
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} ك.ب`
  return `${(b / 1024 / 1024).toFixed(1)} م.ب`
}
