# 03 · Product requirements

## 1. Summary

WhyWrong is a web app for maths teachers and their students in grades 2 to 8. A student answers a short set of questions. The app works out which wrong rule, if any, the student is following, proves it by predicting the student's next wrong answer before they give it, and then helps repair the idea. A teacher can do the same for a whole class from photos of a paper worksheet and gets a map of who shares which misconception.

## 2. Problem

A wrong answer tells a teacher that something is wrong, not what. Two children who both fail "403 − 216" may need opposite help: one always subtracts the smaller digit from the larger, the other borrows correctly except across a zero. Telling them apart takes minutes of one-to-one attention that a class of forty does not have, so both get the same re-teaching and one of them is no better off.

Existing tools fall short in three ways:

- **Level tests** say what a child cannot do, not why.
- **Quiz generators** produce more questions, not understanding of the answers.
- **Chat tutors** tend to give the answer, which the best available trial found harms learning once the tutor is removed.

## 3. Users

| Persona | Situation | What they need from WhyWrong |
|---|---|---|
| **Meera, grade 5 maths teacher** (primary) | 44 students, one phone, 35-minute periods, paper notebooks | Know by tomorrow which six children share which misconception, and what to do with each group for ten minutes |
| **Arjun, age 10** (student) | Gets fraction sums wrong and has been told to "be more careful" | To be shown, without being judged, what he is actually doing and why it does not work |
| **Tutor or parent** (secondary) | One child, limited subject knowledge | A plain-language explanation and something to try |

Not targeted now: school administrators, exam preparation, secondary-school algebra and beyond.

## 4. Goals and non-goals

**Goals for the hackathon build**

- G1. Diagnose any of 25 known misconceptions across 5 skills from a short adaptive check, with evidence a teacher can inspect.
- G2. Never present a diagnosis that has not passed the engine's checks, and say "not sure" or "I can't explain this" otherwise.
- G3. Handle error patterns outside the library by synthesising a candidate rule with a language model and verifying it by execution.
- G4. Work from paper: design a worksheet, read answers from a photo, diagnose a class.
- G5. Give the student a repair step that does not hand over answers.
- G6. Be fully usable with no API key.
- G7. Show the evidence and the limits inside the product.

**Non-goals**

- Accounts, logins, school rosters, grade books.
- Storing student data on a server.
- Grading or scoring students.
- Open-ended tutoring chat.
- Claims of proven learning gains.

## 5. User stories and acceptance criteria

### Live check (student or teacher-led)

| ID | Story | Acceptance criteria |
|---|---|---|
| L1 | As a student I pick a skill and answer questions one at a time. | Five skills listed with grade bands. One question per screen. Input accepts integers, decimals, fractions and mixed numbers; invalid input asks again without counting as an answer. |
| L2 | As a student I am not told right or wrong during the check. | No correctness feedback until the result screen. A progress line shows question count only. |
| L3 | As a teacher I can watch the engine think. | The teacher's desk shows the current top three hypotheses with probabilities, the purpose of the current question (explore, test a prediction, control, coverage, slip check) and any sealed prediction. Hidden in student view (`?view=student`). |
| L4 | As a teacher I can trust the prediction was made first. | Before the student answers, the panel shows a SHA-256 commitment of the predicted answer plus a random nonce. After the answer, it reveals both and a "verify" link recomputes the hash in the browser. |
| L5 | As a teacher I get one of five outcomes. | Diagnosed (named misconception), Mastery, Unmodeled (systematic errors the library cannot explain), Inconclusive, each with the evidence table: question, student answer, correct answer, what the rule predicted, verdict. |
| L6 | The check ends as early as the evidence allows. | Stops when all checks in `05-system-design.md §4` pass, or at 16 questions. In the benchmark a student with a misconception needs 6 to 8 questions on average at none-to-medium noise. |

### Repair

| ID | Story | Acceptance criteria |
|---|---|---|
| R1 | As a student I see my own rule described. | "Mirror" card in the student's voice, using one of their own answers as the example. |
| R2 | I see for myself why the rule fails. | "Conflict" card with a case the student can check. A simple visual (fraction bars, number line, place-value columns) where one exists. |
| R3 | I get the right idea, briefly. | "Idea" card of at most three sentences. |
| R4 | I try again on new questions. | Three new questions chosen so the old rule would give a wrong answer. If at least two are right and none matches the old rule's prediction: "Repaired for now, check again in a few days". Otherwise: "Still there, flag for teacher". Never says "cured". |
| R5 | The app never gives away an answer to a question I am still working on. | No worked solution for a pending question anywhere in the UI or in any model output. |

### Unknown patterns

| ID | Story | Acceptance criteria |
|---|---|---|
| U1 | When the engine cannot explain the errors it tries to find a new rule. | On an Unmodeled result with an API key configured, the app requests candidate rules, shows "Testing 5 candidate explanations…", and lists each with how many of the student's wrong answers it reproduced. |
| U2 | A new rule must earn its diagnosis. | An accepted candidate joins the session as a hypothesis and the check continues with sealed predictions. It is shown as "New pattern (not yet reviewed by a teacher)". |
| U3 | Without a key, or if nothing fits, the teacher is told plainly. | "These errors follow a pattern I don't recognise" or "These errors look unsystematic", with the raw answers. |

### Paper and class

| ID | Story | Acceptance criteria |
|---|---|---|
| P1 | As a teacher I print a diagnostic worksheet. | Choose skill, get 10 questions selected to separate every pair of misconceptions, with a name line and a sheet code. Print-friendly A4 page. |
| P2 | I photograph each completed sheet. | Upload or capture one image per student. The app shows the answers it read in an editable grid; cells it was unsure of are highlighted and must be confirmed. |
| P3 | I can type answers instead. | The same grid accepts manual entry with no model call. |
| P4 | I see my class. | Table of students with outcome and confidence; a count of students per misconception; suggested groups; one ten-minute activity per group. Printable. |
| P5 | Nothing identifying leaves the device unless I choose. | Student labels are free text with a hint to use initials or roll numbers. Images are sent only for transcription and not stored. All records live in the browser and can be cleared in one click. |

### Trust

| ID | Story | Acceptance criteria |
|---|---|---|
| T1 | As a teacher or reviewer I can see how well it works. | An Evidence page shows the benchmark tables and charts from `eval/results.json`, with the sentence "these are simulated students" above the fold. |
| T2 | I can see what it cannot do. | A Limits section lists the items in `06-ai-and-responsible-ai.md §6`. |
| T3 | I can try it in ten seconds. | The landing page has "Watch it diagnose a demo student" which auto-plays a session for one of three preset students, and "Try it yourself". |

## 6. Scope

| | |
|---|---|
| **Built** | The engine; the live check with the teacher's desk and sealed predictions; result and repair from pre-written texts; three demo students; Evidence and limits; a version that works without an API key; rule synthesis; worksheets with typed entry and photo reading; the class page |
| **Not built** | A Hindi interface; an installable offline app; more skills; repair texts adapted to one student |

## 7. Success measures

For the submission:

- A first-time visitor sees a prediction come true within 60 seconds of opening the link.
- The live site works in a private window with no setup.
- Every number in the write-up traces to `eval/RESULTS.md`.

For the product beyond the hackathon:

- Agreement between WhyWrong's diagnosis and an experienced teacher's on real student work (target for a first study: at least 80% on diagnosed cases).
- Share of diagnosed students who pass the three-question re-test a week later.
- Teacher time from collecting worksheets to having groups (target: under ten minutes for a class of forty).

## 8. Constraints

- Deadline: 25 Dec 2026, 5:00 pm EST.
- One builder plus Claude Code.
- No database, no authentication, no paid infrastructure beyond a model API key with a hard spending cap.
- Must run on a mid-range Android phone in Chrome.
