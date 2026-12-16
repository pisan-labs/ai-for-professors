# AI for Professors

A free online course for anyone who teaches at a college or university, in any discipline: how AI assistants work, what students do with them, how to design assignments and assessment, and how to teach and research with Claude. Twenty short modules, about nine hours in all.

**Status: preview.** Modules 1 and 2 are drafted; the other eighteen are being written. Nothing here is fact-checked yet.

## What you get

- Twenty modules in five parts, about 25 minutes each. Start anywhere; nothing is locked.
- A short quiz at the end of each module, with instant feedback. Retake it as often as you like.
- Your progress saved on your own device (and, later, across devices if you sign in).
- A capstone: your own AI action plan for next term.
- A certificate of completion once you have passed all twenty quizzes and finished the capstone.

Every worked example uses Claude. Module 4 compares the other assistants and explains why.

## Reusing the course

The course text (everything under `content/`) is licensed under [CC BY 4.0](LICENSE-content.md): adapt it for your own campus or workshop, with credit. The code is under the MIT license.

Found a mistake, or something out of date? Open an issue. Things in this field change monthly, and every module shows when it was last checked.

## Who made it

Yusuf Pisan, Chief Education Officer at HintWise. Published by HintWise. Not affiliated with or endorsed by any university, and it carries no academic credit.

## For people editing the course

- `content/modules/NN-slug/index.mdx`: one module. Front matter holds the title, objectives, the "In your course" action and the sources.
- `content/modules/NN-slug/quiz.yaml`: its question pool (at least eight questions; five are drawn, four to pass).
- `src/data/curriculum.ts`: the list of twenty modules, in order.

Commands, with Node 22:

```
npm install
npm run dev      # local site at http://localhost:4321
npm test         # unit and content tests
npm run check    # build, then check links to sections and page descriptions
npm run e2e      # browser test of the whole flow (needs `npm run preview` running)
```
