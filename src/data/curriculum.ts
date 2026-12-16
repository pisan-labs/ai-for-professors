// The course map: 20 core modules in five parts, and an optional Part 6. Order and slugs are the source
// for the module map, prev/next links and the certificate rule.

export interface ModuleInfo {
  number: number;
  slug: string;
  title: string;
  summary: string;
  part: number;
  /** Optional modules (Part 6) are outside the certificate rule. */
  optional?: boolean;
}

export interface PartInfo {
  number: number;
  title: string;
  optional?: boolean;
}

export const COURSE = {
  title: 'AI for Professors',
  subtitle: 'Teaching, assignments and your own tools, with examples in Claude',
  hours: 'about 9 hours', // the 20 modules' minutes add to 525
  version: '0.1 (preview)',
};

export const PARTS: PartInfo[] = [
  { number: 1, title: 'Foundations' },
  { number: 2, title: 'Working with Claude' },
  { number: 3, title: 'What students are doing' },
  { number: 4, title: 'Designing assignments and assessment' },
  { number: 5, title: 'Teaching, research and building with Claude' },
  { number: 6, title: 'Build it (optional)', optional: true },
];

export const MODULES: ModuleInfo[] = [
  { number: 1, part: 1, slug: 'start-here', title: 'Start here', summary: 'How the course works, what an assistant is good and bad at, and the one habit everything else leans on.' },
  { number: 2, part: 1, slug: 'short-history', title: 'A short history of AI', summary: 'From Turing and ELIZA to today’s assistants, and why chatbots arrived when they did.' },
  { number: 3, part: 1, slug: 'how-llms-work', title: 'How LLMs work, and why they get things wrong', summary: 'Tokens, training, context and cutoffs, hallucinations and sycophancy, just enough to judge the output.' },
  { number: 4, part: 1, slug: 'choosing-an-llm', title: 'Choosing an LLM', summary: 'Claude, ChatGPT, Gemini, Copilot and open-weight models: licenses, privacy, cost, and why this course uses Claude.' },
  { number: 5, part: 2, slug: 'setting-up-claude', title: 'Setting up Claude', summary: 'Account, plans, the settings that matter, and a Project for your course.' },
  { number: 6, part: 2, slug: 'prompting', title: 'Prompting that works', summary: 'Context, task, audience, examples and constraints, and asking Claude to ask you first.' },
  { number: 7, part: 2, slug: 'privacy-and-student-data', title: 'Privacy, student data and your institution’s rules', summary: 'FERPA basics, what never goes into a consumer account, and who to ask.' },
  { number: 8, part: 2, slug: 'your-own-materials', title: 'Working with your own materials', summary: 'Projects, uploads, analysis, connectors and learning mode.' },
  { number: 9, part: 3, slug: 'how-students-use-ai', title: 'How students actually use AI', summary: 'What the surveys and usage reports show, and what students want from us.' },
  { number: 10, part: 3, slug: 'detectors', title: 'Why AI detectors fail, and what to do instead', summary: 'False positives, who gets flagged, and process evidence over guesswork.' },
  { number: 11, part: 3, slug: 'course-ai-policy', title: 'Writing your course AI policy', summary: 'From no AI to AI expected, labels per assignment, and a policy builder.' },
  { number: 12, part: 3, slug: 'ai-literacy', title: 'Teaching students to use AI well', summary: 'Checking, attribution, when not to use it, and Claude as a tutor rather than an answer machine.' },
  { number: 13, part: 4, slug: 'stress-test', title: 'Stress-test your own assignments', summary: 'Run your assignments through Claude as a student would, and grade the result.' },
  { number: 14, part: 4, slug: 'redesign', title: 'Redesigning assignments', summary: 'Process over product, local context, explaining aloud, and what does not work.' },
  { number: 15, part: 4, slug: 'secure-assessment', title: 'Exams and secure assessment', summary: 'The two-lane approach, oral exams at scale, and rubrics that reward reasoning.' },
  { number: 16, part: 4, slug: 'discipline-playbooks', title: 'Playbooks by discipline', summary: 'STEM, humanities, social sciences, and professional and arts programs.' },
  { number: 17, part: 5, slug: 'course-prep', title: 'Course preparation', summary: 'Syllabus revision, lesson plans, examples and a course page as an artifact.' },
  { number: 18, part: 5, slug: 'practice-and-feedback', title: 'Practice materials and feedback', summary: 'Question banks, practice quizzes and feedback drafts. Grading stays yours.' },
  { number: 19, part: 5, slug: 'accessibility', title: 'Accessible and inclusive materials', summary: 'Alt text, readable documents, accessible PDFs, and checking what AI gives you.' },
  { number: 20, part: 5, slug: 'research-and-next', title: 'Research, scholarship, and what comes next', summary: 'Literature, data, writing, journal policies, and agents.' },
  { number: 21, part: 6, optional: true, slug: 'accounts-and-tokens', title: 'Accounts, tokens and connectors', summary: 'GitHub, Netlify and Render accounts, the tokens Claude needs, connectors, and keeping tokens safe.' },
  { number: 22, part: 6, optional: true, slug: 'course-website', title: 'Build a course website', summary: 'Last year’s syllabus becomes a public course site: as a Claude artifact shared by link, or on GitHub and Netlify.' },
  { number: 23, part: 6, optional: true, slug: 'practice-app', title: 'Build a practice-problem app', summary: 'An interactive quiz for your subject, with instant feedback and no student data.' },
  { number: 24, part: 6, optional: true, slug: 'canvas-assistant', title: 'Build a Canvas assistant', summary: 'A dashboard over the Canvas API: courses, submissions, grade distributions and draft announcements.' },
  { number: 25, part: 6, optional: true, slug: 'scheduled-jobs-and-claude-code', title: 'Scheduled jobs and Claude Code', summary: 'Jobs that run on a schedule with GitHub Actions, and Claude Code on your own computer.' },
];

/** The modules the certificate counts: every module outside Part 6. */
export const CORE_MODULES: ModuleInfo[] = MODULES.filter((m) => !m.optional);

/** Modules whose "In your course" notes make up the capstone. */
export const CAPSTONE_MODULES = [11, 14, 18, 20];

export function moduleBySlug(slug: string): ModuleInfo | undefined {
  return MODULES.find((m) => m.slug === slug);
}

export function neighbours(slug: string): { prev?: ModuleInfo; next?: ModuleInfo } {
  const i = MODULES.findIndex((m) => m.slug === slug);
  return { prev: MODULES[i - 1], next: MODULES[i + 1] };
}
