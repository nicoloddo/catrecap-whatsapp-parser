import { dayPeriod, digit, isJoiner, toDigits } from './clock.js'

// Splits an export into its entries by structure alone, whatever its language:
//   iPhone   [21/03/25, 16:00:12] Ana: hello
//   Android  21/03/25, 16:00 - Ana: hello
const d = digit
const word = `[^\\d\\s\\[\\]:,–-]`
const header = new RegExp(
  `^\\[?(${d}{1,4})(\\s?[./-]\\s?)(${d}{1,2})(\\s?[./-]\\s?)(${d}{1,4})\\.?(?:\\s?г\\.)?[,،]?\\s+` +
    // A joining word ("at") and a day period may both come before the time.
    `((?:${word}+\\s+){0,2}?${word}*?)\\s*` +
    `(${d}{1,2})[:.](${d}{2})(?:[:.](${d}{2}))?` +
    `(?:\\s*(${word}{1,12}(?:\\s${word}{1,4})?))?` +
    `(?:\\]:?\\s*|\\s+[-–]\\s+)(.*)$`,
)
const marks = '\\u200e\\u200f\\u202a-\\u202e\\u2066-\\u2069\\ufeff'
const allMarks = new RegExp(`[${marks}]`, 'g')
// An invisible mark right after the sender: iPhones start the lines WhatsApp writes with one,
// but some ordinary messages have it too.
const markedText = new RegExp(`^[^\\]]*\\](?:(?!: ).)+: [${marks}]`)
const starts = new RegExp(`^\\[?${d}`)

function readHeader(line) {
  if (!starts.test(line)) return
  const h = header.exec(line)
  if (!h) return
  let period
  if (h[10] && !(period = dayPeriod(h[10]))) return
  // "a las" joins as a whole; otherwise take the words one by one.
  if (h[6] && !isJoiner(h[6]))
    for (const part of h[6].split(/\s+/)) {
      if (isJoiner(part)) continue
      if (period || !(period = dayPeriod(part))) return
    }
  const [a, b, c, hour, min, sec] = [h[1], h[3], h[5], h[7], h[8], h[9] || '0'].map(toDigits)
  return {
    a,
    b,
    c,
    hour: +hour,
    min: +min,
    sec: +sec,
    period,
    iso: a.length === 4,
    date: h[1] + h[2] + h[3] + h[4] + h[5],
    bracket: line[0] === '[',
    body: h[11],
  }
}

// The entries in file order, each with its whole text, and the phone that wrote them.
export function readLines(input) {
  const raw = input.split(/\r\n?|\n/)
  const lines = input
    .replace(allMarks, '')
    .replace(/[\u202f\u00a0]/g, ' ')
    .split(/\r\n?|\n/)
  const records = []
  let last
  for (const [i, line] of lines.entries()) {
    const record = readHeader(line)
    if (record) {
      record.marked = record.bracket && markedText.test(raw[i])
      records.push((last = record))
    } else if (last) last.body += '\n' + line
  }
  return { records, platform: records[0]?.bracket ? 'iphone' : 'android' }
}
