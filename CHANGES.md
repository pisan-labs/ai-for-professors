# Changes

2026-12-16 [code] Vertical slice (M1): Astro site, module map of 20, progress in the browser, quiz (pool of 8, draw 5, pass 4), In your course notes, capstone page, certificate preview, light and dark switch.
2026-12-16 [doc] Modules 1 (Start here) and 2 (A short history of AI) drafted with quiz pools; worked examples pending real Claude runs; not yet fact-checked.
2026-12-16 [code] Fix: the hidden attribute now wins over display rules (quiz start button, certificate preview); browser test checks both.
2026-12-16 [doc] module 3 (How LLMs work) drafted with a 10-question pool; examples pending, not fact-checked; browser test now covers every written module
2026-12-16 [doc] module 4 (Choosing an LLM) drafted with a 10-question pool; Claude prices and data terms from Anthropic's own pages, checked 16 Dec 2026; not fact-checked
2026-12-16 [doc] fact check of modules 1-3 by a fresh reviewer: 3 wrong (tokens per character, memory default, web search switch), 8 overstated, sources added; all fixed
2026-12-16 [doc] module 5 (Setting up Claude) drafted with a 10-question pool; memory and web search wording follows the help center
2026-12-16 [doc] fact check of modules 4-5: 3 stale (settings paths, a Microsoft source), 5 overstated (Pro, training exceptions, Gemini eligibility, network setting, FERPA wording); all fixed, sources added
2026-12-16 [code] Example renders a saved transcript; scripts/run-example.mjs runs one through the claude CLI; a test checks each transcript against the raw output
2026-12-16 [decision] question 15 defaulted at 08:27Z to the recommendation: worked examples run through the claude CLI, labelled as such; undo by deleting a module's examples/ folder
2026-12-16 [doc] four worked examples run and published (ELIZA, citation test, push back, own data); citation test checked against Crossref: all references real, two summaries checkable
2026-12-16 [doc] module 6 (Prompting that works) drafted with a 10-question pool and three worked examples run through the claude CLI
2026-12-16 [doc] fact check of module 6: one wrong source note (example count), four overstated (role, chaining, colleague test, vague-quiz commentary); fixed
2026-12-16 [doc] module 7 (Privacy, student data and your institution's rules) drafted with a 10-question pool and two worked examples
2026-12-16 [doc] module 8 (Working with your own materials) drafted with a 10-question pool and one worked example; Part 2 (modules 5 to 8) complete in draft
2026-12-16 [doc] fact checks of modules 7 and 8: Penn's rule is for unlicensed tools, Bath says arguably, Colorado source replaced with APS 6012; module 8 photos, spreadsheets, Canvas LTI, artifacts sharing; all fixed
2026-12-16 [doc] module 9 (How students actually use AI) drafted with a 10-question pool and one worked example
2026-12-16 [doc] Module 9 fact check applied: CS share given both ways (38.6%/36.8%), Kestin as a crossover of two lessons, "crutch" quoted from Bastani, Gallup weekly not "most", floor marked as my guess.
2026-12-16 [doc] Module 10 drafted: detectors (Liang, Turnitin, Vanderbilt, WSU, Waterloo, Perkins, Weber-Wulff, OpenAI, Jabarian-Imas, Fleckenstein, Adelphi); two examples; 10-question quiz.
2026-12-16 [note] Perkins 2024: 17.4% is the mean drop in accuracy; accuracy after manipulation was 22.1%. Several secondary summaries misread it.
2026-12-16 [doc] Module 10 fact check applied: 805 tests not samples, short-passage claim softened, Adelphi history attributed to the family, novice not trainee, grammar point as an open question, version history fallible (AIAS revisited). WSU figures checked against the memo directly.
2026-12-16 [code] Policy builder: src/scripts/policy-core.ts builds the text (unit-tested: no em dashes, skips empty rows, placeholder why), PolicyBuilder.astro renders it; nothing stored or sent (e2e checks no off-site requests).
2026-12-16 [doc] Module 11 drafted: stance, AIAS revisited labels, disclosure, APA (Sep 2025) and MLA (Aug 2025) citation, why; example drafts a policy then finds 15 loopholes; 10-question quiz.
2026-12-16 [doc] Module 11 fact check applied: AIAS opinions marked, colors partly for hierarchy, Level 5 wording, Bastani 17% against controls. Policy builder: disclosure follows any AI-allowing label, no grading or accommodation promises, citation points to the 2025 guidance.
2026-12-16 [doc] Module 12 drafted: desirable difficulties (Bjork), checking, disclosure, tutor prompt example (held the line), grade-the-AI activity example, student privacy, access gap (HEPI 2026), AI Fluency 4D; 10-question quiz.
2026-12-16 [doc] Module 12 fact check applied: HEPI prior experience is "at school", equality challenge quoted, opinions marked, 4D glosses as paraphrase, income/test-scores example tightened, quiz explanations fixed.
2026-12-16 [doc] Module 13 drafted: Scarfe 2024 (Reading, 94% undetected), CSU agentic browsers (Oct 2025), three-student method, reading results; examples econ (full marks) and lab reflection (Claude refused to invent data, but would polish made-up notes); 10-question quiz. E2E unwritten-module check moved to module 20.
2026-12-16 [doc] Module 13 fact-check fixes: Atlas called partially agentic, Reading wording matched to the paper (unmodified, lower end), CSU date confirmed from page metadata, softer claims.
2026-12-16 [doc] Module 14 drafted: discursive vs structural changes (Corbin, Dawson, Liu 2025), what works, a Claude redesign of the module 13 lab reflection, two trap tests, quiz of 10.
2026-12-16 [doc] Module 14 fact-check fixes: verdict attributed carefully, one-run caveat on the fake-source trap, Watkins wording matched, opinions marked, two quiz items reworded.
2026-12-16 [doc] Module 15 drafted: Sydney two-lane approach, oral exams at three scales, take-home exams, reasoning rubrics, proctoring costs; two Claude runs (oral exam, lane sort with a hurdle catch); quiz of 10.
2026-12-16 [doc] Module 15 fact-check fixes: UCSD result marked not significant, Louisville and Pemantle wording matched, Ogletree vacatur source flagged as a student comment, Q&A credited to Sydney, Scarfe and CSU added to sources.
2026-12-16 [code] Tabs and TabPanel components (WAI-ARIA tabs, arrow keys, choice remembered on this device, links open hidden panels; panels stack without JavaScript), with unit and e2e tests.
2026-12-16 [doc] Module 16 drafted: four discipline lanes in tabs, one real Claude example each (hints, planted misreadings, silicon samples, cold calls), quiz of 10.
2026-12-16 [doc] Module 16 fact-check fixes: Bastani comparison stated exactly, opinions marked, Argyle and Bisbee findings separated, Choi and Goh wording matched to the papers
2026-12-16 [doc] Module 17 drafted: last year's syllabus updated (planted problems all caught, textbook year off by one), the calendar trap reported as it happened, analogies, artifact sharing; quiz of 12
2026-12-16 [note] Course repo created as private pisanuw/ai-for-professors (pisan-labs refused repo creation); main is the first commit, all work on claude/intelligent-fermat-ww34ec, draft PR #1
2026-12-16 [doc] Module 17 fact-check fixes: Claude credited only with what it said (no stated inference), textbook date hedged, sharing caveats for Free and sheets, opinions marked, quiz tightened
2026-12-16 [doc] Module 18 drafted by a subagent: question bank (keys right, 2 of 18 distractor explanations wrong), feedback draft, three identical grading runs; quiz of 12
2026-12-16 [doc] Module 18 fact-check fixes: delegation figures stated as nearly half, opinions marked, three quiz items tightened
2026-12-16 [doc] Module 20 drafted by a subagent: policies (ICMJE, Springer Nature, NIH, NSF) quoted from their pages, critical summary of Scarfe et al. (found a real Table 1 inconsistency), fictional dataset analysis verified with scipy; quiz of 12
2026-12-16 [doc] Module 20 fact-check fixes: Claude Science dates, sign on the adjusted difference, year-3 module count, reviewer-rule wording, opinions marked
2026-12-16 [code] e2e: dropped the module 20 being-written check now that module 20 exists; the jump-to-module-20 check stays
2026-12-16 [doc] Module 19 drafted by a subagent: ADA Title II dates as extended by the April 2026 interim final rule (26 April 2027 and 2028), HHS 504 extension, alt text, readable rewrite, accessible table; quiz
2026-12-16 [doc] Module 19 fact-check fixes: handout and population readings tightened, detector study sourced, untested claims hedged, quiz option lengths evened
2026-12-16 [note] All 20 modules drafted and fact-checked; modules 18 to 20 written in parallel by subagents in git worktrees, each fact-checked by a separate agent on another tier
2026-12-16 [decision] Owner: the course has no relationship with Anthropic; stated in module 4 (why this course uses Claude) and on the About page
2026-12-16 [decision] Owner confirmed the title Chief Education Officer, HintWise; module 19's Tagging Doctor disclosure now names it. Module 19's two marked readings and the lengths of modules 19 and 20 stay
2026-12-16 [note] Repository transferred by the owner to pisan-labs/ai-for-professors and made public; PR #1 moved with it
2026-12-16 [code] netlify.toml: an ignore command, so a push that changes none of the site's inputs (src, content, public, astro.config.mjs, tsconfig.json, package files, netlify.toml) builds nothing and spends no deploy credits.
2026-12-16 [doc] Module 22 (Build a course website) drafted: artifact route and GitHub plus Netlify route, quiz of 10, two worked examples run for real on a fictional course (FICT 210); sharing facts read from Anthropic's help pages 16 December 2026
2026-12-16 [doc] Small project 1 (Syllabus scavenger hunt) drafted, with a worked example run for real on the fictional FICT 210 syllabus
2026-12-16 [doc] Small project 2 (Flip cards from your lecture notes) drafted, with a worked example run for real on fictional chemistry notes (FICT 105)
2026-12-16 [doc] Small project 3 (Exit tickets from the day's plan) drafted, with a worked example run for real on a fictional writing class (FICT 150)
2026-12-16 [decision] Owner, "19-26 yes": optional Part 6 (modules 21 to 25) and small projects outside the certificate; a public gallery of claude.ai artifact links with names, thumbs up and reports; Claude in the page on the cheapest model
2026-12-16 [code] Curriculum: Part 6, Build it (optional), modules 21 to 25; certificate and home meter count the 20 core modules only; small projects collection and pages
2026-12-16 [code] Platform sign-in and model-call modules copied from claude-built-apps platform/templates/app with their tests (vitest); sign-in stays off until src/lib/backend.json says live
2026-12-16 [code] Gallery: migration 0001_gallery.sql (not applied; reads only through gallery(), writes through functions, 5 shares a day, hidden at 3 reports, admin restore or delete) with 34 database checks on a scratch PostgreSQL
2026-12-16 [code] Gallery page with a demo store in the browser until the backend is live; Run it here box (own key now, HintWise key once live) in module 3; e2e for both, and a live-wiring e2e with the database stubbed
2026-12-16 [doc] About page: the gallery shows the name you type publicly; how to remove an item or ask for a takedown; what Run it here sends where
2026-12-16 [doc] Fact check of module 22, three small projects, About and Gallery text: Yale source split into the 2001 and 2016 books, legacy Publish wording by plan, gateway and account-deletion text matched to platform.md, lastChecked set where every source was read (flashcards stays draft: Dunlosky full text blocked)
2026-12-16 [code] Security headers: a hash-based Content-Security-Policy meta tag from Astro on every page (own host only), and frame-ancestors, X-Frame-Options, nosniff, Referrer-Policy, HSTS and Permissions-Policy in netlify.toml
2026-12-16 [code] CSP follow-up: the theme script is a file loaded first in body (after the policy, before paint); the build check fails on any inline script outside the policy or before it; e2e ignores Netlify's preview toolbar messages
2026-12-16 [code] Review minors on #1: one line per CHANGES.md entry, course length about 9 hours (525 minutes), a malformed hash no longer throws in Tabs, transcript links only for http(s), mailto and in-page targets, e2e waits for page state instead of racing scripts
2026-12-16 [code] Review nits on #5: the Tabs click handler decodes safely too; Example.astro uses the tested linkRenderer from safe-href.ts; the quiz and certificate set a ready flag that the e2e waits for
2026-12-16 [code] #3 on main: the CSP allows api.anthropic.com (Run it here with your own key); once live, auth.hintwise.org, Turnstile, the sign-in panel's style by hash and style attributes for Google's G
2026-12-16 [code] netlify.toml: ai-for-professors.netlify.app redirects (301) to ai-for-professors.hintwise.org
2026-12-16 [decision] Question 29 defaulted to the recommendation: examples run through the claude command-line tool record date, tool version, model and system prompt in place of a plan; CLAUDE.md says so. Undo: revert this line and re-run the examples in claude.ai
2026-12-16 [doc] Source pass, modules 1 to 7: modules 1, 3 to 7 checked; module 2 stays draft (5 sources unreadable); fixed Deep Blue, LLaMA, constitution, custom GPTs, Free plan, GDPR wording
2026-12-16 [doc] Source pass, modules 8 to 14: module 13 confirmed; 8 to 12 and 14 stay draft (unread: PNAS, WSU, NBER, APA, Styles, others); artifact sharing note, Bjork wording, Reading edit fixed
2026-12-16 [doc] Source pass, modules 15 to 20: all sources opened; fixed report dates, share-link sign-in date, Liang quote, diagram scope, authors; lastChecked set to 16 December 2026
2026-12-16 [code] Review of #3: shares counted from an append-only log; reported or hidden links blocked from re-sharing; no self-votes; links without trailing slash; gateway row off; scanner-safe test keys; vitest 5
2026-12-16 [code] Gallery: no self-reports; removal alone blocks no link (only hiding by 3 reports or an admin does); admins list and unblock links; 55 database checks
2026-12-16 [code] Run it here sends thinking: disabled (thinking would count toward 1024 tokens); 0002 grants the service role usage on the schema for the admin list's counts
2026-12-16 [doc] Module 18 back to draft: three of its claims were checked against abstracts only, and the rule is to read each source

2026-12-16 [code] backend.json live: true (PManager: migrations, schema, check and gateway caps applied); html carries data-backend, and the e2e flow tests either a live or a demo build
2026-12-16 [doc] Privacy page says what signing in stores (email, display name; Turnstile on the email-code path) and where Delete my account is; Run it here gives its caps (20 a day, 60 a week)
2026-12-16 [code] Gallery loads its list once per page load, not three times; live e2e checks fail when the list does not load
2026-12-16 [doc] Privacy page, review of #15: what the device keeps once signed in, the Google profile, the email-code log (30 days, keyed hashes) and mail service, and what Delete my account does and does not reach
