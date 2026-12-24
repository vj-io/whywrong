# 04 · Technical architecture

## 1. Shape of the system

WhyWrong is one web app. The diagnostic engine is plain TypeScript with no dependencies and runs in the browser. Three small server routes exist only to call a language model: to propose new rules, to read a photographed worksheet, and (optionally) to personalise wording. There is no database.

```mermaid
flowchart TB
  subgraph Browser["Browser: student or teacher device"]
    UI["Next.js UI<br/>check, repair, class, evidence"]
    ENG["Diagnostic engine<br/>packs, inference, session"]
    STORE[("localStorage<br/>session records")]
    UI <--> ENG
    UI <--> STORE
  end
  subgraph Server["Server routes: used only for model calls"]
    SYN["/api/synthesize<br/>propose and verify rules"]
    SCAN["/api/scan<br/>read a worksheet photo"]
    EXP["/api/explain<br/>word a new rule"]
    BOX["Rule sandbox<br/>syntax allowlist, time limit"]
    SYN <--> BOX
  end
  LLM["Language model API<br/>Claude by default, Gemini as alternate"]
  UI <-->|"answers in, prediction tables out"| SYN
  UI -->|"photo"| SCAN
  UI -->|"rule and evidence"| EXP
  SYN --> LLM
  SCAN --> LLM
  EXP --> LLM
```

Three properties follow from this shape:

1. **The demo cannot fail on a network or key problem.** Diagnosis of the 25 library misconceptions, the sealed predictions, the repair flow, manual worksheet entry and the class view all run locally.
2. **Untrusted code never runs in the browser.** A synthesised rule is executed once, on the server, against the session's whole item pool. The browser works from a lookup table of predictions. It keeps the rule's text, signed by the server, only to send it back when the repair text is written, and never runs it.
3. **Student data stays on the device.** The server sees an anonymous list of question ids and answers, or an image, for the length of one request.

## 2. Technology choices

| Layer | Choice | Reason |
|---|---|---|
| Framework | Next.js (current stable, App Router), TypeScript, React | One repo for UI and API routes; Claude Code is fluent in it |
| Styling | Tailwind CSS and plain components | Fast to build, consistent, accessible defaults |
| Charts | Hand-drawn SVG and CSS | A few bars and two lines do not need a chart library |
| Engine | `src/engine/**`, dependency-free TypeScript | Already written and tested; zero dependencies; identical in browser, server and tests |
| Tests | Vitest for the app; the engine's own tests also run under `node --test` | Vitest understands TypeScript and path aliases |
| Model access | `@anthropic-ai/sdk` on the server, behind `src/server/llm.ts`; Gemini over plain HTTPS as the alternate provider | A provider-neutral function `callModel({system, user, images?, schema})` keeps routes simple and lets either key work |
| Rule sandbox | `acorn` to parse, an allowlist walk, then `node:vm` with a 50 ms timeout | Pure JavaScript, nothing native to break on serverless |
| Hashing | Web Crypto `crypto.subtle.digest('SHA-256')` | Built into every browser; used for sealed predictions |
| Storage | `localStorage` under one versioned key | No backend; easy to clear; fits the privacy story |
| Hosting | GitHub Pages for the live site: a static copy without the API routes. Any Node host for the version with AI features | Free, fast, HTTPS. Pages cannot send response headers, so the content policy is in a meta tag there and the other security headers apply only to the server version |

Do not pin exact version numbers from this document. Use the current stable release of each package and check model ids against https://docs.claude.com before coding the model layer.

## 3. Repository layout

```
src/engine/       the diagnostic engine: rules, inference, question choice, stopping, 15 tests
src/lib/          session records, sealed-prediction hashes, worksheets, browser storage
src/server/       model calls, the rule sandbox, rate limits, prompts
src/components/   screens, grouped by page
src/app/          routes: /, /check, /repair, /worksheet, /scan, /class, /evidence, /api/*
src/content/      repair texts, benchmark results, demo students
eval/             the benchmark, the rule-synthesis test and their results
e2e/              browser tests
data/             the misconception catalogue and a small simulated dataset
```

## 4. Runtime flows

### Live check

```mermaid
sequenceDiagram
  participant S as Student
  participant UI as UI
  participant E as Engine (browser)
  S->>UI: choose skill
  UI->>E: createSession(pack, seed)
  loop until status is no longer probing
    UI->>E: nextItem()
    E-->>UI: item, purpose, sealed prediction (if a bug is suspected)
    UI->>UI: show hash(prediction + nonce) on the teacher's desk
    S->>UI: answer
    UI->>E: submit(step, answer)
    UI->>UI: reveal prediction, mark hit or miss
  end
  UI->>E: status(), ranked(), evidenceFor()
  E-->>UI: diagnosed, mastery, unmodeled or inconclusive
  UI->>S: result, then repair flow
```

### Rule synthesis (only when the result is "unmodeled" and a key is configured)

```mermaid
sequenceDiagram
  participant UI as UI
  participant API as /api/synthesize
  participant M as Language model
  participant B as Sandbox
  UI->>API: packId, seed, poolSize, log of (itemId, answer)
  API->>API: regenerate pool, rebuild the items and correct answers
  API->>M: skill description, item schema, helpers, the student's answers
  M-->>API: up to 5 candidate rules as short functions
  loop each candidate
    API->>B: parse, check against allowlist
    B-->>API: reject, or run on logged items
    API->>API: scoreCandidate gives reproduced, contradicted, accepted
    API->>B: if accepted, run on the whole pool
  end
  API-->>UI: candidates with fit scores and prediction tables
  UI->>UI: addSynthesizedBug(tableBug), continue the check with sealed predictions
```

### Paper worksheet

```mermaid
sequenceDiagram
  participant T as Teacher
  participant UI as UI
  participant API as /api/scan
  participant M as Vision model
  participant E as Engine (browser)
  T->>UI: choose skill
  UI->>E: designWorksheet(pack, 10)
  UI->>T: printable sheet with code
  T->>UI: photo of a completed sheet
  UI->>API: image + the 10 prompts
  API->>M: transcribe what is written, do not correct it
  M-->>API: answer and confidence per question
  API-->>UI: answers
  UI->>T: editable grid, unsure cells highlighted
  T->>UI: confirm
  UI->>E: diagnoseBatch(pack, responses)
  E-->>UI: outcome per student
  UI->>T: class view
```

## 5. Environment variables

| Name | Required | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | No | Enables rule synthesis, photo scan and personalised wording through Claude |
| `GEMINI_API_KEY` | No | Alternate provider if no Anthropic key is set |
| `LLM_MODEL_SMART` | No | Model for synthesis and scan. Default: the current Claude Sonnet model id |
| `LLM_MODEL_FAST` | No | Model for wording. Default: the current Claude Haiku model id |
| `LLM_DAILY_CALL_CAP` | No | Hard cap on model calls per day across all users. Default 400 |
| `LLM_PER_IP_CAP` | No | Calls per IP per 10 minutes. Default 20 |

With no key set, `/api/health` returns `{ "llm": "none" }` and the UI hides or replaces the three model features with their fallbacks. Also set a monthly spending limit in the provider's console.

## 6. Security and privacy

| Concern | Measure |
|---|---|
| Model-written code | Parsed with `acorn`; only an allowlist of syntax and identifiers passes (see `05-system-design.md §7`); executed in `vm` with a fresh null-prototype context holding only frozen helpers; 50 ms timeout per call; output must parse as a number. Never sent to the browser as code. |
| Prompt injection through student answers or a photographed sheet | Answers are passed to the model as data inside a delimited block. Model output for synthesis is only ever executed inside the sandbox and scored against facts. Scan output must be a number or "unreadable" per question; anything else is dropped. |
| API key abuse | Keys only on the server. Per-IP and daily caps. Request size limits (image at most 4 MB, log at most 40 answers). |
| Student data | No accounts. Records stay in `localStorage`. Requests carry no names. Images are not written to disk or logs. A "Clear all data" button. |
| Secrets in the repo | `.env.local` is git-ignored; `.env.example` has names only. |

## 7. Performance

- Engine step (belief update plus scoring 80 candidate items): a few milliseconds on a phone. The full benchmark of roughly 50,000 simulated sessions runs in about 70 seconds on two CPU cores.
- Synthesis: one model call of a few seconds plus under 100 ms of execution.
- Scan: one vision call per sheet.
- First load: keep the landing page free of model code; the charts are server-rendered.

## 8. Decisions and the alternatives rejected

| Decision | Alternative | Why not |
|---|---|---|
| Engine in the browser | Engine behind an API | Adds latency, a failure point and a privacy question for no gain |
| No database | Supabase or KV for class data | Accounts and sync are a week of work and a privacy liability; a teacher scanning on one phone needs neither |
| Executable rules as the student model | Ask the model "what would this student answer?" | Recent research shows language models are unreliable at holding a misconception; code is exact and inspectable |
| Model writes JavaScript, verified in a sandbox | A custom JSON rule language | Models write short JavaScript well; an interpreter for a new language is more code and more bugs in a one-day build |
| Server returns prediction tables | Send code to the browser to run in a worker | Keeps all untrusted execution in one place and keeps sessions serialisable |
| Claude by default, Gemini as alternate | One provider | Google AI Studio has a free tier, and either provider can stand in for the other |
| Pre-written interventions for library bugs | Generate every explanation with a model | A wrong explanation shown to a child is the worst failure this product can have. The 25 that matter most are written once, checked against the engine's own procedures, and flagged for teacher review before classroom use |
