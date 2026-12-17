# AI for Professors

A free online course for anyone who teaches at a college or university, in any discipline: how AI assistants work, what students do with them, how to design assignments and assessment, and how to teach and research with Claude. Twenty short modules, about nine hours in all, plus an optional Part 6 on building your own tools.

Take it at [ai-for-professors.hintwise.org](https://ai-for-professors.hintwise.org).

**Status: preview.** All twenty core modules are written. Modules 1 to 13 and 15 to 20 are fact-checked; module 14 (redesigning assignments) is still a draft. In Part 6, modules 21 and 22 are fact-checked and modules 23 to 25 are drafts. Each module page shows when its sources were last checked.

## What you get

- Twenty modules in five parts, about 25 minutes each. Start anywhere; nothing is locked.
- Part 6, optional: accounts and tokens, a course website, a practice-problem app, a Canvas assistant, and scheduled jobs with Claude Code.
- Worked examples run in Claude for real and pasted as they came back, each with its date and how it was run.
- Ten small projects (flashcards, exit tickets, a rubric comment bank and more), 15 to 25 minutes each.
- "Run it here" in module 3 and in three small projects (flashcards, exit tickets, the rubric comment bank): try a prompt on your own topic, with HintWise's key once you sign in (up to 20 runs a day and 60 a week), or with your own Anthropic key, which stays in your browser.
- A short quiz at the end of each module, with instant feedback. Retake it as often as you like.
- Your progress saved in your browser, and in your HintWise account if you sign in (Google or an emailed code), so it follows you to another device.
- A gallery where signed-in teachers share the Claude artifacts they built, with their chosen name shown publicly, and give thumbs up to the ones they like. You can remove your own entry.
- A capstone: your own AI action plan for next term.
- A certificate of completion for passing all twenty core quizzes and finishing the capstone. While the course is in preview you can see a preview certificate; claiming one comes later.

Every worked example uses Claude. Module 4 compares the other assistants and explains why.

Your "In your course" notes and your capstone text never leave your browser. If you sign in, HintWise's administrators can see your display name, email address, when you first and last used the course, how many module quizzes you have passed, whether you marked the capstone done, and the name for your certificate; the [About page](https://ai-for-professors.hintwise.org/about/#admins) has the details.

## Reusing the course

The course text (everything under `content/`) is licensed under [CC BY 4.0](LICENSE-content.md): adapt it for your own campus or workshop, with credit. The code is under the MIT license.

Found a mistake, or something out of date? Open an issue. Things in this field change monthly, and every module shows when it was last checked.

## Who made it

Yusuf Pisan, Chief Education Officer at HintWise. Published by HintWise. Not affiliated with or endorsed by any university, and it carries no academic credit. It has no relationship with Anthropic, whose Claude the examples use.

## For people editing the course

- `content/modules/NN-slug/index.mdx`: one module. Front matter holds the title, objectives, the "In your course" action and the sources.
- `content/modules/NN-slug/quiz.yaml`: its question pool (at least eight questions; five are drawn, four to pass).
- `content/modules/NN-slug/examples/`: its worked examples, with the raw output of each run in `raw/`. `scripts/run-example.mjs` runs one through the `claude` command-line tool.
- `content/projects/`: the small projects.
- `src/data/curriculum.ts`: the list of modules, in order, with Part 6 marked optional.
- `supabase/migrations/`: the database functions for sign-in features (gallery, progress, admin). They are applied to the shared HintWise database by hand, after review.

Commands, with Node 22:

```
npm install
npm run dev      # local site at http://localhost:4321
npm test         # unit and content tests
npm run check    # build, then check links to sections and page descriptions
npm run e2e      # browser test of the whole flow (needs `npm run preview` running)
npm run e2e:live # the signed-in pages, with the database stubbed
npm run test:db  # the migrations against a scratch PostgreSQL (see tests/db/run.sh)
```
