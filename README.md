# catrecap-whatsapp-parser

Turns the text of a WhatsApp chat export into plain data: who wrote what and when, who joined or left, and which messages had photos, videos or voice notes.

- Reads exports from **iPhone and Android**, for groups and one-to-one chats.
- Recognizes WhatsApp's own sentences in **56 languages** and works out which one the chat uses.
- Handles day-first and month-first dates, 12 and 24-hour clocks, and non-Latin digits.
- Tells system lines apart from messages that only look like them.
- Has no dependencies, makes no network requests, and runs in browsers, web workers and Node.

## Quick start

The package is plain JavaScript modules, with no build step. Import it from its folder:

```js
import { parse } from './catrecap-whatsapp-parser/index.js'

const chat = parse({
  text: `25/03/2025, 16:00 - Ari created group "Trip"
25/03/2025, 16:01 - Ari added Bo and Leo
25/03/2025, 16:02 - Ari: IMG-20250325-WA0001.jpg (file attached)
Look
25/03/2025, 16:03 - Bo: Nice <This message was edited>`,
})

chat.name // 'Trip'
chat.platform // 'android'
chat.messages[0].attachment // { type: 'photo', name: 'IMG-20250325-WA0001.jpg', caption: 'Look' }
chat.messages[1] // { at: 1742918580000, sequence: 4, by: 'Bo', text: 'Nice', media: false, edited: true }
chat.events[1].names.parts // [{ text: 'Bo' }, { text: 'Leo' }]
```

The parser takes text. If the export is a `.zip`, unzip it first and pass the contents of the `.txt` inside.

## API

### `parse({ text, fileName, order, groupName, now })`

Only `text` is required.

| Option | Meaning |
| --- | --- |
| `text` | The contents of the exported `.txt` file. |
| `fileName` | The export's file name. Used to name the chat when its text doesn't. |
| `order` | `'dmy'`, `'mdy'` or `'auto'` (the default). Used only when the dates themselves don't settle whether the day or the month comes first. |
| `groupName` | The chat's name, if you know it. It replaces the one found in the export. |
| `now` | When the chat was exported or first read, in milliseconds. Dates after it count as evidence of a wrong date order. Defaults to the current time. |

Returns a chat:

| Field | Meaning |
| --- | --- |
| `name` | The group's latest name, or the best guess. `'Group chat'` when there is nothing to go on. |
| `start`, `end` | Times of the first and last message or event. |
| `messages` | What people sent, oldest first. |
| `events` | Changes to the group, oldest first. |
| `other` | Remaining WhatsApp notices, such as pinned messages and the encryption notice. |
| `platform` | `'iphone'` or `'android'`. |
| `languages` | Codes of the languages recognized in the system lines, the main one first. Can be empty. |
| `order` | The date order used: `'dmy'`, `'mdy'` or `'ymd'`. |
| `ambiguous` | `true` when nothing in the export settles the date order. |
| `dates` | An example date to ask the user about: `{ text, dmy, mdy }`, with the day it stands for in each order. Missing when no date could be read both ways. |
| `skipped` | How many entries were left out because their date or time doesn't exist. |
| `self` | Words an export can use for its owner, such as `You`. |

Throws an error with `code: 'noEntries'` when the text holds no chat.

#### Messages

| Field | Meaning |
| --- | --- |
| `at` | When it was sent. See [Times](#times). |
| `sequence` | Its place in the export, counting from 1. Shared by messages and events, so it orders them within the same minute. |
| `by` | The sender, as written in the export. |
| `text` | The message, without WhatsApp's “edited” marker. |
| `media` | `true` for a file or the placeholder of one. |
| `attachment` | With `media`: `{ type, name, caption }`. `type` is `photo`, `video`, `audio`, `sticker`, `gif`, `document`, `contact`, or `media` when the export doesn't say. `name` is empty for a placeholder. |
| `slot` | For media without a file name: an id that tells it apart from others of its type sent at the same time. |
| `edited`, `deleted` | `true` when they apply, otherwise missing. |
| `ifLog` | The event this text would describe if WhatsApp had written it. Present only when there is one. Useful for letting people correct a misread line. |

#### Events

Every event has `at`, `sequence`, `text` (the original line), `actor` and `kind`:

| `kind` | What happened | Extra fields |
| --- | --- | --- |
| `create` | The group was created | `title`, which can be empty |
| `rename` | The group got a new name | `title`, `old` |
| `add`, `remove` | The actor added or removed people | `target`, `names`, `others` |
| `join`, `leave` | The actor joined or left | |
| `phone` | The actor changed phone number | |
| `role` | An admin role changed | |

- `target` is the people as written. `names` is `{ text, parts }`, where `parts` are the names it seems to split into. A part can have `parts` of its own. Both are given because “Sam and Pat” may be one contact's name.
- `others` is the number of people WhatsApp counted without naming, as in “and 3 others”.
- One line can become several events with the same `sequence`, when several people joined at once.

### `suggestName(fileName)`

The chat name a file name suggests, or `''`.

```js
suggestName('WhatsApp Chat with Pizza Club.zip') // 'Pizza Club'
suggestName('_chat.txt') // ''
```

### `eventsFrom(messages)`

For each `{ by, text }`, the event its text describes, or `undefined`. This is what `parse` puts in `ifLog`.

```js
eventsFrom([{ by: 'Club', text: 'Ari added Bo' }])
// [{ kind: 'add', actor: 'Ari', target: 'Bo', names: { text: 'Bo', parts: [{ text: 'Bo' }] }, others: undefined }]
```

## In a web worker

Long chats can block a page while they are read. `worker.js` runs the same functions as a module worker:

```js
const worker = new Worker(new URL('./catrecap-whatsapp-parser/worker.js', import.meta.url), { type: 'module' })

worker.onmessage = ({ data: { result, error } }) => {
  if (error) console.error(error.code, error.message)
  else console.log(result.messages.length)
}
worker.postMessage({ call: 'parse', input: { text } })
```

`call` is the function's name and `input` its argument. Answers carry no id, so wait for one before sending the next, or use one worker per call.

## Times

Exports don't say which time zone they were written in. Times are milliseconds since 1970 with the clock time stored **as if it were UTC**. Show them with UTC methods to get the time in the export:

```js
new Date(message.at).toLocaleString('en-GB', { timeZone: 'UTC' })
```

## Languages

Timestamps, senders and file names are read by their shape, in any language. System sentences need known wording:

- **English, Italian and Spanish** have hand-written patterns that are tried on every chat.
- **56 languages**, including those three, have a table of WhatsApp's sentences. The parser finds the chat's language from its system lines, then uses that table.

When a sentence isn't recognized, it can end up in `other` or be read as a message. WhatsApp changes its wording over time, so expect gaps, above all in languages without hand-written patterns.

To improve a language, edit `src/languages.js` (patterns) or `src/phrases.js` (sentences). Both explain their format at the top.

## How it works

| File | Job |
| --- | --- |
| `index.js` | The public functions |
| `worker.js` | The same functions, in a worker |
| `src/index.js` | Sorts entries into messages, events and notices |
| `src/lines.js` | Splits the text into entries |
| `src/dates.js` | Works out the date order and times |
| `src/clock.js` | Words around the time, such as “p. m.” |
| `src/languages.js` | Hand-written patterns |
| `src/rules.js` | Builds matchers from those patterns, and reads attachments |
| `src/phrases.js` | WhatsApp's sentences in 56 languages |
| `src/phrasebook.js` | Finds the chat's language and matches its sentences |

## Credits

- The sentences in `src/phrases.js` were collected from the phrase table of [WhatsR](https://github.com/gesiscss/WhatsR) (GPL-3) and rearranged in December 2026.
- Some English and Italian wording in `src/languages.js` came from [WhosApp](https://github.com/Bugged-Out-unisa/WhosApp) (GPL-3).

## License

Copyright (C) 2026 Nicolò Loddo

This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License, version 3, as published by the Free Software Foundation. It comes with no warranty. See [LICENSE](LICENSE).

This project is not affiliated with WhatsApp or Meta.
