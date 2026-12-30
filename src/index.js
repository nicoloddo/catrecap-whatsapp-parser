import * as rules from './rules.js'
import { readLines } from './lines.js'
import { dateOrder, timeOf } from './dates.js'
import { detectLanguages, phrasebook } from './phrasebook.js'

// Reads a WhatsApp export. lines.js splits it into entries and dates.js works out when they were
// sent, in any language. variants.js holds hand-checked wording, which rules.js turns into
// patterns tried on every chat. phrasebook.js then adds WhatsApp's sentences in the language it
// finds the chat to be in; when it finds none, only the first set applies.
const senderLine = /^([^\n]{1,180}?):(?: |$)([\s\S]*)$/

// WhatsApp writes the sentence period outside the quoted title. Keep
// punctuation inside it, and don't strip a lone apostrophe from a name.
function cleanTitle(value) {
  return value
    .trim()
    .replace(/^['‘](.*)['’]\s*\.?$/, '$1')
    .replace(/^[“"«„]|[”"»]\s*\.?$/g, '')
    .trim()
}
const withoutTilde = (text) => text.replace(/^~\s*/, '')
// Whether the text has the name as a whole word: "Al" is not in "Also".
function mentions(text, name) {
  const letter = /[\p{L}\p{N}]/u
  for (let i = text.indexOf(name); i >= 0; i = text.indexOf(name, i + 1))
    if (!letter.test(text[i - 1] ?? '') && !letter.test(text[i + name.length] ?? '')) return true
  return false
}
// text: a line as rules.reword leaves it.
function groupEvent(text) {
  for (const [kind, re] of rules.eventPatterns) {
    const match = text.match(re)
    if (!match) continue
    const actor = withoutTilde(match[1])
    const value = match[2] || ''
    // WhatsApp quotes titles: "changed the subject to “B”". Unquoted, it's someone talking.
    if ((kind === 'rename' || kind === 'create') && value && !/[”"»’']\s*\.?$/.test(value)) continue
    // Log lines are statements; "Hai aggiunto lo zucchero?" is a question.
    if (/\?\s*$/.test(text)) return
    if (kind === 'rename') {
      const parts = value.replace(rules.renameFrom, '').split(rules.renameTo)
      return {
        kind,
        actor,
        old: parts.length > 1 ? cleanTitle(parts[0]) : '',
        title: cleanTitle(parts.at(-1)),
      }
    }
    if (kind === 'create') return { kind, actor, title: cleanTitle(value) }
    return { kind, actor, target: withoutTilde(value) }
  }
}

// The name an export file suggests, e.g. "WhatsApp Chat with Pizza Club.zip" -> "Pizza Club".
export function fileTitle(fileName = '') {
  const fallback = fileName.replace(/\.(txt|zip)$/i, '').replace(rules.fileName, '')
  return fallback !== '_chat' ? cleanTitle(fallback) : ''
}

// Reads lines with the wording in variants.js, each only once: the steps below ask about the same
// line several times. Make one per chat, so that it is forgotten with it.
export function lineReader() {
  const lines = new Map()
  const line = (text) => {
    let known = lines.get(text)
    if (!known) lines.set(text, (known = { reworded: rules.reword(text) }))
    return known
  }
  return {
    reword: (text) => line(text).reworded,
    // The change to the group a line describes, or undefined.
    event(text) {
      const known = line(text)
      if (!('event' in known)) known.event = groupEvent(known.reworded)
      return known.event && { ...known.event }
    },
    isNotice: (text) => (line(text).notice ??= rules.otherNotice.test(text)),
  }
}

// Labels that also send ordinary messages are people. Their "Hai lasciato…"
// or "You added…" is something they typed, not a log line about the exporter.
function findTalkers(entries, { read, isEncryption }) {
  const talkers = new Set()
  for (const { sender } of entries) {
    if (!sender) continue
    const text = withoutTilde(sender[2])
    if (!text || rules.selfPrefix.test(sender[2]) || isEncryption(text)) continue
    if (read.isNotice(text) || rules.pinned.test(read.reword(text)) || read.event(text)) continue
    talkers.add(cleanTitle(withoutTilde(sender[1])))
  }
  return talkers
}

// What WhatsApp logged with a line: { event } for a change to the group, { logged } for any other
// notice or call. Neither when somebody typed it.
// by: the sender, if the line has one. unsent: what the phrasebook read in a line whose colon
// isn't a sender's. prefixed: the line starts with the exporter's own wording.
function readLog({ body, by, text, unsent, groupLabel, prefixed }, { read, book, platform }) {
  const sent = by !== undefined
  const systemHeader = sent && rules.systemSender.test(by)
  // "Missed video call. 31 min • 3 joined": nobody joined the group.
  const call = sent && platform === 'iphone' && book.call(text)
  const logText = sent && !systemHeader ? text : body
  let event = read.event(logText)
  if (
    sent &&
    event &&
    !systemHeader &&
    !prefixed &&
    !groupLabel &&
    event.actor !== by &&
    !['rename', 'create'].includes(event.kind)
  )
    event = null
  // The chat's own language. Somebody's line only counts when it names them as who acted;
  // otherwise it is something they typed.
  // iPhone also labels lines about you, which name nobody.
  const { event: found, names } = unsent || book.read(sent ? text : body) || {}
  const spoken = sent && !groupLabel
  const noticed = names && (!spoken || names.includes(by) || (platform === 'iphone' && !names.length))
  if (noticed || call) event = null
  else if (found && (!event || found.also || found.kind === 'create') && (!spoken || found.actor === by))
    event = found
  return { event, logText, noticed, logged: noticed || call }
}

// A sentence we don't know, marked by the iPhone and naming its own sender, is WhatsApp
// logging what they did. The mark alone proves nothing, and polls have it on several lines.
const isUnknownLog = ({ marked, by, text }, isDeleted) =>
  marked &&
  by &&
  !text.includes('\n') &&
  !isDeleted(text) &&
  !rules.attachment(text) &&
  mentions(text, by)

function readMessage({ at, sequence, by, text }, { book, isDeleted }) {
  // WhatsApp appends a marker to edited text; keep it as a flag instead.
  const unedited = rules.editedMark.test(text) ? text.replace(rules.editedMark, '') : book.unedited(text)
  const content = unedited ?? text
  const deleted = isDeleted(content)
  return {
    at,
    sequence,
    by,
    text: content,
    media: !deleted && !!rules.attachment(content),
    ...(unedited !== undefined && { edited: true }),
    ...(deleted && { deleted: true }),
  }
}

// Sorts the entries into messages, events and other notices, in file order.
function sortEntries(entries, context) {
  const { read, book, platform, order, groupName, fileLabel, isEncryption, isDeleted } = context
  const talkers = findTalkers(entries, context)
  const messages = [],
    events = [],
    other = []
  let groupPrefix = '',
    name = '',
    skipped = 0,
    sequence = 0
  // The label and line of each message, kept until the group's final name is known.
  const sources = new Map()
  // Every title the group has had, and the labels seen on lines WhatsApp itself wrote.
  const titles = new Set()
  const systemLabels = new Set()
  for (const { record, body, sender: labelled } of entries) {
    sequence++
    const at = timeOf(record, order)
    if (Number.isNaN(at)) {
      skipped++
      continue
    }
    // "Dodano: Ana i Bo" has a colon but no sender.
    const unsent = platform === 'android' && book.read(body, true)
    const sender = unsent ? null : labelled
    const by = sender ? withoutTilde(sender[1]) : undefined
    const text = sender?.[2] || ''
    const label = by && cleanTitle(by)
    // iOS labels the opening encryption notice with the current group name.
    // Later system lines may use this label instead of the member who acted.
    if (isEncryption(sender ? text : body)) {
      if (label && !groupPrefix) groupPrefix = label
      if (label) systemLabels.add(label)
      other.push({ at, text: body, kind: 'notice' })
      continue
    }
    const groupLabel =
      label && (label === groupPrefix || label === name || label === groupName || label === fileLabel)
    // An update can mention a title missing from the export. It does not
    // establish a rename. Require group context so normal chat survives.
    const noticeText = read.reword(withoutTilde(sender ? text : body))
    const notice = noticeText.match(rules.pinned) || (groupLabel && noticeText.match(rules.updated))
    if (notice) {
      const actor = by?.toLowerCase() === notice[1].toLowerCase() ? by : notice[1]
      other.push({ at, text: body, kind: 'notice', actor, action: notice[2], targets: [] })
      continue
    }
    // Once the opening notice names the group, only that label logs the exporter's actions.
    const prefixed =
      sender && !talkers.has(label) && (!groupPrefix || groupLabel) && rules.selfPrefix.test(text)
    const line = { body, by, text, unsent, groupLabel, prefixed }
    const { event, logText, noticed, logged } = readLog(line, context)
    if (groupLabel && (noticed || (event && event.actor !== by))) systemLabels.add(label)
    if (event) {
      for (const title of [event.title, event.old]) if (title) titles.add(title)
      // "Ana and Bo were added" is one line but two people joining.
      const { also = [], ...change } = event
      for (const actor of [event.actor, ...also])
        events.push({ ...change, actor, at, sequence, text: logText })
      if (event.title && (event.kind === 'rename' || !groupPrefix)) name = event.title
    } else if (
      sender &&
      !logged &&
      !isUnknownLog({ marked: record.marked, by, text }, isDeleted) &&
      !read.isNotice(text)
    ) {
      const message = readMessage({ at, sequence, by, text }, context)
      messages.push(message)
      sources.set(message, { label, body })
    } else {
      other.push({ at, text: body, kind: 'notice' })
    }
  }
  return { messages, events, other, skipped, name, groupPrefix, sources, titles, systemLabels }
}

// A sender named exactly like the group's latest name, per its own timeline,
// is WhatsApp logging something it has no pattern for, not a member talking.
// Later lines may keep an older name, which counts only if WhatsApp logged under it:
// a member can be called what the group once was.
function moveGroupLines({ messages, events, other, name, groupPrefix, sources, titles, systemLabels }) {
  // Without group events the opening label may be a contact in a one-to-one chat.
  const latest = events.length ? name || groupPrefix : ''
  if (!latest) return { messages, other }
  const groupNames = new Set([latest])
  for (const label of systemLabels) if (label === groupPrefix || titles.has(label)) groupNames.add(label)
  const isGroup = (message) => groupNames.has(sources.get(message).label)
  const moved = messages.filter(isGroup)
  if (!moved.length) return { messages, other }
  const notices = moved.map((m) => ({ at: m.at, text: sources.get(m).body, kind: 'notice' }))
  return {
    messages: messages.filter((m) => !isGroup(m)),
    other: [...other, ...notices].sort((a, b) => a.at - b.at),
  }
}

function timeSpan(entries) {
  let start = Infinity,
    end = -Infinity
  for (const { at } of entries) {
    start = Math.min(start, at)
    end = Math.max(end, at)
  }
  return { start, end }
}

// Media without a file name ("image omitted") is told apart by time and place within that second.
function numberSlots(messages) {
  const seen = new Map()
  for (const m of messages) {
    if (!m.media) continue
    const file = rules.attachment(m.text)
    if (file.name) continue
    const key = file.type + m.at
    const k = seen.get(key) ?? 0
    seen.set(key, k + 1)
    m.slot = m.at + '#' + k
  }
}

// now: when the chat was imported, so that reopening it later reads its dates the same way.
export function parseChat(
  input,
  fileName = '',
  preferred = 'auto',
  groupName = '',
  now = Date.now(),
  read = lineReader(),
) {
  const fileLabel = fileTitle(fileName)
  const { records, platform } = readLines(input)
  const { order, shown, ambiguous, dates } = dateOrder(records, preferred, now)
  const entries = records.map((record) => {
    const body = record.body.trimEnd()
    return { record, body, sender: senderLine.exec(body) }
  })
  const languages = detectLanguages(
    entries.map(({ body, sender }) => ({
      label: sender && cleanTitle(withoutTilde(sender[1])),
      text: sender ? sender[2] : body,
    })),
  )
  const book = phrasebook(languages)
  const isEncryption = (text) => rules.encryption.test(text) || book.encryption(text)
  const isDeleted = (text) => rules.deletedText.test(text.trim()) || book.deleted(text.trim())
  const context = { read, book, platform, order, groupName, fileLabel, isEncryption, isDeleted }
  const sorted = sortEntries(entries, context)
  const { events, skipped, name, groupPrefix } = sorted
  const { messages, other } = moveGroupLines(sorted)
  if (!messages.length && !events.length)
    throw Object.assign(Error('No entries found'), { code: 'noEntries' })
  const { start, end } = timeSpan([...messages, ...events])
  messages.sort((a, b) => a.at - b.at)
  events.sort((a, b) => a.at - b.at)
  numberSlots(messages)
  return {
    name: groupName || name || groupPrefix || fileLabel || 'Group chat',
    start,
    end,
    messages,
    events,
    skipped,
    other,
    order: shown,
    platform,
    languages,
    ambiguous,
    dates,
  }
}
