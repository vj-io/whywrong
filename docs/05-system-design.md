# 05 · System design

This is the implementation reference. The engine described in §1 to §6 lives in `src/engine` with tests.

## 1. Core concepts

| Term | Meaning | In code |
|---|---|---|
| Skill pack | One skill: an item generator, the correct procedure, and a list of bugs | `SkillPack` in `types.ts`, `packs/*.ts` |
| Item | One question with structured operands and a question type | `Item { id, packId, template, prompt, data }` |
| Question type | A structural class of item, such as "borrow through a zero" or "largest decimal is the shortest". Types describe the question, never a misconception | `item.template` |
| Answer | A canonical rational number as a string: `"5/6"`, `"-3"`, `"7"`. Decimals are stored exactly: 0.6 is `"3/5"` | `Answer`, `rational.ts` |
| Bug | A documented wrong procedure, written as a function from an item to the answer the student would give, or `null` when it does not change the answer | `Bug.apply(item)` |
| Hypothesis | One explanation of the student: CORRECT (no misconception), one per bug, or OTHER (something not in the library) | `Hypothesis` |
| Session | Pack, seed, the log of answers, sealed predictions, and any synthesised bugs. Beliefs are always recomputed from the log | `Session` in `session.ts` |

The five packs:

| Pack | Grades | Bugs | Question types | Item data |
|---|---|---|---|---|
| `fractions` Adding and subtracting fractions | 4 to 6 | 6 | 10 | `{ a, b, c, d, op: '+'\|'-' }` meaning a/b op c/d |
| `decimals` Comparing decimals | 4 to 7 | 4 | 8 | `{ xs: string[] }`, pick the largest |
| `subtraction` Multi-digit subtraction | 2 to 4 | 5 | 8 | `{ a, b }` meaning a − b |
| `integers` Negative numbers | 6 to 8 | 5 | 7 | `{ x, y, op }` |
| `order` Order of operations | 5 to 7 | 5 | 9 | `{ toks }`, a token list with nested arrays for brackets |

Every bug, with a worked example, is in `data/misconception_catalog.json`.

## 2. The probabilistic model

For an item, collect every distinct answer predicted by some hypothesis, with the correct answer first. Add one more bucket for "any other answer". That is the outcome space.

For a hypothesis *h* that predicts answer *p*, with correct answer *c*, slip rate *s*, lucky rate *l* and slip spread *σ*:

| Case | P(student gives the predicted answer) | P(gives the correct answer) | P(gives one specific other predicted answer) | P(gives anything else) |
|---|---|---|---|---|
| *p = c* (CORRECT, or the bug does not apply here) | 1 − s | same cell | s·σ | the rest of s |
| *p ≠ c* (the bug predicts an error here) | 1 − s − l | l | s·σ | the rest of s |

For OTHER, with parameters *o_c* and *o_σ*: P(correct) = *o_c*; P(one specific predicted wrong answer) = (1 − *o_c*)·*o_σ*; P(anything else) = the rest.

Defaults (`DEFAULT_PARAMS`): s = 0.08, l = 0.06, σ = 0.05, o_c = 0.30, o_σ = 0.06.

Priors (`DEFAULT_PRIOR`): CORRECT 0.30, OTHER 0.08, the remaining 0.62 shared equally among the bugs.

The posterior is the prior times the product of likelihoods over the log, computed in log space and normalised (`posterior()`). It is recomputed from the whole log every time, so adding a hypothesis mid-session needs no special handling.

**Expected information gain** of asking item *q* given belief *b*:

EIG(q) = H(b) − Σ over outcomes r of P(r | q) · H(b | r)

where H is Shannon entropy in bits and P(r | q) = Σ_h b(h) · P(r | h, q). Implemented in `expectedInfoGain()`. Outcome models are cached per hypothesis set.

## 3. Choosing the next question

`nextItem(session)` returns `{ item, purpose, infoGain, sealed? }`. The purpose is shown on the teacher's desk.

```mermaid
stateDiagram-v2
  [*] --> Explore
  Explore --> Explore: no hypothesis above 0.70
  Explore --> TestPrediction: a bug reaches 0.70 (suspect)
  Explore --> Coverage: CORRECT reaches 0.50
  TestPrediction --> Control: a sealed prediction came true
  Control --> TestPrediction: more question types to try
  TestPrediction --> Explore: suspect falls below 0.70
  Control --> Explore: suspect falls below 0.70
  Coverage --> SlipCheck: a wrong answer on some type
  SlipCheck --> Coverage: two correct answers in a row on that type
  Coverage --> Explore: CORRECT falls below 0.50
  TestPrediction --> Done: all checks pass
  Control --> Done: all checks pass
  Coverage --> Done: every type covered, slips cleared
  Explore --> Done: question limit, or errors nothing explains
  Done --> [*]
```

| Purpose | When | Which item |
|---|---|---|
| `explore` | No leading explanation | Highest expected information gain, with a small penalty for repeating the last question type |
| `test_prediction` | A bug is the suspect | Among items where the suspect predicts a specific wrong answer: draw a question type at random from the types not yet confirmed, then take the highest-gain item of that type. The prediction is sealed. |
| `control` | The suspect has a confirmed prediction and still owes controls | Among items where the suspect predicts a correct answer: a random untried type, highest gain within it |
| `coverage` | The student looks secure | Highest-gain item from a question type not yet asked |
| `slip_check` | One wrong answer on an otherwise secure type | Another item of that type |

Why the question type for a test is drawn at random: the engine can only catch a misconception it has never heard of on a question where the suspect's prediction and the student's behaviour part ways, and it cannot know in advance which type that is. If its own beliefs chose the type, it would keep testing where known hypotheses differ and miss the unknown one. Measured effect: see `eval/RESULTS.md §5`.

## 4. When the engine may stop

`status(session)` returns one of five states.

**Diagnosed** requires all of these for the top hypothesis, which must be a bug (`requirements()`):

| Check | Rule | Default |
|---|---|---|
| Confident | posterior ≥ `confidence` | 0.92 |
| Fits | at least 2 wrong answers reproduced exactly, and reproduced ÷ all wrong answers ≥ `minExplainedShare` | 0.75 |
| Consistent | of the questions where the rule predicts an error, the student made that error on ≥ `minConsistency` | 0.70 |
| Prediction confirmed | at least one sealed prediction for this bug came true (live mode only) | on |
| Sensitivity | the error was seen on at least `sensitivityTemplates` question types, or on all types where the bug applies if fewer (live mode only) | 4 |
| Specificity | correct answers on at least `specificityControls` question types where the bug predicts none, or all such types if fewer (live mode only) | 3 |

**Mastery** requires: CORRECT at ≥ 0.92; in live mode every question type in the pool asked at least once; every type that had a wrong answer followed by two correct answers on that type; at most 25% of answers wrong.

**Unmodeled** is returned when at least `minUnexplained` (4) wrong answers are not reproduced by the best bug and either they outnumber the reproduced ones, or no bug is leading and one question type has failed twice; or at the question limit with at least 4 wrong answers and a fit below 0.75. Rule synthesis accepts a candidate that reproduces at least three wrong answers and 75% of them, so four leave room for one careless slip.

**Inconclusive** is returned at the question limit otherwise.

**Probing** means keep asking. Limits: `minItems` 4, `maxItems` 16.

Batch mode (`diagnoseBatch`) is the same without the three live-only checks, because nothing on a finished paper sheet was predicted in advance.

## 5. Sealed predictions

When `nextItem` returns `sealed = { itemId, hypothesisId, answer, confidence }`, the UI:

1. Generates a 16-byte random nonce.
2. Computes `commitment = SHA-256(itemId + '|' + answer + '|' + nonceHex)` with Web Crypto and displays the first 16 hex characters on the board that covers the prediction.
3. After the student submits, displays the predicted answer, the nonce, and hit or miss. A "verify" control recomputes the hash and compares.
4. Calls `submit(session, step, answer)`, which records the prediction with `hit`.

The engine never shows the prediction to the student view during the check.

## 6. Paper worksheets

`designWorksheet(pack, k = 10)` builds a pool of 120 items and greedily picks *k*. Each step prefers the item that separates the most pairs of hypotheses not yet separated, then a question type not yet on the sheet, then the most pairs overall. The engine tests assert that the resulting sheet separates every pair of hypotheses in every pack and that a noise-free student with each bug is identified from one sheet. The app prints `worksheetItems` (`src/lib/worksheet.ts`), which swaps questions until every rule shows at least twice, because one matching answer is not enough for a diagnosis.

The sheet code printed on the page is `WW-<PACK>-<seed>` so the scan page can regenerate the same ten items.

## 7. Rule synthesis

**Trigger.** Status `unmodeled`, a model key is configured, and the user (or the auto-run in demo mode) asks for it.

**Request** `POST /api/synthesize`

```json
{ "packId": "fractions", "seed": 1, "poolSize": 80,
  "log": [ { "itemId": "frac-12", "answer": "1/6" } ],
  "language": "en" }
```

**Server steps**

1. Validate: known pack, at most 40 log entries, answers parse with `parseAnswer`.
2. Regenerate the pool with `pack.generate(seed, poolSize)` and rebuild `Response[]`.
3. Call the model with `prompts/synthesize.md`: the skill, the item data schema, the helper list, the correct procedure in words, and the student's answers as a table of prompt, student answer, correct answer.
4. For each candidate (at most 5):
   - Parse `(function (item, h) { <code> })` with `acorn`.
   - Walk the tree. **Allowed node types:** `BlockStatement, VariableDeclaration (const, let), ReturnStatement, IfStatement, ForStatement, ForOfStatement, WhileStatement, ExpressionStatement, BinaryExpression, LogicalExpression, UnaryExpression, ConditionalExpression, AssignmentExpression, UpdateExpression, CallExpression, MemberExpression, ArrowFunctionExpression, ArrayExpression, SpreadElement, TemplateLiteral, Literal, Identifier`. **Allowed free identifiers:** `item`, `h`, `Math`, `Number`, `String`, `undefined`, plus names declared inside the rule. **Allowed property names:** the fields of `item.data` for this pack, the helper names, and `length, map, filter, reduce, slice, reverse, join, split, includes, indexOf, push, pop, concat, every, some, flat, toString, abs, min, max, floor, ceil, round, sign, trunc`. Computed member access is allowed only when the property is a numeric literal or a declared local. Anything else rejects the candidate: no `this`, `new`, `function`, `class`, `import`, `await`, `try`, regular expressions, or object literals.
   - Run in `vm.runInNewContext` with a context containing only frozen `h` and `Math`, `timeout: 50` per item.
   - Normalise the return value with `parseAnswer(String(value))`; anything unparseable counts as "no prediction" (`null`).
   - `scoreCandidate(pack, log, apply)`: accepted when it reproduces at least 3 wrong answers, at least 75% of all wrong answers, and contradicts at most 1 correct answer.
   - If accepted, run it on every pool item to build `table: { [itemId]: Answer | null }`.
5. Sort accepted candidates by reproduced count, then by shorter code.

**Helpers passed as `h`** (all pure): `frac(n, d)`, `int(n)`, `gcd(a, b)`, `lcm(a, b)`, `digits(n)` (least significant first), `fromDigits(ds)`, `dec(s)` (decimal string to canonical answer), `num(s)` (decimal string to JavaScript number), `evalTokens(toks, passes)` for the order pack.

**Response**

```json
{ "candidates": [
    { "id": "synth-1", "name": "Multiplies across", "description": "…", "studentVoice": "…",
      "code": "…", "fit": { "wrongTotal": 4, "reproduced": 4, "contradicted": 0, "accepted": true },
      "table": { "frac-0": "1/8", "frac-1": null } } ],
  "tried": 5, "model": "…", "ms": 2140 }
```

Errors: `503 { "error": "llm_unavailable" }`, `429 { "error": "rate_limited" }`, `400 { "error": "bad_request", "detail": "…" }`.

**Client.** `tableBug(candidate)` builds a `Bug` whose `apply(item)` returns `table[item.id] ?? null`. `addSynthesizedBug(session, bug)` adds it and grants eight more questions. The check resumes; the new rule must now pass every check in §4, including a fresh sealed prediction. The UI labels it "New pattern, not yet reviewed by a teacher". The session record stores the table, name and description so it can be replayed.

If no candidate is accepted the result stays `unmodeled` and the UI says the errors are not explained.

## 8. Photo scan

**Request** `POST /api/scan`, multipart: `image` (JPEG or PNG, at most 4 MB), `packId`, `seed`, `k`.

**Server.** Regenerate the worksheet with `worksheetItems`, the same function that printed it. Send the image and the numbered prompts to the vision model with `prompts/scan.md`. The model must return, for each question number, exactly what is written in the answer space, and a confidence of `high`, `low` or `unreadable`. It must not correct, complete or evaluate answers.

**Response**

```json
{ "label": "R.K.", "answers": [ { "q": 1, "raw": "2/5", "canonical": "2/5", "confidence": "high" },
                                 { "q": 2, "raw": "", "canonical": null, "confidence": "unreadable" } ] }
```

**Client.** Show the grid. Cells with `low` or `unreadable` are highlighted and must be confirmed or typed before "Diagnose" is enabled. Then `diagnoseBatch`.

## 9. Personalised wording (optional)

`POST /api/explain` with `{ packId, bug: { id, name, description, studentVoice, code }, evidence: [{ prompt, studentAnswer }], language }` returns `{ mirror, conflict, idea, teacherMove }` or `{ fallback: true }`. The `code` is the synthesised rule as returned by `/api/synthesize`; the server compiles it again through the same sandbox, so nothing is trusted because it came from the client.

Used only for synthesised bugs (which have no pre-written intervention) and, in P2, for other languages. Library bugs always use `interventions.json`. The prompt (`src/server/prompts/explain.md`) forbids giving the answer to any question in the evidence list and requires a conflict example that the server then checks: it runs the rule and the correct procedure on the example the model proposes and discards the text if either claimed answer does not match.

## 10. Client storage

One key, `whywrong.v1`:

```ts
interface Store {
  version: 1;
  students: { id: string; label: string }[];          // label: free text, initials suggested
  records: SessionRecord[];
}
interface SessionRecord {
  id: string; studentId: string; createdAt: string;
  packId: string; seed: number; poolSize: number; mode: 'live' | 'batch';
  log: { itemId: string; answer: string }[];
  predictions: { itemId: string; hypothesisId: string; answer: string; confidence: number; actual: string; hit: boolean; nonce: string; commitment: string }[];
  synthesized: { id: string; name: string; description: string; studentVoice: string; table: Record<string, string | null> }[];
  outcome: { state: string; hypothesisId?: string; confidence: number };
  repair?: { retest: { itemId: string; answer: string }[]; result: 'repaired_for_now' | 'still_there' };
}
```

`loadSession(record)` rebuilds a `Session` by regenerating the pool from `packId`, `seed`, `poolSize` and replaying the log.

## 11. Adding a skill pack

1. Create `packs/<name>.ts` exporting a `SkillPack`.
2. Write `correct(item)` and a `generate(seed, n)` that uses `balancedPool` over a list of structural question types.
3. Write each bug as `apply(item)`, returning `null` when the bug would not change the answer.
4. Add the pack to `packs/index.ts`.
5. Add one worked example per bug to the tests. The existing property tests then check automatically that every bug shows up on at least five pool items, that every pair of bugs can be told apart, and that a noise-free student with each bug is diagnosed.
6. Add interventions to `interventions.json`.
7. Run `npm run eval` and check the new pack's rows.

Good next packs: multiplying and dividing fractions, percentages, one-step linear equations, unit conversion, reading the output of short programs.

## 12. Configuration reference

| Setting | Default | Effect of raising it |
|---|---|---|
| `confidence` | 0.92 | More questions, fewer wrong diagnoses |
| `predictAt` | 0.70 | Predictions start later and hit more often |
| `minExplainedShare` | 0.75 | Less tolerance for stray wrong answers |
| `minConsistency` | 0.70 | Less tolerance for the error failing to appear |
| `sensitivityTemplates` | 4 | More questions, better at refusing unknown misconceptions |
| `specificityControls` | 3 | Same |
| `maxItems` | 16 | Fewer inconclusive results, longer sessions |
| `poolSize` | 80 | More variety, slightly slower selection |

Measured trade-off for the two strictness settings (medium noise for the first three columns, low noise with the true bug hidden for the last two):

| Error seen on | Controls on | Named correctly | Named wrongly | Mean questions | Unknown bug: abstained | Unknown bug: misdiagnosed |
|---|---|---|---|---|---|---|
| 2 types | 1 type | 97.0% | 0.8% | 5.2 | 82.6% | 16.6% |
| 3 types | 2 types | 96.2% | 0.9% | 6.1 | 89.7% | 9.5% |
| **4 types** | **3 types** | **93.1%** | **0.9%** | **7.8** | **96.4%** | **2.7%** |

The default trades about two and a half extra questions for a sixfold drop in confident misdiagnosis of unknown misconceptions.
