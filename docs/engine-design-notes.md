# Engine design notes

How the stopping rules got to where they are. Each step was measured with `eval/run.ts`; the early steps used 20 simulated students per cell and the final one 100, so the early figures are rougher.

## Step 1: posterior threshold only

Stop when the top hypothesis reaches 0.92 and at least two wrong answers match it.

| | Result |
|---|---|
| Closed world, medium noise | named correctly 97.7%, wrongly 1.3%, in 4.5 questions |
| **Open world (true bug hidden)** | **abstained 18.8%, misdiagnosed 41.4%, missed 39.8%** |

Fast and accurate when the answer was in the library, and badly overconfident when it was not. Two causes:

- **Missed.** The engine only asked questions that separated hypotheses it already had. A hidden bug that shows on one question type was never asked about, the student got everything right, and the engine declared mastery.
- **Misdiagnosed.** A hidden bug often agrees with a known one on many questions ("keep the bigger bottom" and "keep the first bottom" agree whenever the first denominator is larger). The engine kept asking where its suspect predicted an error, saw the error, and stopped.

## Step 2: a diagnosis has to be earned

Added: a sealed prediction must come true; the error must be seen on two question types; two control questions must be answered correctly; mastery needs every question type covered and any wrong answer re-tested; stop as "unmodeled" on three unexplained errors.

Open world: abstained 63%, misdiagnosed 24%, missed 13%.

## Step 3: finer question types, consistency, stricter slip checks

- Question types made structural and finer (for example "largest decimal is the shortest, with a zero after the point"), and pools balanced across types.
- New check: of the questions where the rule predicts an error, the student must make it on at least 70%.
- A wrong answer on an otherwise secure type now needs two correct answers on that type to count as a slip; two unexplained errors on one type is a pattern.
- Sensitivity raised to three types.

Open world: abstained 87.8%, misdiagnosed 11.2%, missed 1.0%.

The remaining misdiagnoses were all pairs of look-alike rules (left-to-right against addition-first; reciprocal thinking against shorter-is-larger) that differ on only one or two question types. The engine was choosing its test questions by information gain among the hypotheses it knew, which never led it to the type where the hidden rule would show.

## Step 4: draw the test's question type at random

When testing a suspect, the question type is now drawn at random from the types not yet tried, for both prediction tests and controls, and controls are counted by distinct type. The engine's beliefs still choose the best item within the type.

Sweep at 30 students per cell (closed world at medium noise, open world at low noise):

| Error seen on | Controls on | Named correctly | Mean questions | Unknown: abstained | Unknown: misdiagnosed |
|---|---|---|---|---|---|
| 3 types | 2 types | 92.9% | 6.7 | 84.8% | 14.5% |
| 3 types | 3 types | 91.8% | 7.4 | 90.4% | 8.9% |
| 4 types | 2 types | 92.0% | 7.3 | 92.4% | 6.9% |
| 4 types | 3 types | 90.8% | 8.0 | 96.0% | 3.3% |

Chose 4 and 3.

## Step 5: enough evidence for synthesis

"Unmodeled" could be declared after only two unexplained answers on one question type, which is too few for rule synthesis (a candidate must reproduce at least three). The repeated-type exit now also needs three unexplained answers.

## Step 6: room for one slip

With slips on 10% of answers, the language model recovered 7 of 22 hidden rules. In 10 of the 14 failures where no rule was accepted, the session had stopped at exactly three wrong answers, so one slip left only two that the right rule could reproduce, below the minimum of three.

Two changes, both made before seeing any new model reply:

- `minUnexplained` went from 3 to 4. In 1,000 sessions per setting, known-rule accuracy stayed the same and sessions with an unknown rule took about one more question (9.1 to 10.1 at 5% slips). Five cost 11.4 questions, so we stopped at 4.
- The prompt now states the real acceptance test (at least three wrong answers and 75% of them) and says that a child sometimes slips.

Result: 18 of 20 with slips, on simulated students that had not been used before, and 19 of 20 without. The two changes were tested together, so their separate effects are not known. The earlier run used different students, so 7 of 22 and 18 of 20 are not a matched pair.

A first set of replies for the new version was not used. There, one agent answered several prompts, and a rule hidden in one prompt could be listed by name in another. It scored 20 of 20 without slips, 20 of 20 with slips, and 19 of 22 on the students of the earlier run. The published replies come from agents that each saw four prompts, checked so that none named a rule hidden in another.

## Final (100 students per cell)

See `eval/RESULTS.md`. Closed world, medium noise: named correctly 93.1%, wrongly 0.9%, in 7.8 questions. Open world: abstained 96.4%, misdiagnosed 2.7%, missed 0.8%.

The cost of caution, from the same run: with the loosest setting (2 types, 1 control) a student needs 5.3 questions and unknown bugs are misdiagnosed 17.3% of the time; with the default, 7.8 questions and 2.7%.

## Known weak spots

- **Order of operations, open world: 7.4% misdiagnosed.** "Left to right" and "addition first" agree on four of the six question types where either predicts an error.
- **High noise.** At 20% slips about a third of sessions end without a diagnosis. The noise model is fixed; estimating a student's slip rate during the session would help.
- **One bug at a time.** Two interacting bugs are not modelled.
- **Final answers only.** Two rules that always give the same final answer cannot be separated. Reading the working-out would fix this.
