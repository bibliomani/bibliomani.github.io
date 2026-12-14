import { stageStatusLabel, submissionStatusLabel } from '../lib/labels'
import type { StageStatus, SubmissionStatus } from '../lib/types'

export function SubmissionBadge({ status }: { status: SubmissionStatus }) {
  return <span className={`badge ${status}`}>{submissionStatusLabel[status]}</span>
}
export function StageBadge({ status }: { status: StageStatus }) {
  return <span className={`badge ${status}`}>{stageStatusLabel[status]}</span>
}
