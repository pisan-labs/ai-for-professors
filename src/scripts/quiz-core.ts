// Pure quiz logic: drawing questions from a pool, shuffling options, grading.
// No DOM here, so it can be unit-tested with node --test.

export interface PoolQuestion {
  id: string;
  type: 'single' | 'multiple';
  prompt: string;
  options: string[];
  answer: number[]; // indices into options
  explanation: string;
  section?: string;
}

export interface DrawnQuestion {
  id: string;
  type: 'single' | 'multiple';
  prompt: string;
  options: string[]; // shuffled
  answer: number[]; // indices into the shuffled options, sorted
  explanation: string;
  section?: string;
}

export type Rng = () => number;

export function shuffle<T>(items: T[], rng: Rng = Math.random): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Draw `count` questions from the pool and shuffle each question's options. */
export function draw(pool: PoolQuestion[], count: number, rng: Rng = Math.random): DrawnQuestion[] {
  const picked = shuffle(pool, rng).slice(0, Math.min(count, pool.length));
  return picked.map((q) => {
    const order = shuffle(
      q.options.map((_, i) => i),
      rng,
    );
    return {
      id: q.id,
      type: q.type,
      prompt: q.prompt,
      options: order.map((i) => q.options[i]),
      answer: q.answer.map((orig) => order.indexOf(orig)).sort((x, y) => x - y),
      explanation: q.explanation,
      section: q.section,
    };
  });
}

/** Right only if the selection is exactly the set of correct options. */
export function isCorrect(q: DrawnQuestion, selected: number[]): boolean {
  const s = [...new Set(selected)].sort((x, y) => x - y);
  return s.length === q.answer.length && s.every((v, i) => v === q.answer[i]);
}

/** Problems with a pool, as plain messages; an empty list means it is usable. */
export function validatePool(pool: PoolQuestion[], drawCount: number, passMark: number): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  if (pool.length < drawCount) problems.push(`pool has ${pool.length} questions, fewer than the ${drawCount} drawn`);
  if (passMark > drawCount) problems.push(`pass mark ${passMark} is above the ${drawCount} questions drawn`);
  for (const q of pool) {
    if (ids.has(q.id)) problems.push(`duplicate id ${q.id}`);
    ids.add(q.id);
    if (q.answer.some((a) => a < 0 || a >= q.options.length)) problems.push(`${q.id}: answer index out of range`);
    if (new Set(q.answer).size !== q.answer.length) problems.push(`${q.id}: repeated answer index`);
    if (q.type === 'single' && q.answer.length !== 1) problems.push(`${q.id}: single-choice question with ${q.answer.length} answers`);
    if (q.type === 'multiple' && q.answer.length < 1) problems.push(`${q.id}: multiple-choice question with no answer`);
    if (new Set(q.options).size !== q.options.length) problems.push(`${q.id}: repeated option text`);
    if (!q.explanation.trim()) problems.push(`${q.id}: no explanation`);
  }
  return problems;
}
