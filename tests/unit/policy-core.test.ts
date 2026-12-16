import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPolicy,
  DEFAULT_CHOICES,
  LEVELS,
  STANCES,
  type Citation,
  type Level,
  type PolicyChoices,
  type Stance,
} from '../../src/scripts/policy-core.ts';

const stances = Object.keys(STANCES) as Stance[];
const levels = Object.keys(LEVELS) as Level[];
const cites: Citation[] = ['apa', 'mla', 'course', 'off'];

function every(): PolicyChoices[] {
  const all: PolicyChoices[] = [];
  for (const stance of stances)
    for (const cite of cites)
      for (const flag of [true, false])
        all.push({
          ...DEFAULT_CHOICES,
          stance,
          cite,
          statement: flag,
          keepChats: !flag,
          privacy: flag,
          access: !flag,
          assignments: levels.map((level, n) => ({ name: `Task ${n}`, level })),
        });
  return all;
}

test('no combination of choices produces an em dash or an empty line run', () => {
  for (const c of every()) {
    const text = buildPolicy(c);
    assert.ok(!text.includes('—'), 'em dash');
    assert.ok(!/\n{3,}/.test(text), 'blank-line run');
  }
});

test('the default course and institution names are used when the fields are empty', () => {
  const text = buildPolicy(DEFAULT_CHOICES);
  assert.match(text, /In this course,/);
  assert.match(text, /the university's academic integrity policy/);
});

test('course and institution names are trimmed and used', () => {
  const text = buildPolicy({ ...DEFAULT_CHOICES, course: '  PSYC 301 ', institution: ' State University ' });
  assert.match(text, /In PSYC 301,/);
  assert.match(text, /State University's academic integrity policy/);
});

test('assignments with empty names are skipped, and the section is left out when none remain', () => {
  const none = buildPolicy({ ...DEFAULT_CHOICES, assignments: [{ name: '  ', level: 'full' }] });
  assert.ok(!none.includes('By assignment'));
  const one = buildPolicy({
    ...DEFAULT_CHOICES,
    assignments: [
      { name: 'Final exam', level: 'none' },
      { name: '', level: 'full' },
    ],
  });
  assert.match(one, /By assignment\n\n- Final exam: No AI\. Do this work without generative AI tools\./);
  assert.ok(!one.includes('AI throughout'));
});

test('a placeholder asks for the why in the instructor\'s own words when it is empty', () => {
  assert.match(buildPolicy(DEFAULT_CHOICES), /Why: \[one or two sentences/);
  assert.match(buildPolicy({ ...DEFAULT_CHOICES, why: 'Writing is how you think.' }), /Why: Writing is how you think\./);
});

test('a no-AI stance with no AI-allowing assignment has no disclosure or citation rules', () => {
  const text = buildPolicy({ ...DEFAULT_CHOICES, stance: 'none', assignments: [{ name: 'Essay', level: 'none' }] });
  assert.ok(!text.includes('add a short note'));
  assert.ok(!text.includes('Keep your AI chats'));
  assert.ok(!text.includes('cite it'));
});

test('a no-AI stance still asks for disclosure when an assignment allows AI', () => {
  const text = buildPolicy({ ...DEFAULT_CHOICES, stance: 'none', assignments: [{ name: 'Problem sets', level: 'assisted' }] });
  assert.match(text, /add a short note/);
  assert.match(text, /cite it following APA Style's guidance on generative AI/);
});

test('every policy ends by inviting the student to ask', () => {
  for (const c of every()) assert.match(buildPolicy(c), /Asking is always fine\.$/);
});
