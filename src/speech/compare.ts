// Compare what the recognizer heard with the target sentence, word by word.

export function words(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9' ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

export type WordMark = { word: string; ok: boolean }

// Longest common subsequence over words: target words not matched are marked as missed.
export function compareWords(target: string, heard: string): { marks: WordMark[]; score: number } {
  const t = words(target)
  const h = words(heard)
  const dp: number[][] = Array.from({ length: t.length + 1 }, () => new Array<number>(h.length + 1).fill(0))
  for (let i = t.length - 1; i >= 0; i--) {
    for (let j = h.length - 1; j >= 0; j--) {
      dp[i][j] = t[i] === h[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }
  const ok = new Array<boolean>(t.length).fill(false)
  let i = 0
  let j = 0
  while (i < t.length && j < h.length) {
    if (t[i] === h[j]) {
      ok[i] = true
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++
    } else {
      j++
    }
  }
  // Show the target's original spelling (with capitals and punctuation) in the marks.
  const display = target.split(/\s+/).filter(Boolean)
  const marks = display.map((w, k) => ({ word: w, ok: ok[k] ?? false }))
  const score = t.length === 0 ? 0 : Math.round((ok.filter(Boolean).length / t.length) * 100)
  return { marks, score }
}
