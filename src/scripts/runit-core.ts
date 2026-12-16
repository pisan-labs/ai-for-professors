// "Run it here": the rules for the in-page Claude runs (src/components/RunIt.astro),
// kept apart from the page so they can be tested without a browser or a network.

export const RUNIT_MODEL = 'claude-haiku-5-5'; // the cheapest model that does the job (the owner, question 24)
export const RUNIT_MAX_TOKENS = 1024;
// The gateway's caps per person for this course (platform.llm_apps, set by PManager on 16 December 2026).
// Shown on the page; the gateway enforces them. Change both together.
export const RUNIT_CALLS_PER_DAY = 20;
export const RUNIT_CALLS_PER_WEEK = 60;
/** claude-haiku-5-5 would otherwise think first, and thinking counts toward RUNIT_MAX_TOKENS. */
export const RUNIT_THINKING = { type: 'disabled' } as const;
export const TOPIC_MAX = 100;
export const RUNIT_SYSTEM =
  'You are Claude, talking with a college or university teacher who is trying a prompt from a course on AI in teaching. Answer the prompt directly and briefly.';

/** The prompt with the learner's topic in place of {topic}; the topic is trimmed and capped. */
export function fillPrompt(template: string, topic: string): string {
  const t = topic.replace(/\s+/g, ' ').trim().slice(0, TOPIC_MAX);
  return template.replaceAll('{topic}', () => t); // a function, so "$&" in a topic stays literal
}

export function topicProblem(topic: string): string | null {
  const t = topic.trim();
  if (!t) return 'Type a topic you teach first.';
  if (t.length > TOPIC_MAX) return `Keep the topic to ${TOPIC_MAX} characters.`;
  return null;
}

/** A gateway cap in plain words, with the reset time in the reader's own time zone. */
export function capMessage(scope: string, resetsAt: string, locale?: string, timeZone?: string): string {
  const when = Number.isNaN(Date.parse(resetsAt))
    ? 'later'
    : new Date(resetsAt).toLocaleString(locale, { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone });
  const whose =
    scope === 'user-day'
      ? 'Your daily HintWise allowance is used up'
      : scope.startsWith('app-user-week')
        ? 'Your weekly allowance in this course is used up'
        : scope.startsWith('app-user')
          ? 'Your daily allowance in this course is used up'
          : "The course's shared allowance is used up";
  return `${whose}. It resets ${when}. You can use your own Anthropic key meanwhile, or copy the prompt into Claude.`;
}

/** Any other failure, in plain words. `name` is the error class name from the platform module or the SDK. */
export function runError(err: unknown): string {
  const e = err as { name?: string; message?: string; status?: number };
  if (e?.name === 'LlmUnavailable') return e.message ?? 'Choose a key first.';
  if (e?.status === 401 || /invalid x-api-key|authentication/i.test(e?.message ?? '')) return 'Anthropic did not accept that key. Check it, or use the HintWise key.';
  if (e?.status === 429) return 'Too many requests just now. Wait a minute and try again.';
  if (/fetch|network/i.test(e?.message ?? '')) return 'Claude could not be reached. Check your connection and try again.';
  return 'The run failed. Try again in a minute, or copy the prompt into Claude.';
}

/** Has the text the reader typed as a key the shape of an Anthropic API key? */
export function looksLikeKey(k: string): boolean {
  return /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(k.trim());
}
