// Words around the time in an export's timestamps, in any language.
// Compared in lower case without dots or spaces: "p. m." is "pm".
// Day periods follow Unicode's locale data, not WhatsApp's own wording.
const am =
  'am a fm ap de dop дп πμ öö ص قظ sa pg 午前 오전 上午 凌晨 早上 vm pd priekšp priešpiet претпл पूर्वाह्न'
const pm =
  'pm p em ip du odp pop пп μμ ös م بظ ch ptg 午後 오후 下午 中午 晚上 nm md pēcp popiet попл अपराह्न'
// "12/03/24 at 14:05", "5.3.2024 klo 14.05"
const joining = 'at um klo kl à às alle ore alas в о la om'

const plain = (word) => word.toLowerCase().replace(/[.\s]/g, '')
const periods = new Map([
  ...am.split(' ').map((word) => [plain(word), 'a']),
  ...pm.split(' ').map((word) => [plain(word), 'p']),
])
const joiners = new Set(joining.split(' '))

// 'a' or 'p', or undefined for any other word.
export const dayPeriod = (word) => periods.get(plain(word))
export const isJoiner = (word) => joiners.has(plain(word))

// The zero of each digit script WhatsApp may write dates in: Arabic, Persian, Devanagari,
// Bengali, Gurmukhi, Gujarati, Tamil, Telugu, Kannada, Malayalam, Thai, Lao, Burmese, Khmer.
const zeros = [
  0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xbe6, 0xc66, 0xce6, 0xd66, 0xe50, 0xed0, 0x1040, 0x17e0,
]
export const digit =
  '[\\d' + zeros.map((z) => String.fromCharCode(z) + '-' + String.fromCharCode(z + 9)).join('') + ']'
const foreign = new RegExp(digit, 'g')
export const toDigits = (text) =>
  text.replace(foreign, (d) => {
    const code = d.charCodeAt(0)
    const zero = zeros.find((z) => code >= z && code <= z + 9)
    return zero ? String(code - zero) : d
  })
