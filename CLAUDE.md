# AI for Professors: instructions for sessions working here

A free 20-module course for college and university teachers. The plan, the questions and the decisions live in pisan-labs/hintwise-workflow `projects/ai-for-professors/` (PLAN.md and the card); read them first.

- **Checks before every commit:** `npm test`, `npm run check`, and `npx astro check`. Before a pull request, also `npm run e2e` against `npm run preview` (a live build; it only reads from the shared database), against a demo build (`AFP_BACKEND=off`), and `npm run e2e:live`.
- **Branches and releases:** work on a branch and open a pull request. PManager reviews (a fresh Reviewer) and merges; nothing here deploys on its own word.
- **Content rules:**
  - Every worked example is run in Claude for real and pasted verbatim with its date and how it ran. A run in claude.ai records its date and plan. A run through the `claude` command-line tool (`scripts/run-example.mjs`, on the subscription, never an API key) records its date, the tool's version, the model and the system prompt instead, keeps the tool's raw output in `examples/raw/`, and says on the page that it was not the claude.ai app (owner's default, 16 December 2026, question 29). Until then, the `Example` component is marked `pending`. Never invent a transcript.
  - Every figure, date and claim has a source in the module's front matter. `lastChecked` stays "not yet (draft)" until a fact check has read each source.
  - Prose is first person, in Yusuf Pisan's voice (the write-like-pisan skill). No em dashes; the content test fails on one.
  - Quiz pools hold at least eight questions, each with one defensible answer and an explanation; a `section` must match a heading id on the page (`npm run check` verifies it).
- **Privacy:** "In your course" notes and the capstone text never leave the browser.
- **No tokens or secrets** in any file.
- **CHANGES.md** is append-only, one line per entry: `YYYY-MM-DD [type] description`.
