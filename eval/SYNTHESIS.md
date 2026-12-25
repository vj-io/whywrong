# Finding a rule that is missing from the library

Simulated students, not real children. Run on 2026-12-25 with claude-sonnet-5-6 via Claude Code subagents, effort "not set", seed 7. One run, not repeated.

**19 of 20 hidden rules recovered**, from the 20 sessions (of 25) that ended with the engine saying it could not explain the errors.

For each library rule, the rule is hidden and a simulated student follows it without any slips until the engine stops. When the engine says "unmodeled", the language model proposes up to five rules and each is run against the answers. "Recovered" means that the first accepted rule, which is the one the app uses, gives the same answer as the hidden rule on at least 90% of the pool questions the student had not seen.

| Outcome | Rules |
|---|---|
| Engine said "unmodeled", so the model was asked | 20 |
| A rule was accepted on the answers seen | 20 |
| The accepted rule matched the hidden one on unseen questions | 19 |
| The model call failed (counted as not recovered) | 0 |
| Session ended another way, so the model was not asked | 5 |

| Skill | Hidden rule | Session ended | Questions | Tested | First accepted rule | Same answer, unseen questions | Same answer, where the hidden rule errs | Recovered |
|---|---|---|---|---|---|---|---|---|
| fractions | Adds tops and adds bottoms | unmodeled | 4 | 1 | Adds tops and adds bottoms | 72/76 | 64/68 | yes |
| fractions | Adds tops, keeps the bigger bottom | unmodeled | 7 | 1 | Keeps larger denominator, leaves tops unchanged | 73/73 | 57/57 | yes |
| fractions | Adds tops, keeps the first bottom | unmodeled | 11 | 1 | Combines tops, keeps the first bottom | 69/69 | 55/55 | yes |
| fractions | Multiplies bottoms but does not convert tops | unmodeled | 13 | 1 | Common denominator, but numerators not converted | 67/67 | 51/51 | yes |
| fractions | Uses the lowest common bottom but keeps the tops | unmodeled | 7 | 1 | Common denominator, numerators not converted | 73/73 | 56/56 | yes |
| fractions | Multiplies across instead of adding | unmodeled | 5 | 1 | Multiplies straight across when adding | 75/75 | 36/36 | yes |
| decimals | Longer decimal is larger | inconclusive | 16 |  |  |  |  | not asked |
| decimals | Shorter decimal is larger | inconclusive | 16 |  |  |  |  | not asked |
| decimals | Ignores zeros after the point | inconclusive | 16 |  |  |  |  | not asked |
| decimals | Bigger digits mean a smaller decimal | unmodeled | 11 | 2 | Smaller number after the point is larger | 69/69 | 59/59 | yes |
| subtraction | Takes the smaller digit from the larger | unmodeled | 7 | 1 | Subtracts smaller digit from larger in each column | 73/73 | 62/62 | yes |
| subtraction | Borrows but forgets to take one away | unmodeled | 4 | 1 | Borrows ten but never reduces next column | 76/76 | 64/64 | yes |
| subtraction | Skips over zeros when borrowing | unmodeled | 9 | 1 | Borrows past zeros without changing them | 68/71 | 12/15 | yes |
| subtraction | Zero take away N is N | unmodeled | 13 | 2 | Zero on top: writes the bottom digit | 67/67 | 25/25 | yes |
| subtraction | Zero take away N is zero | unmodeled | 4 | 2 | Zero on top gives zero, no borrowing | 61/76 | 24/29 | no |
| integers | Ignores the double negative | unmodeled | 9 | 1 | Ignores the negative sign when subtracting | 71/71 | 21/21 | yes |
| integers | Adds the sizes, keeps the sign of the bigger number | unmodeled | 9 | 1 | Adds sizes when signs differ | 71/71 | 17/17 | yes |
| integers | Two negatives make a positive (when adding) | unmodeled | 10 | 2 | Two negative numbers always give positive answer | 67/70 | 8/8 | yes |
| integers | Always takes the smaller from the larger | unmodeled | 10 | 1 | Swaps to subtract smaller from larger | 70/70 | 6/6 | yes |
| integers | Detaches the leading minus sign | unmodeled | 10 | 2 | Negative minus positive becomes adding | 70/70 | 8/8 | yes |
| order | Works strictly left to right | diagnosed | 9 |  |  |  |  | not asked |
| order | Does all addition before any subtraction | unmodeled | 10 | 1 | Does all addition before any subtraction | 70/70 | 13/13 | yes |
| order | Does all multiplication before any division | unmodeled | 12 | 2 | Does all multiplication before any division | 68/68 | 5/5 | yes |
| order | Does addition and subtraction before multiplication | diagnosed | 8 |  |  |  |  | not asked |
| order | Ignores the brackets | unmodeled | 12 | 1 | Ignores brackets, still multiplies first | 68/68 | 5/5 | yes |

What this does not show: most of these 25 rules are published error patterns that a language model has probably read about, and the students make no slips. Real students are messier, and a truly new pattern may be harder to find.
