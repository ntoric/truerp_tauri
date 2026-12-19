// Indian states and union territories with GST state codes
// Keep in sync with backend/utils/gst_utils.go StateCodes
export interface IndianState {
  code: string
  name: string
}

export const INDIAN_STATES: IndianState[] = [
  { code: '01', name: 'Jammu and Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '25', name: 'Daman and Diu' },
  { code: '26', name: 'Dadra and Nagar Haveli' },
  { code: '27', name: 'Maharashtra' },
  { code: '28', name: 'Andhra Pradesh' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman and Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh (New)' },
  { code: '38', name: 'Ladakh' },
]

export const STATE_CODE_BY_NAME: Record<string, string> = Object.fromEntries(
  INDIAN_STATES.map((s) => [s.name, s.code])
)

const STATE_NAME_BY_CODE: Record<string, string> = Object.fromEntries(
  INDIAN_STATES.map((s) => [s.code, s.name])
)

/**
 * Formats a store's state of supply as "Tamil Nadu (Code: 33)", deriving the
 * missing name or code. Returns '' when neither is set.
 */
export function formatSupplyState(name?: string | null, code?: string | null): string {
  let n = String(name || '').trim()
  let c = String(code || '').trim()
  if (!c && n) c = STATE_CODE_BY_NAME[n] || ''
  if (!n && c) n = STATE_NAME_BY_CODE[c] || ''
  if (n && c) return `${n} (Code: ${c})`
  if (c) return `Code: ${c}`
  return n
}
