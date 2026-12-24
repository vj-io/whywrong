# 12 · Testing and evaluation plan

## 1. What already passes

`src/engine/` has 15 tests (run `node --test src/engine/engine.test.ts` on Node 22.18 or later, or `npm test`). They cover:

| Test | What it proves |
|---|---|
| `parseAnswer` forms | Integers, decimals, fractions, mixed numbers and the Unicode minus are read; non-numbers and zero denominators are rejected |
| Five "bugs reproduce documented wrong answers" tests | Each of the 25 procedures gives the textbook wrong answer on a hand-checked example |
| Correct column algorithm | Matches ordinary subtraction on 200 generated items |
| Every bug observable, every pair separable | Each bug shows on at least five pool items and no two bugs are indistinguishable |
| Noise-free diagnosis | A simulated student with each of the 25 bugs is diagnosed correctly within 12 questions, with at least one sealed prediction coming true |
| Mastery | A student with no bug is reported as mastery in every pack |
| Open world | With the true bug hidden, the engine neither diagnoses nor declares mastery |
| `scoreCandidate` | Accepts a rule that reproduces the evidence; rejects one that does not; survives a rule that throws |
| Replay | Beliefs recomputed from a saved log are identical |
| Worksheet | A ten-question sheet separates every pair of hypotheses and identifies each bug from one sheet |
| Synthesised rule | A new rule joins a session, is not accepted on past evidence alone, and earns its diagnosis with fresh predictions |

Keep these green. If you change the engine, re-run the benchmark and update every published number.

## 2. Tests to add during the build

### Unit (Vitest)

| Area | Cases |
|---|---|
| `sandbox.ts` | Accepts: a five-line rule using `h.frac`, a rule with a `for` loop over digits, a rule with `map`. Rejects: `process.exit()`, `this.constructor`, `globalThis`, `require('fs')`, `new Function('…')`, `import('x')`, an object literal, a computed access `item['constructor']`, a regular expression. Times out: `while (true) {}`. Returns `null` for non-numeric output. |
| `tableBug.ts` | `apply` returns the table value; unknown item id returns `null` |
| `commit.ts` | Same input gives the same hash; verify fails if answer or nonce is changed |
| `store.ts` | Round-trip of a record; replay rebuilds the same outcome; unknown schema version is ignored, not crashed on |
| `llm.ts` | JSON wrapped in prose or code fences is extracted; invalid JSON triggers one repair attempt then a clean error |

### API (Vitest, model mocked)

| Route | Cases |
|---|---|
| `/api/synthesize` | Valid request with a mocked model returning one good and one bad rule gives one accepted candidate with a full table; unknown pack gives 400; 41 log entries gives 400; no key gives 503 |
| `/api/scan` | Mocked model output is normalised; garbage answers become `unreadable`; file over 4 MB gives 400 |
| `/api/health` | Reflects which key is set |

### End to end (Playwright if time allows; otherwise the manual script)

One scripted run of `?demo=asha` asserting that a sealed hash appears before the answer and that the result card names the right misconception.

## 3. Benchmarks

| Command | What it does | When to run |
|---|---|---|
| `npm run eval` | The simulation benchmark. Writes `eval/results.json` and `eval/RESULTS.md`. About 70 seconds. `N=20 npm run eval` for a 15-second check | After any change to `src/engine` |
| `npm run eval:synthesis` | For each of the 25 bugs: hide it, simulate a student to "unmodeled", call the model, check whether an accepted candidate reproduces the hidden bug on held-out items. Needs a key. Roughly 25 model calls | Once, after M4. Report the number as it comes out |
| `npm run demo -- fractions frac.add_across 7` | Prints one session as a transcript | For debugging and screenshots |

## 4. Manual QA script (run on the live URL, in a private window, on a phone and a laptop)

**A. First visit**
1. Landing loads in under three seconds on mobile data. Headline readable without scrolling.
2. "Watch it diagnose a demo student" plays to a result without input. A hash is visible before the demo student's answer on at least one question. The board slides up and matches.
3. "Skip to result" works.

**B. Do it yourself**
4. Fractions. Answer as an "adds tops and bottoms" student: for a/b + c/d type (a+c)/(b+d). Expect a sealed prediction by question 2 or 3 and a diagnosis of "Adds tops and adds bottoms".
5. Answer everything correctly in Subtraction. Expect Mastery after about eight questions, and the text "across all 8 question types".
6. Answer one question wrong at random, the rest correctly. Expect a slip check on the same question type, then Mastery with the slip noted.
7. Type `abc`, an empty answer and `3/0`. Expect a gentle prompt and no recorded answer.
8. Type a mixed number (`1 1/2`) and a decimal (`0.75`) where the answer is a fraction. Both accepted.
9. Reload mid-check. The session resumes.
10. Toggle student view. The teacher's desk disappears; nothing on screen reveals correctness.

**C. Result and repair**
11. The evidence table lists every question with the right verdicts. Predicted-in-advance rows are marked.
12. "Verify" on a sealed prediction shows the nonce and a matching hash.
13. Repair: mirror uses one of your own answers. The conflict text is correct maths (check it by hand). The visual matches the example.
14. Re-test: answer correctly, expect "Repaired for now". Repeat and answer with the old rule, expect "Still there".

**D. Unknown pattern** (if shipped)
15. Run `?demo=zoya`. Expect "a pattern I don't recognise", then the candidate list with at least one rejected rule, then a continued check with a sealed prediction, then a diagnosis labelled as a new, unreviewed pattern.
16. Try it yourself with a made-up consistent rule (for example, in Fractions always answer with the first fraction). Whatever happens, nothing on screen claims more than the evidence shows.
17. Unset the key locally. The button is replaced by "Flag for the teacher".

**E. Paper and class** (if shipped)
18. Print the Fractions worksheet. Ten questions, name line, code, answer boxes, fits one A4 page.
19. Fill three sheets by hand: one with a library bug, one all correct, one messy. Photograph each in ordinary room light.
20. The grid shows what was read. Unsure cells are outlined. "Diagnose" is disabled until they are confirmed.
21. The model did not "fix" a wrong answer. Compare the grid with the paper.
22. Typed entry gives the same diagnosis as the photo for the same sheet.
23. Class view shows the three students correctly. "Load a sample class" adds clearly labelled simulated students. Print looks sane. "Clear all data" empties everything.

**F. Evidence and limits**
24. The Evidence page opens with the "simulated students" line. The four charts match `RESULTS.md`. All ten limits are listed.

**G. Hygiene**
25. No console errors on any page.
26. Keyboard only: complete a check with digits and Enter.
27. Text contrast and tap targets acceptable on the phone.
28. Repo: `git grep -i "sk-ant\|api_key="` finds nothing but `.env.example`. README setup works from a fresh clone.
29. Every link in the README opens logged out.

## 5. Definition of done for the submission

- All 15 engine tests and all new unit and API tests pass in CI or locally.
- Sections A, B, C, F and G of the QA script pass on the live URL; D and E pass or their features are removed from the UI, the write-up and the video.
- `eval/RESULTS.md` is committed and matches the Evidence page and the README.
