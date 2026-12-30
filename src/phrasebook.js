import phrases from './phrases.js'
import languages from './languages.js'

// Turns the sentences in phrases.js into matchers and works out which language a chat's
// system lines are in. languages.js still applies to every chat; this adds to it.

const quotes = '["“”„«»\'‘’「」]'
const slot = /\{(\w+)\}/
const fold = (text) => text.toLowerCase()
const literal = (text) =>
  text
    .replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
    // A period just inside the closing quote belongs to the sentence: “Title.”
    .replace(/\\\.(?=["”»])/g, '\\.?')
    .replace(/["“”„«»'‘’「」]/g, quotes)
    .replace(/\s+/g, '\\s+')

// "{actor} added {target}" -> { test(text) -> { actor, target } }
function template(source, kind) {
  const parts = source.split(slot)
  const names = parts.filter((_, i) => i % 2)
  const words = parts.filter((_, i) => i % 2 === 0)
  // The longest run of fixed words rules out nearly every line without running the pattern.
  const hint = fold(
    words
      .flatMap((w) => w.split(/["“”„«»'‘’「」\s.]+/))
      .reduce((a, b) => (b.length > a.length ? b : a), ''),
  )
  let pattern
  return {
    source,
    kind,
    names,
    size: words.join('').length,
    test(text, lower = fold(text)) {
      if (!lower.includes(hint)) return
      pattern ??= new RegExp(
        '^' + parts.map((part, i) => (i % 2 ? '(.+?)' : literal(part))).join('') + '[.。।۔]?$',
        'iu',
      )
      return pattern.exec(text)?.slice(1)
    },
  }
}

// "3 others", "3人": a count at the end of a list, not a name.
export const headcount = /^\p{Nd}{1,4}\s?\p{L}/u
// "2 min", "1 min • 2 joined"
const length = '\\p{Nd}+\\s*[^\\s\\p{Nd}]{1,12}(?:\\s\\p{Nd}+\\s*[^\\s\\p{Nd}]{1,12})?(?:\\s*•.*)?'

const eventKinds = ['add', 'remove', 'join', 'leave', 'create', 'rename', 'role']
const compiled = new Map()
function compile(code) {
  if (compiled.has(code)) return compiled.get(code)
  const from = phrases[code]
  const all = (key) => (from[key] ?? []).map((source) => template(source, key))
  const book = {
    // More fixed words first: "{actor} added you" before "{actor} added {target}".
    // Notices are in the same list: "You added an option to the poll" isn't a person added.
    lines: [...eventKinds, 'notices'].flatMap(all).sort((a, b) => b.size - a.size),
    deleted: all('deleted'),
    // The notice alone or with the sentences after it, not someone quoting it.
    encryption: (from.encryption ?? []).map(
      (text) => new RegExp('^' + literal(text) + '(?:\\s*[.。।۔*][\\s\\S]*)?$', 'iu'),
    ),
    edited: (from.edited ?? []).map(
      (text) => new RegExp('\\s*<' + literal(text) + '[.。]?>\\s*$', 'iu'),
    ),
    calls: (from.calls ?? []).map(
      (text) =>
        new RegExp(
          '^' +
            literal(text) +
            '[,،、.。।۔]\\s*(?:' +
            length +
            '|(?:' +
            from.callEnds.map(literal).join('|') +
            ')\\.?)$',
          'iu',
        ),
    ),
    // The word between the last two names of a list: "{actor} and {also} were added".
    and: (from.join ?? []).map((source) => /\{actor\}(.+?)\{also\}/.exec(source)?.[1]).filter(Boolean),
  }
  compiled.set(code, book)
  return book
}

// "file attached" in every language: Android's "Plan.pdf (file attached)".
export const attachedWords = [...new Set(Object.values(phrases).flatMap((l) => l.attached ?? []))].map(
  literal,
)

// Placeholders for files left out of the export. The same in every chat, so a message can be
// drawn without knowing its chat's language. Android writes them in <>, iPhone doesn't.
const omitted = new Map()
for (const { omitted: types = {} } of Object.values(phrases))
  for (const [type, texts] of Object.entries(types))
    for (const text of texts) if (!omitted.has(fold(text))) omitted.set(fold(text), type)
// Ordinary words too ("without audio"), so only believed when they are the whole message.
const wholeOnly = new Set(['fără audio', 'ei kuvaa'])
const endings = new Map()
for (const text of omitted.keys())
  if (text[0] !== '<' && !wholeOnly.has(text))
    endings.set(text.at(-1), [...(endings.get(text.at(-1)) ?? []), text])
for (const list of endings.values()) list.sort((a, b) => b.length - a.length)

const bare = (text) => fold(text.trim()).replace(/\.(?=>?$)/, '')
// The kind of file a whole placeholder stands for, or undefined.
export const omittedType = (text) => (text.length > 120 ? undefined : omitted.get(bare(text)))
// "Look at this image omitted" -> ["Look at this", "image omitted"]
export function omittedEnd(line) {
  const text = line.trimEnd().replace(/\.$/, '')
  const lower = fold(text)
  if (lower.length !== text.length) return
  const end = endings
    .get(lower.at(-1))
    ?.find((e) => lower.endsWith(e) && /\s/.test(lower.at(-e.length - 1) ?? ''))
  if (end) return [text.slice(0, -end.length).trim(), text.slice(-end.length)]
}

// Whole lines that only one or a few languages write.
let fixed
function fixedLines() {
  if (fixed) return fixed
  fixed = new Map()
  const put = (text, code) => fixed.set(fold(text), (fixed.get(fold(text)) ?? new Set()).add(code))
  for (const [code, from] of Object.entries(phrases)) {
    for (const text of Object.values(from.omitted ?? {}).flat()) put(text, code)
    for (const text of from.deleted ?? []) if (!slot.test(text)) put(text, code)
  }
  return fixed
}

// Evenly spread, so that a switch late in a long chat is seen too.
const sample = (list, most) =>
  list.length <= most
    ? list
    : Array.from({ length: most }, (_, i) => list[Math.floor((i * list.length) / most)])

// The languages whose wording the chat uses, the main one first: normally one, several when the
// phone's language changed along the way or the lines seen are written the same in each, none
// when nothing is recognized. English is always read, so it is only listed when it is the main
// language or has its own opening notice.
export function detectLanguages(entries) {
  const codes = Object.keys(phrases)
  const logs = new Set(),
    placeholders = new Set()
  const first = entries[0]?.label
  for (const { label, text } of entries) {
    if (text.length < 120 && fixedLines().has(bare(text))) placeholders.add(bare(text))
    // Log lines have no sender, or carry the group's name or the name of who acted.
    if (text.length < 600 && (!label || label === first || text.includes(label))) logs.add(text)
  }
  // The sentence of a language that a log line is written with.
  const sentence = (code, text, lower) => compile(code).lines.find((t) => t.test(text, lower))?.source
  // code -> the different sentences of that language among these lines
  const evidence = (texts, fixed) => {
    const seen = new Map()
    const hit = (code, what) => seen.set(code, (seen.get(code) ?? new Set()).add(what))
    for (const text of fixed) for (const code of fixedLines().get(text)) hit(code, text)
    for (const text of texts) {
      const lower = fold(text)
      for (const code of codes) {
        const source = sentence(code, text, lower)
        if (source) hit(code, source)
      }
    }
    return seen
  }
  const top = (seen, pool) => {
    const count = (code) => seen.get(code)?.size ?? 0
    const best = Math.max(0, ...pool.map(count))
    return pool.filter((code) => count(code) === best)
  }

  const lines = [...logs]
  const seen = evidence(sample(lines, 400), placeholders)
  // An opening notice settles it. WhatsApp leaves newer lines in English in some languages, so
  // counting alone could take an Urdu chat for an English one.
  const opened = new Set()
  for (const text of lines) {
    const pool = codes.filter((code) => compile(code).encryption.some((pattern) => pattern.test(text)))
    if (pool.length) for (const code of top(seen, pool)) opened.add(code)
  }
  const found = opened.size
    ? [...opened].sort((x, y) => (seen.get(y)?.size ?? 0) - (seen.get(x)?.size ?? 0))
    : top(seen, [...seen.keys()])
  if (!found.length) return found

  // Another language counts when it explains lines the ones found so far can't. Languages share
  // sentences (Czech and Slovak), so one line alone proves nothing. Two lines do, even with the
  // same sentence: "Ana left", "Bo left".
  const read = new Set([...found, 'en'])
  const unread = (text) => {
    const lower = fold(text)
    return ![...read].some((code) => sentence(code, text, lower))
  }
  let left = lines.filter(unread)
  for (;;) {
    const more = evidence(
      sample(left, 400),
      [...placeholders].filter((text) => ![...fixedLines().get(text)].some((code) => read.has(code))),
    )
    const [next] = top(more, [...more.keys()])
    if (!next) return found
    const proof = left.filter((text) => sentence(next, text, fold(text))).length
    if (proof < 2 && more.get(next).size < 2) return found
    found.push(next)
    read.add(next)
    left = left.filter(unread)
  }
}

// The matchers of the given languages together.
export function phrasebook(codes) {
  // English too: WhatsApp falls back to it for lines it hasn't translated.
  const books = [...new Set([...codes, 'en'])].map(compile)
  const every = (key) => books.flatMap((b) => b[key])
  const lines = every('lines').sort((a, b) => b.size - a.size)
  const [deleted, encryption, edited, calls, and] = [
    'deleted',
    'encryption',
    'edited',
    'calls',
    'and',
  ].map(every)
  // One name for you per chat, the one languages.js uses, so that you stay one member.
  const you = codes.map((code) => languages[code]?.self?.[0]).find(Boolean) ?? 'You'
  const name = (value) => value?.trim().replace(/^~\s*/, '')
  return {
    // A log line: { event } for a change to the group, { names } for any other notice.
    // inBody: only the few sentences with a colon of their own, which look like a sender:
    // "Dodano: Ana i Bo".
    read(text, inBody = false) {
      if (/[?？]\s*$/.test(text)) return
      const lower = fold(text)
      for (const t of lines) {
        if (inBody && !t.source.includes(':')) continue
        const found = t.test(text, lower)
        if (!found) continue
        if (t.kind === 'notices') return { names: found.map(name) }
        const get = (key) => name(found[t.names.indexOf(key)])
        const actor = get('actor') ?? you
        const event = { kind: t.kind, actor }
        if (t.kind === 'add' || t.kind === 'remove') event.target = get('target') ?? you
        if (t.kind === 'create' || t.kind === 'rename') event.title = get('title') ?? ''
        if (t.kind === 'rename') event.old = get('old') ?? ''
        if (t.names.includes('also')) {
          // "Ana, Bo and Cleo were added"
          const [one, ...more] = actor.split(/[,،、]\s*/)
          event.actor = one
          event.also = [...more, get('also')].filter((n) => !headcount.test(n))
        }
        if (event.target && and.length) event.and = and
        return { event }
      }
    },
    call: (text) => calls.some((pattern) => pattern.test(text)),
    deleted: (text) => deleted.some((t) => t.test(text)),
    encryption: (text) => encryption.some((pattern) => pattern.test(text)),
    unedited(text) {
      const mark = text.includes('<') && edited.find((pattern) => pattern.test(text))
      return mark ? text.replace(mark, '') : undefined
    },
  }
}
