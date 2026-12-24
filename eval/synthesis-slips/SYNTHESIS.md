# Finding a rule that is missing from the library

Simulated students, not real children. Run on 2026-12-24 with claude-sonnet-5-6 via Claude Code subagents, effort "not set", seed 7. One run, not repeated.

**7 of 22 hidden rules recovered**, from the 22 sessions (of 25) that ended with the engine saying it could not explain the errors.

For each library rule, the rule is hidden and a simulated student follows it with a random wrong answer on 10% of questions until the engine stops. When the engine says "unmodeled", the language model proposes up to five rules and each is run against the answers. "Recovered" means that the first accepted rule, which is the one the app uses, gives the same answer as the hidden rule on at least 90% of the pool questions the student had not seen.

| Outcome | Rules |
|---|---|
| Engine said "unmodeled", so the model was asked | 22 |
| A rule was accepted on the answers seen | 8 |
| The accepted rule matched the hidden one on unseen questions | 7 |
| The model call failed (counted as not recovered) | 0 |
| Session ended another way, so the model was not asked | 3 |

| Skill | Hidden rule | Session ended | Questions | Tested | First accepted rule | Same answer, unseen questions | Same answer, where the hidden rule errs | Recovered |
|---|---|---|---|---|---|---|---|---|
| fractions | Adds tops and adds bottoms | unmodeled | 4 | 0 | none |  |  | no |
| fractions | Adds tops, keeps the bigger bottom | unmodeled | 5 | 1 | Adds tops, keeps the bigger bottom | 75/75 | 59/59 | yes |
| fractions | Adds tops, keeps the first bottom | unmodeled | 11 | 1 | Scales both tops by the first factor | 69/69 | 55/55 | yes |
| fractions | Multiplies bottoms but does not convert tops | unmodeled | 5 | 1 | Multiplies bottoms but never converts tops | 75/75 | 57/57 | yes |
| fractions | Uses the lowest common bottom but keeps the tops | unmodeled | 5 | 1 | Common denominator, numerators left unchanged | 75/75 | 58/58 | yes |
| fractions | Multiplies across instead of adding | unmodeled | 4 | 0 | none |  |  | no |
| decimals | Longer decimal is larger | inconclusive | 16 |  |  |  |  | not asked |
| decimals | Shorter decimal is larger | inconclusive | 16 |  |  |  |  | not asked |
| decimals | Ignores zeros after the point | inconclusive | 16 |  |  |  |  | not asked |
| decimals | Bigger digits mean a smaller decimal | unmodeled | 8 | 0 | none |  |  | no |
| subtraction | Takes the smaller digit from the larger | unmodeled | 6 | 1 | Takes the smaller digit from the larger | 74/74 | 64/64 | yes |
| subtraction | Borrows but forgets to take one away | unmodeled | 4 | 0 | none |  |  | no |
| subtraction | Skips over zeros when borrowing | unmodeled | 7 | 1 | none |  |  | no |
| subtraction | Zero take away N is N | unmodeled | 13 | 1 | Zero on top: writes the bottom digit | 67/67 | 25/25 | yes |
| subtraction | Zero take away N is zero | unmodeled | 4 | 0 | none |  |  | no |
| integers | Ignores the double negative | unmodeled | 9 | 1 | none |  |  | no |
| integers | Adds the sizes, keeps the sign of the bigger number | unmodeled | 9 | 0 | none |  |  | no |
| integers | Two negatives make a positive (when adding) | unmodeled | 10 | 0 | none |  |  | no |
| integers | Always takes the smaller from the larger | unmodeled | 10 | 0 | none |  |  | no |
| integers | Detaches the leading minus sign | unmodeled | 10 | 0 | none |  |  | no |
| order | Works strictly left to right | unmodeled | 16 | 1 | Works strictly left to right | 64/64 | 38/38 | yes |
| order | Does all addition before any subtraction | unmodeled | 10 | 1 | none |  |  | no |
| order | Does all multiplication before any division | unmodeled | 12 | 1 | none |  |  | no |
| order | Does addition and subtraction before multiplication | unmodeled | 12 | 2 | Add/subtract first, swapping signs in pure chains | 61/68 | 45/45 | no |
| order | Ignores the brackets | unmodeled | 12 | 2 | none |  |  | no |

What this does not show: most of these 25 rules are published error patterns that a language model has probably read about. Real students are messier, and a truly new pattern may be harder to find.
