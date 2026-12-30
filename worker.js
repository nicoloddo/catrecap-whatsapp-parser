import * as parser from './index.js'

// Runs the parser on its own. Send { call, input }, where call is one of the functions in
// index.js; it answers { result }, or { error: { message, code } }.
self.onmessage = ({ data: { call, input } }) => {
  try {
    self.postMessage({ result: parser[call](input) })
  } catch (e) {
    self.postMessage({ error: { message: e.message, code: e.code } })
  }
}
