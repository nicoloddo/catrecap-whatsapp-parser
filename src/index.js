import * as rules from './rules.js'
import { readLines } from './lines.js'
import { dateOrder, timeOf } from './dates.js'
import { detectLanguages, phrasebook } from './phrasebook.js'

// Reads a WhatsApp export. lines.js splits it into entries and dates.js works out when they were
// sent, in any language. languages.js holds hand-checked wording, which rules.js turns into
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
// Whether the text has the name as a whole word: "Al" is not in "Also".
function mentions(text, name) {
  const letter = /[\p{L}\p{N}]/u
  for (let i = text.indexOf(name); i >= 0; i = text.indexOf(name, i + 1))
    if (!letter.test(text[i - 1] ?? '') && !letter.test(text[i + name.length] ?? '')) return true
  return false
}
export function groupEvent(body) {
  const text = rules.reword(body)
  for (const [kind, re] of rules.eventPatterns) {
    const match = text.match(re)
    if (!match) continue
    const actor = match[1].replace(/^~\s*/, '')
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
    return { kind, actor, target: value.replace(/^~\s*/, '') }
  }
}

// The name an export file suggests, e.g. "WhatsApp Chat with Pizza Club.zip" -> "Pizza Club".
export function fileTitle(fileName = '') {
  const fallback = fileName.replace(/\.(txt|zip)$/i, '').replace(rules.fileName, '')
  return fallback !== '_chat' ? cleanTitle(fallback) : ''
}

// now: when the chat was imported, so that reopening it later reads its dates the same way.
export function parseChat(input, fileName = '', preferred = 'auto', groupName = '', now = Date.now()) {
  const fileLabel = fileTitle(fileName)
  const { records, platform } = readLines(input)
  const { order, shown, ambiguous, dates } = dateOrder(records, preferred, now)
  const languages = detectLanguages(
    records.map((record) => {
      const body = record.body.trimEnd()
      const [, by, text] = senderLine.exec(body) ?? []
      return { label: by && cleanTitle(by.replace(/^~\s*/, '')), text: text ?? body }
    }),
  )
  const book = phrasebook(languages)
  const isEncryption = (text) => rules.encryption.test(text) || book.encryption(text)
  const isDeleted = (text) => rules.deletedText.test(text.trim()) || book.deleted(text.trim())
  const messages = [],
    events = [],
    other = []
  let groupPrefix = ''
  let name = '',
    skipped = 0
  let sequence = 0
  // Lines sent "by" a group name, kept aside until the final name is known.
  const fromName = new Map()
  // Every title the group has had, and the labels seen on lines WhatsApp itself wrote.
  const titles = new Set()
  const systemLabels = new Set()
  // Labels that also send ordinary messages are people. Their "Hai lasciato…"
  // or "You added…" is something they typed, not a log line about the exporter.
  const talkers = new Set()
  for (const record of records) {
    const sender = senderLine.exec(record.body.trimEnd())
    if (!sender) continue
    const text = sender[2].replace(/^~\s*/, '')
    if (!text || rules.selfPrefix.test(sender[2]) || isEncryption(text)) continue
    if (rules.otherNotice.test(text) || rules.pinned.test(rules.reword(text)) || groupEvent(text))
      continue
    talkers.add(cleanTitle(sender[1].replace(/^~\s*/, '')))
  }
  for (const record of records) {
    sequence++
    const at = timeOf(record, order)
    if (Number.isNaN(at)) {
      skipped++
      continue
    }
    const body = record.body.trimEnd()
    // "Dodano: Ana i Bo" has a colon but no sender.
    const unsent = platform === 'android' && book.read(body, true)
    const sender = unsent ? null : senderLine.exec(body)
    const by = sender?.[1].replace(/^~\s*/, '')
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
    const noticeText = rules.reword((sender ? text : body).replace(/^~\s*/, ''))
    const notice = noticeText.match(rules.pinned) || (groupLabel && noticeText.match(rules.updated))
    if (notice) {
      const actor = by?.toLowerCase() === notice[1].toLowerCase() ? by : notice[1]
      other.push({ at, text: body, kind: 'notice', actor, action: notice[2], targets: [] })
      continue
    }
    // Once the opening notice names the group, only that label logs the exporter's actions.
    const prefixed =
      sender && !talkers.has(label) && (!groupPrefix || groupLabel) && rules.selfPrefix.test(text)
    const systemHeader = sender && rules.systemSender.test(by)
    // "Missed video call. 31 min • 3 joined": nobody joined the group.
    const call = sender && platform === 'iphone' && book.call(text)
    let event = sender && !systemHeader ? groupEvent(text) : groupEvent(body)
    if (
      sender &&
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
    const { event: found, names } = unsent || book.read(sender ? text : body) || {}
    const spoken = sender && !groupLabel
    const noticed = names && (!spoken || names.includes(by) || (platform === 'iphone' && !names.length))
    if (noticed || call) event = null
    else if (
      found &&
      (!event || found.also || found.kind === 'create') &&
      (!spoken || found.actor === by)
    )
      event = found
    // A sentence we don't know, marked by the iPhone and naming its own sender, is WhatsApp
    // logging what they did. The mark alone proves nothing, and polls have it on several lines.
    const unknown =
      record.marked &&
      by &&
      !text.includes('\n') &&
      !isDeleted(text) &&
      !rules.attachment(text) &&
      mentions(text, by)
    const logged = noticed || call || unknown || rules.otherNotice.test(text)
    if (groupLabel && (noticed || (event && event.actor !== by))) systemLabels.add(label)
    if (event) {
      for (const title of [event.title, event.old]) if (title) titles.add(title)
      // "Ana and Bo were added" is one line but two people joining.
      const { also = [], ...change } = event
      const logText = sender && !systemHeader ? text : body
      for (const actor of [event.actor, ...also])
        events.push({ ...change, actor, at, sequence, text: logText })
      if (event.title && (event.kind === 'rename' || !groupPrefix)) name = event.title
    } else if (sender && !logged) {
      // WhatsApp appends a marker to edited text; keep it as a flag instead.
      const unedited = rules.editedMark.test(text)
        ? text.replace(rules.editedMark, '')
        : book.unedited(text)
      const edited = unedited !== undefined
      const content = unedited ?? text
      const deleted = isDeleted(content)
      const message = {
        at,
        sequence,
        by,
        text: content,
        media: !deleted && !!rules.attachment(content),
        ...(edited && { edited: true }),
        ...(deleted && { deleted: true }),
      }
      messages.push(message)
      fromName.set(message, { label, body })
    } else {
      other.push({ at, text: body, kind: 'notice' })
    }
  }
  // A sender named exactly like the group's latest name, per its own timeline,
  // is WhatsApp logging something it has no pattern for, not a member talking.
  // Later lines may keep an older name, which counts only if WhatsApp logged under it:
  // a member can be called what the group once was.
  // Without group events the opening label may be a contact in a one-to-one chat.
  const latest = events.length ? name || groupPrefix : ''
  if (latest) {
    const groupNames = new Set([latest])
    for (const label of systemLabels)
      if (label === groupPrefix || titles.has(label)) groupNames.add(label)
    let moved = false
    for (const [message, { label, body }] of fromName) {
      if (!groupNames.has(label)) continue
      messages.splice(messages.indexOf(message), 1)
      other.push({ at: message.at, text: body, kind: 'notice' })
      moved = true
    }
    if (moved) other.sort((a, b) => a.at - b.at)
  }
  let start = Infinity,
    end = -Infinity
  for (const { at } of [...messages, ...events]) {
    start = Math.min(start, at)
    end = Math.max(end, at)
  }
  if (!messages.length && !events.length) throw Object.assign(Error('No entries found'), { code: 'noEntries' })
  messages.sort((a, b) => a.at - b.at)
  // Media without a file name ("image omitted") is told apart by time and place within that second.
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
  events.sort((a, b) => a.at - b.at)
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
