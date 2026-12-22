import { DAY, HOUR, MINUTE } from '@/constants'

const YEAR = 365 * DAY

const UNITS = [
  ['year', YEAR],
  ['month', YEAR / 12],
  ['day', DAY],
  ['hour', HOUR],
  ['minute', MINUTE],
] as const

export function relativeAge(date: string, now = Date.now()): string {
  const elapsed = now - Date.parse(date)
  for (const [unit, size] of UNITS) {
    const count = Math.floor(elapsed / size)
    if (count >= 1) return `${count} ${unit}${count === 1 ? '' : 's'} ago`
  }
  return 'just now'
}

export const isOld = (date: string, now = Date.now()) => now - Date.parse(date) > YEAR
