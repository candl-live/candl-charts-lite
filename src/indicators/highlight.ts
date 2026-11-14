/**
 * Syntax colours for the script editor, in the spirit of VS Code's default
 * themes. The editor lays this HTML under its textarea, whose own text is
 * transparent, so the output must reproduce the source character for
 * character; only the colours come from here (the `--code-*` tokens in
 * style.css).
 */

const CONTROL = new Set([
  'if', 'else', 'for', 'while', 'do', 'return', 'break', 'continue', 'switch', 'case', 'default',
  'try', 'catch', 'finally', 'throw', 'await', 'yield', 'import', 'export', 'from',
])
const KEYWORD = new Set([
  'const', 'let', 'var', 'function', 'class', 'extends', 'new', 'typeof', 'instanceof', 'in', 'of',
  'delete', 'void', 'this', 'super', 'async',
])
const CONSTANT = new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity'])
/** The script API's namespaces (and JavaScript's own), coloured when used as `ns.member`. */
const NAMESPACE = new Set(['ta', 'input', 'math', 'Math', 'color', 'str', 'array', 'Array', 'Number', 'Object', 'JSON'])

// One alternative per token kind; anything between matches is operators,
// punctuation and whitespace, left in the default colour.
const TOKEN = new RegExp([
  /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))/.source,
  /("(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|`(?:[^`\\]|\\[\s\S])*`?)/.source,
  /(\b(?:0[xX][\da-fA-F_]+|\d[\d_]*(?:\.[\d_]*)?(?:[eE][+-]?\d+)?)|\.\d[\d_]*(?:[eE][+-]?\d+)?)/.source,
  /([A-Za-z_$][\w$]*)/.source,
].join('|'), 'g')

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function span(kind: string, text: string): string {
  return `<span class="code-${kind}">${escapeHtml(text)}</span>`
}

function identifierKind(word: string, source: string, end: number): string {
  if (CONTROL.has(word)) return 'control'
  if (KEYWORD.has(word)) return 'keyword'
  if (CONSTANT.has(word)) return 'constant'
  const rest = source.slice(end, end + 40)
  if (/^\s*\(/.test(rest)) return 'function'
  if (NAMESPACE.has(word) && rest.startsWith('.')) return 'namespace'
  return 'variable'
}

/** `source` as HTML with a span per token. A trailing newline gets a line
 *  of its own, as it does in the textarea. */
export function highlightScript(source: string): string {
  let html = ''
  let last = 0
  for (const match of source.matchAll(TOKEN)) {
    const [text, comment, string, number, word] = match
    const start = match.index
    html += escapeHtml(source.slice(last, start))
    if (comment !== undefined) html += span('comment', comment)
    else if (string !== undefined) html += span('string', string)
    else if (number !== undefined) html += span('number', number)
    else if (word !== undefined) html += span(identifierKind(word, source, start + text.length), word)
    last = start + text.length
  }
  html += escapeHtml(source.slice(last))
  return source.endsWith('\n') ? `${html} ` : html
}
