export interface DiffLine {
  kind: 'same' | 'add' | 'del'
  text: string
}

/**
 * Line diff (longest common subsequence) from `before` to `after`. Scripts are
 * capped at 40 KB, so the O(n·m) table stays small; past `maxCells` it falls
 * back to "everything removed, everything added" rather than freezing the UI.
 */
export function lineDiff(before: string, after: string, maxCells = 4_000_000): DiffLine[] {
  const a = before.split('\n')
  const b = after.split('\n')
  // Trim the common head and tail first; edits are usually local.
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head++
  let tail = 0
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++
  const midA = a.slice(head, a.length - tail)
  const midB = b.slice(head, b.length - tail)
  const out: DiffLine[] = a.slice(0, head).map((text) => ({ kind: 'same', text }))
  if ((midA.length + 1) * (midB.length + 1) > maxCells) {
    out.push(...midA.map((text): DiffLine => ({ kind: 'del', text })), ...midB.map((text): DiffLine => ({ kind: 'add', text })))
  } else {
    const n = midA.length
    const m = midB.length
    const width = m + 1
    const lcs = new Uint32Array((n + 1) * width)
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        lcs[i * width + j] = midA[i] === midB[j] ? lcs[(i + 1) * width + j + 1] + 1 : Math.max(lcs[(i + 1) * width + j], lcs[i * width + j + 1])
      }
    }
    let i = 0
    let j = 0
    while (i < n && j < m) {
      if (midA[i] === midB[j]) {
        out.push({ kind: 'same', text: midA[i] })
        i++
        j++
      } else if (lcs[(i + 1) * width + j] >= lcs[i * width + j + 1]) out.push({ kind: 'del', text: midA[i++] })
      else out.push({ kind: 'add', text: midB[j++] })
    }
    while (i < n) out.push({ kind: 'del', text: midA[i++] })
    while (j < m) out.push({ kind: 'add', text: midB[j++] })
  }
  out.push(...a.slice(a.length - tail).map((text): DiffLine => ({ kind: 'same', text })))
  return out
}
