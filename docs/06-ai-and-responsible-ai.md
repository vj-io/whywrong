# 06 · AI design and responsible use

What AI does in WhyWrong, how it is checked, and what it cannot do. This document is the source for the app's Evidence and Limits page.

## 1. Where AI is used, and why that technique

| Job | Technique | Why this and not something else | What can go wrong | Guard |
|---|---|---|---|---|
| Represent what a student might be thinking | **Executable rules**: 25 misconceptions written as code (21 cite a published source, 4 are common classroom errors without one) | Exact, inspectable, runs offline. Research in 2026 found language models unreliable at holding a misconception when asked to role-play one | The library is incomplete | OTHER hypothesis, abstention, rule synthesis |
| Decide which rule fits | **Bayesian inference** over rules, with slip and lucky-guess noise | Gives calibrated uncertainty and degrades gracefully with noise | Wrong noise assumptions | Benchmarked with student noise both below and above the model's assumption |
| Decide what to ask next | **Expected information gain** (optimal experiment design), then staged tests | Reaches the same accuracy in under half the questions of random selection | Chasing its own beliefs | Question types for tests are drawn at random; sensitivity and specificity checks |
| Decide when to stop | **Sealed prediction** plus fit, consistency, sensitivity and specificity checks | A diagnosis becomes a falsifiable claim instead of a label | Stopping too early on a look-alike rule | Measured in the open-world benchmark |
| Explain errors the library does not cover | **Language model writes a candidate rule as code** | Models are good at proposing short procedures | Plausible but wrong rules | The rule is executed and must reproduce the student's answers, then predict new ones |
| Read handwriting from a photo | **Vision model** transcription | The only practical way to work from paper | Misreads; "helpfully" correcting an answer | Prompt forbids correcting; per-answer confidence; teacher confirms unsure cells |
| Put a new rule into words for a child | **Language model**, only for synthesised rules | No pre-written text can exist for a rule discovered a minute ago | Wrong or answer-revealing explanation | Server re-runs the rule on the model's example; labelled "not yet reviewed by a teacher" |

The pattern throughout: **the language model proposes, executed code decides.**

## 2. Models and external dependencies

| Dependency | Used for | If unavailable |
|---|---|---|
| Anthropic API (Claude Sonnet for synthesis and vision, Claude Haiku for wording). Check current ids at docs.claude.com | Rule synthesis, photo scan, wording for new rules | The app reports `llm: none`; library diagnosis, repair, manual worksheet entry and class view still work in full |
| Google Gemini API (optional alternate) | Same three jobs | Same |
| GitHub Pages | Hosting | Runs locally with `npm run dev` |
| No dataset is downloaded or bundled. The misconception library is written for this project; 21 of the 25 rules cite a published source and 4 are marked as unsourced | | |

## 3. Evaluation

Run `npm run eval` to reproduce. Full tables: `eval/RESULTS.md`. Raw output: `eval/results.json`. The figures below are from the run on 24 Dec 2026 with 100 simulated students per cell, 5 packs and 25 bugs.

**These are simulated students.** Each follows one buggy rule with random noise. The benchmark shows the algorithm does what it was designed to do and how it behaves as noise rises. It is not evidence about real children.

**When the student's misconception is in the library**

| Student noise | Named correctly | Named wrongly | Abstained | Mean questions |
|---|---|---|---|---|
| none | 100% | 0% | 0% | 6.0 |
| low (5% slips) | 97.5% | 0.8% | 1.7% | 6.8 |
| medium (10% slips) | 93.1% | 0.9% | 6.0% | 7.8 |
| high (20% slips) | 66.6% | 1.8% | 31.6% | 10.2 |

As answers get noisier the engine abstains more; it does not guess more. Students with no misconception were falsely given one in 0% to 0.2% of sessions at every noise level.

**Does choosing the questions matter?** At medium noise, with no early stopping, the engine's top hypothesis was the true one after 4 questions in 90.4% of sessions. With questions picked at random the same engine was at 72.4% after 4 and needed 10 questions to pass 90%.

**When the misconception is one it has never seen** (each bug hidden from the library in turn, low noise): it abstained in 96.4% of sessions, confidently named a different bug in 2.7%, and declared mastery in 0.8%.

**Sealed predictions that came true:** 100% with no noise, 92.3% low, 84.6% medium, 69.5% high.

**Rule synthesis** is evaluated separately by `npm run eval:synthesis` (needs a model key): for each library bug, hide it, collect a simulated student's answers, ask the model for candidates, and count how often an accepted candidate reproduces the hidden bug's answers on unseen items. The result is in `eval/SYNTHESIS.md`, with the model, the date and how it was called. With slips on 10% of answers the same test recovered 18 of 20 (`eval/synthesis-slips/SYNTHESIS.md`), against 19 of 20 without slips. An earlier version recovered 7 of 22 with slips; see step 6 of `engine-design-notes.md`.

## 4. Pedagogical safeguards

- **No answers handed over.** During a check the student gets no right-or-wrong feedback. In repair the student sees why their rule fails and the correct idea, then works new questions alone. No screen shows a worked solution to a question the student has yet to answer.
- **Describe the rule, not the child.** Results say "is using this rule on these questions", never "is weak at" or a score. The repair result is "repaired for now", never "cured", and suggests checking again in a few days.
- **Slips are not misconceptions.** A single wrong answer is re-tested on the same question type before anything is concluded.
- **The teacher decides.** Every diagnosis comes with its evidence table. Groups and activities are suggestions. New, synthesised patterns are labelled as unreviewed.
- **Conceptual change, not re-explaining.** The repair sequence (mirror, conflict, idea, re-test) follows the refutation approach from the misconception literature: a learner has to see their own idea fail before a new one sticks.

## 5. Privacy

- No accounts, no server-side storage, no analytics on student activity.
- Records live in the browser's `localStorage` and can be cleared in one action.
- Student labels are free text; the UI asks for initials or roll numbers.
- A synthesis request contains question ids and answers only. A scan request contains one image, used for one model call and not stored or logged by our server. The image is processed by the model provider under its own terms; the scan page says so before the first upload, and manual entry is always offered.
- Demo students are simulated.

## 6. Known limits (show these in the app)

1. **Not tested with real students.** All accuracy figures are from simulation.
2. **One misconception at a time.** The engine names at most one rule. When a simulated student held two rules from the same skill, with no slips, it named one of them 60.3% of the time and did not mention the other. In 39.7% it named no rule.
3. **Five skills, 25 rules.** Real children make errors outside this library. The engine is built to say so, and it does in most simulated cases, but 2.7% of unknown misconceptions were confidently mislabelled as a known one.
4. **Noisy answering weakens it.** At 20% random slips about a third of sessions end without a diagnosis.
5. **Final answers only.** It does not read working-out, so two rules that always give the same final answers cannot be told apart.
6. **Synthesised rules are unreviewed.** A rule that reproduces a child's answers is a good description of the pattern, not proof of what the child is thinking.
7. **Handwriting can be misread.** The teacher must confirm every answer the reader was unsure of, and can correct any other.
8. **Interventions are short texts, not a curriculum,** and were written for this project; a teacher should review them before classroom use.
9. **English only** in this version.
10. **Arithmetic conventions vary.** Decimal commas, different long-subtraction layouts and local mnemonics (BODMAS, PEMDAS) are not all covered.

## 7. Fairness

- The engine sees only answers. It has no demographic inputs and no free-text from students.
- Risk: the library reflects error patterns documented mostly in English-language research. Children taught other written methods may be over-reported as "unmodeled". That outcome is safe (it prompts teacher attention) but less useful. Adding packs with local teachers is the remedy.
- Risk: a label can stick to a child. The app stores no labels beyond the device and words results as temporary.

## 8. Misuse

- The tool could be used to rank or stream children. It gives no scores or rankings, and the class view groups by what to teach, not by ability.
- The rule sandbox is a place where untrusted code runs. It is restricted to an allowlisted subset of JavaScript with a time limit and no access to anything but arithmetic helpers.

## 9. How this project was built (disclosure)

The project was designed and built with heavy use of Claude (Claude Code for implementation). The misconception library cites a published source for 21 of its 25 rules; the other four are marked as common classroom errors without one.
