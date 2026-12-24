# Finding a rule that is missing from the library

Simulated students, not real children. Run on 2026-12-24 with claude-sonnet-5-6 via Claude Code subagents, effort "not set", seed 7. One run, not repeated.

**18 of 20 hidden rules recovered**, from the 20 sessions (of 25) that ended with the engine saying it could not explain the errors.

For each library rule, the rule is hidden and a simulated student follows it without any slips until the engine stops. When the engine says "unmodeled", the language model proposes up to five rules and each is run against the answers. "Recovered" means that the first accepted rule, which is the one the app uses, gives the same answer as the hidden rule on at least 90% of the pool questions the student had not seen.

| Outcome | Rules |
|---|---|
| Engine said "unmodeled", so the model was asked | 20 |
| A rule was accepted on the answers seen | 20 |
| The accepted rule matched the hidden one on unseen questions | 18 |
| The model call failed (counted as not recovered) | 0 |
| Session ended another way, so the model was not asked | 5 |

| Skill | Hidden rule | Session ended | Questions | Tested | First accepted rule | Same answer, unseen questions | Same answer, where the hidden rule errs | Recovered |
|---|---|---|---|---|---|---|---|---|
| fractions | Adds tops and adds bottoms | unmodeled | 4 | 1 | Adds tops and adds bottoms | 72/76 | 64/68 | yes |
| fractions | Adds tops, keeps the bigger bottom | unmodeled | 5 | 1 | Uses bigger bottom number, keeps tops unchanged | 75/75 | 59/59 | yes |
| fractions | Adds tops, keeps the first bottom | unmodeled | 11 | 1 | Keeps the first fraction's denominator | 69/69 | 55/55 | yes |
| fractions | Multiplies bottoms but does not convert tops | unmodeled | 5 | 1 | Multiplies bottoms but leaves tops unchanged | 59/75 | 57/57 | no |
| fractions | Uses the lowest common bottom but keeps the tops | unmodeled | 5 | 1 | Finds common denominator but keeps original numerators | 75/75 | 58/58 | yes |
| fractions | Multiplies across instead of adding | unmodeled | 4 | 1 | Multiplies instead of adding fractions | 76/76 | 37/37 | yes |
| decimals | Longer decimal is larger | inconclusive | 16 |  |  |  |  | not asked |
| decimals | Shorter decimal is larger | inconclusive | 16 |  |  |  |  | not asked |
| decimals | Ignores zeros after the point | inconclusive | 16 |  |  |  |  | not asked |
| decimals | Bigger digits mean a smaller decimal | unmodeled | 11 | 2 | Smaller number after the point is larger | 69/69 | 59/59 | yes |
| subtraction | Takes the smaller digit from the larger | unmodeled | 6 | 1 | Takes smaller digit from larger | 74/74 | 63/63 | yes |
| subtraction | Borrows but forgets to take one away | unmodeled | 4 | 1 | Borrows ten but never pays it back | 76/76 | 64/64 | yes |
| subtraction | Skips over zeros when borrowing | unmodeled | 6 | 1 | Borrows past zeros without changing them to nines | 71/74 | 13/16 | yes |
| subtraction | Zero take away N is N | unmodeled | 13 | 1 | Zero minus a digit gives that digit | 67/67 | 25/25 | yes |
| subtraction | Zero take away N is zero | unmodeled | 4 | 1 | Writes 0 when the top digit is 0 | 63/76 | 24/29 | no |
| integers | Ignores the double negative | unmodeled | 8 | 1 | Ignores the second minus when subtracting negatives | 72/72 | 22/22 | yes |
| integers | Adds the sizes, keeps the sign of the bigger number | unmodeled | 8 | 1 | Adds sizes, keeps sign of bigger one | 72/72 | 18/18 | yes |
| integers | Two negatives make a positive (when adding) | unmodeled | 9 | 1 | Two negatives added make a positive | 71/71 | 9/9 | yes |
| integers | Always takes the smaller from the larger | unmodeled | 9 | 1 | Swaps to take smaller from bigger | 71/71 | 7/7 | yes |
| integers | Detaches the leading minus sign | unmodeled | 9 | 2 | Turns negative minus positive into adding | 71/71 | 9/9 | yes |
| order | Works strictly left to right | diagnosed | 9 |  |  |  |  | not asked |
| order | Does all addition before any subtraction | unmodeled | 9 | 1 | Does all addition before any subtraction | 71/71 | 14/14 | yes |
| order | Does all multiplication before any division | unmodeled | 11 | 2 | Does all multiplication before division | 69/69 | 6/6 | yes |
| order | Does addition and subtraction before multiplication | diagnosed | 8 |  |  |  |  | not asked |
| order | Ignores the brackets | unmodeled | 11 | 2 | Ignores the brackets | 69/69 | 6/6 | yes |

What this does not show: most of these 25 rules are published error patterns that a language model has probably read about, and the students make no slips. Real students are messier, and a truly new pattern may be harder to find.
