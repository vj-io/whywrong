# WhyWrong

**It predicts a student's next wrong answer, proves it, then helps fix the idea behind it.**

![The sealed prediction, opened: it matches what the student wrote](public/readme/reveal.png)

A child who writes 1/2 + 1/3 = 2/5 is not being careless. She is following a rule (add the tops, add the bottoms) and following it perfectly. A red cross does not tell her that. WhyWrong finds the rule.

**Live:** https://vj-io.github.io/whywrong/ (no login). Press **Watch it diagnose a demo student**, or pick *Fractions* and answer the way that student would: for 1/2 + 1/3, type 2/5.

## What it does

1. **Asks a few questions**, each chosen to separate the possible explanations fastest.
2. **Seals a prediction.** Once it suspects a rule, it commits (SHA-256) to the exact wrong answer it expects *before* the student answers. Then the board slides up.
3. **Diagnoses only when it has earned it.** In a live check a prediction has to come true, the error has to show on four question types (or on every type the rule affects, if there are fewer), and the student has to get right the questions the rule says they should. Otherwise it says it is not sure.
4. **Helps repair the idea.** The student sees their own rule, a case where it clearly breaks, the right idea in a few sentences, and new questions to try alone.
5. **Handles rules it has never seen.** A language model proposes candidate rules as code. Each one is run against the student's real answers, and an accepted rule must still predict new ones. **The model proposes; executed code decides.**
6. **Works on paper.** It prints a ten-question worksheet on which every rule in the library leaves a different pattern of answers. Type the answers in, or photograph the sheet and confirm what was read. The class page then groups students by what they need next.

## Does it work?

About 50,000 **simulated** sessions, reproducible with `npm run eval`. Each simulated student follows one rule with random noise. **It has not been tested with real children.**

| | Result |
|---|---|
| Misconception in the library, 10% random slips | named correctly 93.1%, named wrongly 0.9%, abstained 6.0%, in 7.8 questions on average |
| No random slips | named correctly 100%, in 6.0 questions |
| Top guess right after 4 questions | 90.4% with chosen questions, 72.4% with random ones |
| Misconception hidden from the library | abstained 96.4%, named a wrong one 2.7%, missed it 0.8% |
| Students with no misconception wrongly given one | 0% to 0.2% |
| Sealed predictions that came true, 10% slips | 84.6% |
| On paper (ten fixed questions), 10% slips | named correctly 65.6%, named wrongly 0.4%, the rest "needs a closer look" |
| Rule hidden from the library, then rediscovered by a language model, no slips | 19 of 20 |
| The same, 10% random slips | 18 of 20 |

The last two rows are one run each with `claude-sonnet-5-6` through Claude Code. An earlier version recovered 7 of 22 with slips, on different simulated students. It asked for a rule after three unexplained answers, so one slip could sink the right rule; it now waits for four, and the prompt says that children slip ([how we checked](docs/engine-design-notes.md#step-6-room-for-one-slip), [results with slips](eval/synthesis-slips/SYNTHESIS.md)). The model's replies are saved, so `npm run eval:synthesis -- --replies eval/synthesis-replies --via "Claude Code subagents" --model claude-sonnet-5-6` scores them again: [eval/SYNTHESIS.md](eval/SYNTHESIS.md).

Every table: [eval/RESULTS.md](eval/RESULTS.md).

## Run it

Needs Node 22.18 or later.

```bash
npm install
npm run dev          # http://localhost:3000
```

Everything except three model features works with **no API key**: the check, sealed predictions, repair, printed worksheets, typed entry and the class page. To turn on rule synthesis, photo reading and wording for new rules, copy `.env.example` to `.env.local` and add an Anthropic or Gemini key. The live site is a static copy on GitHub Pages with no server, so these three are off there; the third demo student, Zoya, replays a recorded run.

```bash
npm test                 # engine and app tests
PW_CHANNEL=chrome npm run test:e2e   # browser tests, desktop and phone
npm run eval             # the benchmark, one to two minutes
npm run build:pages       # the static copy on GitHub Pages, into out/
npm run demo -- fractions frac.add_across 7   # one session as a transcript
```

## How it is built

| Part | What it is |
|---|---|
| Student model | 25 misconceptions written as executable procedures, in five skills |
| Inference | Bayesian updating over "no misconception", every rule, and "something not in the library" |
| Choosing questions | Expected information gain, then staged tests: predictions, new question types, controls |
| Rule synthesis | Claude (or Gemini) writes a rule; `acorn` parses it, an allowlist checks it, and a separate, time-limited context runs it on the server. The browser never runs model-written code; it uses a table of answers |
| App | Next.js. No database, no accounts; records stay in the browser |

More: [architecture](docs/04-architecture.md), [the maths](docs/05-system-design.md), [AI and responsible use](docs/06-ai-and-responsible-ai.md), [why the engine is this strict](docs/engine-design-notes.md), [decisions](DECISIONS.md).

## Limits

- Tested on simulated students only.
- It names at most one misconception. When a simulated student held two rules from the same skill, with no slips, it named one of them 60.3% of the time and did not mention the other. In 39.7% it named no rule.
- Final answers only, five skills, English only.
- When 20% of answers are random slips, about a third of sessions end without a diagnosis.
- 21 of the 25 rules cite a published source. Four are common classroom errors we could not match to one, and the app says so.
- A synthesised rule describes a pattern of answers. It is labelled as not reviewed by a teacher.
- The repair texts were written for this project and need a teacher's review before classroom use.
- A photo is sent to the model provider to be read; WhyWrong does not store it. Typing the answers in is always possible. Photo reading has not been tested on a real photographed worksheet.

## How this was made

Built for SLAY HACKS 2026 with heavy use of Claude: Claude Code wrote most of the code, tests and texts, under human direction. External services: GitHub Pages for hosting, and the Anthropic or Gemini API, only if you add a key.

MIT licence.
