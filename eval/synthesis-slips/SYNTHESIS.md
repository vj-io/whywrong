# Finding a rule that is missing from the library

Simulated students, not real children. Run on 2026-12-25 with claude-sonnet-5-6 via Claude Code subagents, effort "not set", seed 11. One run, not repeated.

**18 of 20 hidden rules recovered**, from the 20 sessions (of 25) that ended with the engine saying it could not explain the errors.

For each library rule, the rule is hidden and a simulated student follows it with a random wrong answer on 10% of questions until the engine stops. When the engine says "unmodeled", the language model proposes up to five rules and each is run against the answers. "Recovered" means that the first accepted rule, which is the one the app uses, gives the same answer as the hidden rule on at least 90% of the pool questions the student had not seen.

| Outcome | Rules |
|---|---|
| Engine said "unmodeled", so the model was asked | 20 |
| A rule was accepted on the answers seen | 20 |
| The accepted rule matched the hidden one on unseen questions | 18 |
| The model call failed (counted as not recovered) | 0 |
| Session ended another way, so the model was not asked | 5 |

| Skill | Hidden rule | Session ended | Questions | Tested | First accepted rule | Same answer, unseen questions | Same answer, where the hidden rule errs | Recovered |
|---|---|---|---|---|---|---|---|---|
| fractions | Adds tops and adds bottoms | unmodeled | 4 | 1 | Adds tops and adds bottoms | 69/76 | 61/68 | yes |
| fractions | Adds tops, keeps the bigger bottom | diagnosed | 7 |  |  |  |  | not asked |
| fractions | Adds tops, keeps the first bottom | diagnosed | 7 |  |  |  |  | not asked |
| fractions | Multiplies bottoms but does not convert tops | unmodeled | 11 | 1 | Multiplies bottoms but doesn't convert tops | 69/69 | 54/54 | yes |
| fractions | Uses the lowest common bottom but keeps the tops | unmodeled | 11 | 1 | Finds common denominator but keeps old numerators | 69/69 | 52/52 | yes |
| fractions | Multiplies across instead of adding | unmodeled | 8 | 1 | Multiplies the fractions instead of adding | 72/72 | 35/35 | yes |
| decimals | Longer decimal is larger | inconclusive | 16 |  |  |  |  | not asked |
| decimals | Shorter decimal is larger | inconclusive | 16 |  |  |  |  | not asked |
| decimals | Ignores zeros after the point | inconclusive | 16 |  |  |  |  | not asked |
| decimals | Bigger digits mean a smaller decimal | unmodeled | 7 | 3 | Smallest digits-after-point number is largest | 73/73 | 62/62 | yes |
| subtraction | Takes the smaller digit from the larger | unmodeled | 7 | 1 | Takes smaller digit from larger in every column | 73/73 | 63/63 | yes |
| subtraction | Borrows but forgets to take one away | unmodeled | 4 | 1 | Borrows ten but never reduces next column | 76/76 | 66/66 | yes |
| subtraction | Skips over zeros when borrowing | unmodeled | 9 | 1 | Borrows past zero, leaving it unchanged | 69/71 | 13/15 | yes |
| subtraction | Zero take away N is N | unmodeled | 16 | 1 | Writes the bottom digit under a zero | 64/64 | 25/25 | yes |
| subtraction | Zero take away N is zero | unmodeled | 4 | 2 | Writes 0 when the top digit is zero | 66/76 | 28/28 | no |
| integers | Ignores the double negative | unmodeled | 9 | 2 | Subtracting a negative still takes away | 71/71 | 19/19 | yes |
| integers | Adds the sizes, keeps the sign of the bigger number | unmodeled | 9 | 1 | Different signs: adds sizes, keeps bigger's sign | 71/71 | 23/23 | yes |
| integers | Two negatives make a positive (when adding) | unmodeled | 10 | 1 | Two negatives added make a positive | 70/70 | 4/4 | yes |
| integers | Always takes the smaller from the larger | unmodeled | 10 | 1 | Swaps to take smaller number from larger | 70/70 | 7/7 | yes |
| integers | Detaches the leading minus sign | unmodeled | 10 | 2 | Negative start turns minus into plus | 59/70 | 7/7 | no |
| order | Works strictly left to right | unmodeled | 16 | 1 | Works strictly left to right | 64/64 | 36/36 | yes |
| order | Does all addition before any subtraction | unmodeled | 10 | 2 | Does all addition before any subtraction | 70/70 | 13/13 | yes |
| order | Does all multiplication before any division | unmodeled | 12 | 2 | Always multiplies before dividing | 68/68 | 5/5 | yes |
| order | Does addition and subtraction before multiplication | unmodeled | 9 | 1 | Does adding and subtracting before times and divide | 71/71 | 46/46 | yes |
| order | Ignores the brackets | unmodeled | 12 | 1 | Ignores the brackets | 68/68 | 5/5 | yes |

What this does not show: most of these 25 rules are published error patterns that a language model has probably read about. Real students are messier, and a truly new pattern may be harder to find.
