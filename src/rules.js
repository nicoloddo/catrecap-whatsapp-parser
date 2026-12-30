import languages from './languages.js'
import { attachedWords, omittedEnd, omittedType } from './phrasebook.js'

// Builds the parser's patterns from the wording in languages.js.
const all = Object.values(languages)
const list = (get) => [...new Set(all.flatMap((l) => get(l) || []))]
const anyAttached = '(?:' + [...list((l) => l.media?.attached), ...attachedWords].join('|') + ')'
const any = (get) => '(?:' + list(get).join('|') + ')'
const re = (source, flags = 'i') => new RegExp(source, flags)

const shapes = {
  // "<actor> <phrase>" and nothing else
  created: (p) => '^(.+?) ' + p + '\\.?$',
  // "<actor> <phrase>": the phrase covers the rest of the line
  free: (p) => '^(.+?) ' + p + '\\.?$',
  // "<actor> <phrase> <value>"
  value: (p) => '^(.+?) ' + p + ' (.+)$',
}
// Order matters: earlier kinds win.
const order = [
  ['created', 'create', 'created'],
  ['phone', 'phone', 'free'],
  ['role', 'role', 'free'],
  ['named', 'create', 'value'],
  ['rename', 'rename', 'value'],
  ['add', 'add', 'value'],
  ['remove', 'remove', 'value'],
  ['join', 'join', 'free'],
  ['leave', 'leave', 'free'],
]
export const eventPatterns = order
  .filter(([key]) => list((l) => l.events?.[key]).length)
  .map(([key, kind, shape]) => [kind, re(shapes[shape](any((l) => l.events?.[key])))])

export const selfStarts = list((l) => l.selfStarts).map(([start, actor]) => [
  re('^' + start + '(?=\\s|$)'),
  actor,
])
const rewrites = list((l) => l.rewrites).map(([from, to]) => [re('^' + from + '$'), to])
// Rewords a system line so the actor comes first, as the patterns expect.
export function reword(text) {
  for (const [start, actor] of selfStarts) text = text.replace(start, actor)
  for (const [from, to] of rewrites) text = text.replace(from, to)
  return text
}
const selfWords = list((l) => l.self)
const self = re('^' + any((l) => l.self) + '$')
export const isSelf = (id) => self.test(id)
// Text after a sender label that starts with the exporter's own wording.
export const selfPrefix = new RegExp(
  '^(?:' +
    [...selfWords, ...list((l) => l.selfStarts).map(([start]) => start.split(' ')[0])]
      .map((w) => w + ' ')
      .concat('~ ')
      .join('|') +
    ')',
)
export function selfName(name, known) {
  if (!isSelf(name)) return
  return [...known].find((id) => id.toLowerCase() === name.toLowerCase()) ?? name
}

export const renameFrom = re('^' + any((l) => [...(l.from || []), ...(l.to || [])]) + '\\s+')
export const renameTo = re('(?<=[”"\'»’])\\s+' + any((l) => l.to) + '\\s+(?=[“"\'«‘„])')
export const nameList = re(',\\s+(?:' + any((l) => l.and) + '\\s+)?|\\s+' + any((l) => l.and) + '\\s+')
export const others = re('(?:,?\\s+|^)(' + any((l) => l.others) + ')\\.?$')

export const encryption = re('^' + any((l) => l.encryption) + '(?:\\.(?:\\s.*)?)?$')
export const pinned = re('^(.+?) (' + any((l) => l.pinned) + '\\.?)$')
export const updated = re('^(.+?) (' + any((l) => l.updated) + ')$')
export const otherNotice = re('^' + any((l) => l.notices) + '\\.?$')
export const systemSender = re(any((l) => l.systemSender) + '\\b')
export const fileName = re('^' + any((l) => l.fileName))

// A whole placeholder line: "<Media omitted>", "<attached: x.jpg>", "image omitted",
// "Notes.pdf • 2 pages document omitted", "IMG-1.jpg (file attached)".
const mediaPattern = re(
  '^(?:<' +
    any((l) => l.media?.whole) +
    '[^<>]*>|' +
    any((l) => l.media?.whole) +
    '|(?:.*\\s)?' +
    any((l) => l.media?.kinds) +
    ' ' +
    any((l) => l.media?.omitted) +
    '|.*?\\(' +
    anyAttached +
    '\\))\\.?$',
)

// "Hello <This message was edited>": the marker WhatsApp appends to edited text.
export const editedMark = re('\\s*<' + any((l) => l.edited) + '>\\s*$')
// "This message was deleted": still a message from that person, but no words of theirs.
export const deletedText = re('^' + any((l) => l.deleted) + '\\.?$')

// File names follow the same shapes in every language: IMG-20250101-WA0001.jpg
// on Android, 00000012-PHOTO-2025-01-01-10-00-00.jpg on iPhone.
const fileTypes = [
  ['sticker', /(?:^|[-_])(?:STK|STICKER)[-_]/i],
  ['photo', /(?:^|[-_])(?:IMG|PHOTO)[-_]|\.(?:jpe?g|png|heic|webp)$/i],
  ['video', /(?:^|[-_])(?:VID|VIDEO)[-_]|\.(?:mp4|mov|3gp|mkv)$/i],
  ['audio', /(?:^|[-_])(?:PTT|AUD|AUDIO)[-_]|\.(?:opus|m4a|mp3|aac|ogg|wav)$/i],
  ['gif', /(?:^|[-_])GIF[-_]|\.gif$/i],
  ['contact', /\.vcf$/i],
]
const types = ['photo', 'video', 'audio', 'sticker', 'gif', 'document', 'contact']
const typeWords = types
  .map((type) => [type, list((l) => l.media?.types?.[type])])
  .filter(([, words]) => words.length)
  .map(([type, words]) => [type, re('(?:^|[\\s<])(?:' + words.join('|') + ')(?=\\s|>|$)')])
const attachedName = re('^(.+?)\\s*\\(' + anyAttached + '\\)')
const omittedName = re(
  '^(.+?\\.[a-z0-9]{2,5})\\s+' + any((l) => l.media?.kinds) + ' ' + any((l) => l.media?.omitted) + '$',
)

const omittedWords = re(
  '^(.*?\\S)\\s+(' + any((l) => l.media?.kinds) + ' ' + any((l) => l.media?.omitted) + ')$',
)
// A file name or page count before the placeholder: "Plan.pdf • 2 pages document omitted".
const fileBefore = /\.[a-z0-9]{2,5}$|\s•\s/i

// Attached files look alike in every language: "<word: 00000012-PHOTO-….jpg>" on iPhone,
// "IMG-20250101-WA0001.jpg (words)" on Android.
const attachedShape =
  /^(?:<[^<>:]{1,40}:\s*\d{6,}-[^<>]+>|[A-Z]{3}-\d{8}-WA\d+\.[a-z0-9]{2,5} \([^()]+\))$/i
const isMedia = (text) =>
  mediaPattern.test(text) ||
  attachedShape.test(text) ||
  !!omittedType(text) ||
  fileBefore.test(omittedEnd(text)?.[0] ?? '')

// A media placeholder and the caption sent with it. Android puts the caption on the
// lines after the placeholder; iPhone puts it before, on the placeholder's line:
// "Look at this ‎image omitted", "Beach! <attached: 00000012-PHOTO-….jpg>".
export function attachment(text) {
  const lines = text.split('\n')
  const before = lines.slice(0, -1)
  const last = lines.at(-1)
  let m = last.match(/^(.*?\S)\s*(<[^<>]+>)$/)
  if (m && isMedia(m[2])) return describe(m[2], [...before, m[1]])
  m = last.match(omittedWords)
  if (m && !fileBefore.test(m[1])) return describe(m[2], [...before, m[1]])
  const end = omittedEnd(last)
  if (end && !fileBefore.test(end[0])) return describe(end[1], [...before, end[0]])
  m = lines[0].match(/^(<[^<>]+>)\s+(\S.*)$/)
  if (m && isMedia(m[1])) return describe(m[1], [m[2], ...lines.slice(1)])
  if (isMedia(lines[0])) return describe(lines[0], lines.slice(1))
  return null
}

function describe(first, caption) {
  const [fileLabel, placeholder] = omittedEnd(first) ?? ['', first]
  const name = (
    first.match(/^<[^:>]+:\s*([^>]+)>$/)?.[1] ??
    first.match(attachedName)?.[1] ??
    (attachedShape.test(first) ? first.match(/^(.+?) \(/)?.[1] : undefined) ??
    first.match(/^(.+?)\s+•\s/)?.[1] ??
    first.match(omittedName)?.[1] ??
    (/\.[a-z0-9]{2,5}$/i.test(fileLabel) ? fileLabel : undefined) ??
    ''
  ).trim()
  const type =
    (name && fileTypes.find(([, pattern]) => pattern.test(name))?.[0]) ||
    omittedType(placeholder) ||
    typeWords.find(([, pattern]) => pattern.test(first))?.[0] ||
    (name ? 'document' : 'media')
  return { type, name, caption: caption.join('\n').trim() }
}
