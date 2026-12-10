// Extra example sentences per word, for listening practice. Files in src/sentences map
// word id -> [{en, th}]; any file added there is picked up automatically.
export type Sentence = { en: string; th: string }

const files = import.meta.glob<Record<string, Sentence[]>>('../sentences/*.json', { eager: true, import: 'default' })

export const EXTRA_SENTENCES = new Map<string, Sentence[]>()
for (const f of Object.values(files)) {
  for (const [id, list] of Object.entries(f)) EXTRA_SENTENCES.set(id, [...(EXTRA_SENTENCES.get(id) ?? []), ...list])
}

// A word's built-in examples followed by its extra sentences, each with a stable id.
export function sentencesOf(w: { id: string; ex: Sentence[] }): { id: string; en: string; th: string }[] {
  const base = w.ex.map((e, k) => ({ id: `${w.id}#${k}`, en: e.en, th: e.th }))
  const extra = (EXTRA_SENTENCES.get(w.id) ?? []).map((e, k) => ({ id: `${w.id}#x${k}`, en: e.en, th: e.th }))
  return [...base, ...extra]
}
