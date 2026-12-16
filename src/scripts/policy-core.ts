// Builds the text of a course AI policy from the builder's choices.
// Pure and synchronous: nothing is stored or sent anywhere.

export type Stance = 'none' | 'permission' | 'disclose' | 'expected';
export type Level = 'none' | 'planning' | 'assisted' | 'full';
export type Citation = 'apa' | 'mla' | 'course' | 'off';

export interface PolicyChoices {
  course: string;
  institution: string;
  stance: Stance;
  assignments: { name: string; level: Level }[];
  statement: boolean;
  keepChats: boolean;
  cite: Citation;
  privacy: boolean;
  access: boolean;
  why: string;
}

export const STANCES: Record<Stance, string> = {
  none: 'No AI unless an assignment says so',
  permission: 'AI only where an assignment allows it',
  disclose: 'AI allowed, with disclosure',
  expected: 'AI expected, and taught',
};

export const LEVELS: Record<Level, string> = {
  none: 'No AI',
  planning: 'AI for planning',
  assisted: 'AI-assisted',
  full: 'AI throughout',
};

const LEVEL_TEXT: Record<Level, string> = {
  none: 'Do this work without generative AI tools.',
  planning:
    'You may use AI to brainstorm, find a direction or plan an outline. What you submit must be written by you.',
  assisted:
    'You may use AI to help you draft and revise, as long as you check everything, keep your own voice, and can explain every part of what you submit.',
  full: 'Use AI as you see fit. You are responsible for everything you submit.',
};

const CITE_TEXT: Record<Exclude<Citation, 'off'>, string> = {
  apa: "following APA Style's guidance on generative AI",
  mla: "following MLA's guidance on generative AI",
  course: 'in the citation style we use in this course',
};

export const DEFAULT_CHOICES: PolicyChoices = {
  course: '',
  institution: '',
  stance: 'permission',
  assignments: [],
  statement: true,
  keepChats: true,
  cite: 'apa',
  privacy: true,
  access: true,
  why: '',
};

function stanceText(stance: Stance, course: string): string {
  switch (stance) {
    case 'none':
      return `In ${course}, don't use generative AI tools (such as ChatGPT, Claude, Gemini or Copilot) for graded work, unless an assignment below says otherwise.`;
    case 'permission':
      return `In ${course}, you may use generative AI tools (such as ChatGPT, Claude, Gemini or Copilot) only where an assignment says so. If an assignment has no label, assume AI is not allowed.`;
    case 'disclose':
      return `In ${course}, you may use generative AI tools (such as ChatGPT, Claude, Gemini or Copilot) for your work, as long as you tell me how you used them. Some assignments below set tighter limits.`;
    case 'expected':
      return `In ${course}, I expect you to use generative AI tools (such as ChatGPT, Claude, Gemini or Copilot), and part of what you'll learn is how to use them well. The labels below say how for each assignment.`;
  }
}

export function buildPolicy(c: PolicyChoices): string {
  const course = c.course.trim() || 'this course';
  const institution = c.institution.trim();
  const out: string[] = [];

  out.push('AI policy');
  out.push(stanceText(c.stance, course));

  const why = c.why.trim();
  out.push(
    why
      ? `Why: ${why}`
      : 'Why: [one or two sentences, in your own words, about what students should learn to do themselves in this course, and why.]',
  );

  const rows = c.assignments.filter((a) => a.name.trim() !== '');
  if (rows.length > 0) {
    out.push('By assignment');
    for (const a of rows) {
      out.push(`- ${a.name.trim()}: ${LEVELS[a.level]}. ${LEVEL_TEXT[a.level]}`);
    }
  }

  // Disclosure applies whenever some AI use is allowed: by the stance, or by an assignment's label.
  const someAI = c.stance !== 'none' || rows.some((a) => a.level !== 'none');
  const disclosure: string[] = [];
  if (c.statement && someAI) {
    disclosure.push(
      'At the end of any assignment where you used AI, add a short note: which tool, what you used it for, and what you changed. For example: "I used Claude to suggest an outline and to check my grammar. The argument and the examples are mine."',
    );
  }
  if (c.keepChats && someAI) {
    disclosure.push('Keep your AI chats, or a link to them, until grades are final, in case I ask to see them.');
  }
  if (c.cite !== 'off' && someAI) {
    disclosure.push(`If you quote or paraphrase what an AI tool wrote, cite it ${CITE_TEXT[c.cite]}.`);
  }
  if (disclosure.length > 0) {
    out.push('Saying how you used AI');
    out.push(...disclosure);
  }

  const care: string[] = [];
  if (c.privacy) {
    care.push(
      "Don't put other people's personal information, or anything you wouldn't want made public, into an AI tool. If the university provides an AI tool, prefer it for course work.",
    );
  }
  if (c.access) {
    care.push(
      'If you use assistive technology that includes AI, talk to me or to disability services. Approved accommodations come first.',
    );
  }
  if (care.length > 0) {
    out.push('Care');
    out.push(...care);
  }

  out.push('If you are not sure');
  const integrity = institution
    ? `Using AI in a way this policy doesn't allow, or without saying so where it asks you to, is handled under ${institution}'s academic integrity policy.`
    : "Using AI in a way this policy doesn't allow, or without saying so where it asks you to, is handled under the university's academic integrity policy.";
  out.push(integrity);
  out.push("If you're not sure whether a use is allowed, ask me before you submit. Asking is always fine.");

  return out.join('\n\n');
}
