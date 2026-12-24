# Decisions

One line each: what was chosen where the spec left room, and why.

- **Look: a classroom, built around one slate board.** The first design proposed cream paper, a serif and an orange-red accent. That is a common template look, so the visual language is chalk on slate instead (white = structure, orange = the rule under suspicion, yellow = the student's hand).
- **The sealed envelope became a sliding board.** The prediction is written on a rear board and covered by a front one that slides up after the answer. It is the same commitment scheme with a classroom object.
- **Type: Atkinson Hyperlegible for everything, Kalam for handwriting only.** Atkinson is drawn to keep 1, l, 7 and 0 apart.
- **Session state is a pure function of a JSON record.** The engine session is rebuilt from the record on every change, so reload, replay and React strict mode cannot double-count an answer.
- **Worksheets are adjusted after `designWorksheet`.** The engine's sheet separates every pair of rules, but 4 of the 25 rules showed on only one of ten questions, and one matching answer is never enough for a diagnosis. `src/lib/worksheet.ts` swaps questions until every rule shows at least twice. Tested on eight sheets per skill: all 25 rules are diagnosed from each.
- **No Recharts.** The Evidence charts are a few bars and two lines, drawn in SVG and CSS.
- **Gemini is called over plain HTTPS** instead of adding a second SDK.
- **Four citations were removed.** Every `source` in the library was checked against publisher records. Three fraction rules and one brackets rule cited papers that do not describe those errors; they now say so. Only these labels changed in `src/engine`; no rule or number did.
- **Asha's seed was chosen for a readable first reveal.** Seed 90 makes the first sealed question 1/2 + 1/3. The seed only changes which numbers appear; the benchmark, not this demo, is the evidence that the engine works.
- **On paper, two unexplained wrong answers are never called "secure".** A sheet cannot ask again, so only a single wrong answer may pass as a slip. The benchmark now covers paper too, and it is clearly weaker than a live check.
- **`/api/explain` only accepts rules this server signed.** Otherwise anyone could send it their own text and use the deployment's model calls as a free chatbot. The signing key is derived from the provider key, so there is nothing extra to configure.
- **The live site is a static copy on GitHub Pages.** Everything but the three model features runs in the browser, so nothing else is lost. The same code builds the server version, with its API routes and security headers.
