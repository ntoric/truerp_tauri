export interface AdvanceRequest {
  id: string
  amount: number
  reason: string
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn'
  created_at: string
  approved_amount: number
  review_note: string
  reviewed_by: string
  reviewed_at: string | null
  /** Missing when not approved, or when the advance was deleted since. */
  advance?: { advance_number: string; advance_date: string; status: string; pending_amount: number }
}

/** The server refuses longer reasons and notes. */
export const ADVANCE_TEXT_MAX = 500

/** What became of an approved request's payout, for people to read. */
export function advancePayoutText(r: AdvanceRequest): string {
  if (r.status !== 'approved') return ''
  if (!r.advance) return 'Advance deleted'
  const state: Record<string, string> = { pending: 'paid', partial: 'partly recovered', recovered: 'recovered', cancelled: 'cancelled' }
  return `${r.advance.advance_number} ${state[r.advance.status] ?? r.advance.status}`
}
