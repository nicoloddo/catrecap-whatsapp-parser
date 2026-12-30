// UTC here is a wall-clock representation. An export contains no time zone.
const dayLength = 86400000

function fullYear(c) {
  const year = +c
  if (year < 100) return year + 2000
  // Thai exports can count years in the Buddhist calendar: 2567 is 2024.
  return year > 2400 && year < 2700 ? year - 543 : year
}

// The day a day/month date stands for in the given order, or NaN when there is no such day.
function dayIn(order, { a, b, c }) {
  const [day, month] = order === 'mdy' ? [+b, +a] : [+a, +b]
  const at = Date.UTC(fullYear(c), month - 1, day)
  return month >= 1 && month <= 12 && new Date(at).getUTCDate() === day ? at : NaN
}

// An export runs forward in time and ends before it was imported.
// Counts the dates that break this when read in the given order.
function misreads(records, order, now) {
  let wrong = 0,
    last = -Infinity
  for (const record of records) {
    if (record.iso) continue
    const at = dayIn(order, record)
    if (Number.isNaN(at)) continue
    if (at < last || at > now + dayLength) wrong++
    last = at
  }
  return wrong
}

// Whether the export writes the day or the month first.
export function dateOrder(records, preferred, now) {
  let inferred, example
  for (const record of records) {
    if (record.iso) continue
    const a = +record.a,
      b = +record.b
    inferred ??= a > 12 ? 'dmy' : b > 12 ? 'mdy' : undefined
    // The latest date that reads as a different day in each order.
    if (a && b && a <= 12 && b <= 12 && a !== b) example = record
  }
  let guess = records[0]?.period ? 'mdy' : 'dmy'
  if (!inferred && example) {
    const dmy = misreads(records, 'dmy', now),
      mdy = misreads(records, 'mdy', now)
    if (dmy !== mdy) {
      guess = dmy < mdy ? 'dmy' : 'mdy'
      if (!Math.min(dmy, mdy)) inferred = guess
    }
  }
  const iso = !!records[0]?.iso
  const order = inferred || (preferred === 'auto' ? guess : preferred)
  return {
    order,
    shown: iso ? 'ymd' : order,
    // Nothing in the export settles the order.
    // dates: one of its dates, with the day it is in each order, to ask about.
    ambiguous: !!example && !iso && !inferred,
    dates: example && { text: example.date, dmy: dayIn('dmy', example), mdy: dayIn('mdy', example) },
  }
}

// When an entry was sent, or NaN when its date or time doesn't exist.
export function timeOf({ a, b, c, hour, min, sec, period, iso }, order) {
  const [day, month, y] = iso ? [+c, +b, a] : order === 'mdy' ? [+b, +a, c] : [+a, +b, c]
  const year = fullYear(y)
  const h = period ? (hour % 12) + (period === 'p' ? 12 : 0) : hour
  const at = Date.UTC(year, month - 1, day, h, min, sec)
  const real =
    year >= 1990 &&
    year <= 2100 &&
    month >= 1 &&
    month <= 12 &&
    h <= 23 &&
    min <= 59 &&
    sec <= 59 &&
    new Date(at).getUTCDate() === day
  return real ? at : NaN
}
