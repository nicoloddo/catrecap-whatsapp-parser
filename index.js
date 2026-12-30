import { fileTitle, groupEvent, parseChat } from './src/index.js'
import languages from './src/languages.js'
import { headcount } from './src/phrasebook.js'
import { attachment, nameList, others } from './src/rules.js'

// What the parser offers: plain data in, plain data out. See README.md.

// The words an export uses for its owner, e.g. “You”.
const self = Object.values(languages).flatMap((l) => l.self)

// and: the joining words of the chat's language, when it isn't one of languages.js.
function split(text, and) {
  for (const [i, word] of and.entries()) {
    // Without a space or comma around it the word may be part of a name.
    if (!/^\s.*\s$|、/.test(word)) continue
    const parts = text.split(word)
    if (parts.length > 1) return { text, parts: parts.flatMap((part) => split(part, and.slice(i + 1))) }
  }
  return and.length && headcount.test(text.trim().replace(/^~\s*/, '')) ? [] : { text }
}

function withNames(event) {
  if (!event?.target) return event
  // Remove WhatsApp's anonymous headcount before splitting the names.
  // Keep the wording for the event.
  const suffix = event.kind === 'add' && event.target.match(others)
  const text = suffix ? event.target.slice(0, suffix.index) : event.target
  const parts = text.split(nameList).flatMap((name) => split(name, event.and ?? []))
  return { ...event, names: text ? { text, parts } : undefined, others: suffix?.[1] }
}

// The sentence can be the text alone, or start in what was read as the sender.
const eventFrom = ({ by, text }) =>
  withNames(groupEvent(text.replace(/^~\s*/, '')) ?? groupEvent(by + ': ' + text))

export function parse({ text, fileName, order, groupName, now }) {
  const chat = parseChat(text, fileName, order, groupName, now)
  for (const m of chat.messages) {
    if (m.media) m.attachment = attachment(m.text)
    const event = eventFrom(m)
    if (event) m.ifLog = event
  }
  return { ...chat, self, events: chat.events.map(withNames) }
}
export const suggestName = fileTitle
export const eventsFrom = (messages) => messages.map(eventFrom)
