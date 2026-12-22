import { DAY, HOUR, MINUTE } from '@/constants'

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * DAY],
  ['month', 30 * DAY],
  ['day', DAY],
  ['hour', HOUR],
  ['minute', MINUTE],
]
const format = new Intl.RelativeTimeFormat('en', { style: 'narrow' })

export function age(date: string, now = Date.now()): string {
  const elapsed = now - Date.parse(date)
  const [unit, size] = UNITS.find(([, size]) => elapsed >= size) ?? []
  return unit ? format.format(-Math.floor(elapsed / size!), unit) : 'just now'
}
