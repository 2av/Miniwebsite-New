const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Page dates: 14 Dec 2026. Matches the API DisplayDate format. */
export function formatDisplayDate(value?: string | number | Date | null, empty = '-'): string {
  if (value == null || value === '') return empty
  const d = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(d.getTime())) return empty
  const dd = String(d.getDate()).padStart(2, '0')
  return `${dd} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}
