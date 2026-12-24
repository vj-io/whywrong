// Export an engine-generated training/seed dataset: "here are a student's answers -> what rule are they following?"
// Used for the optional Adaption pipeline (docs/13) and as few-shot examples for rule synthesis.
//   node eval/export-dataset.ts [rowsPerBug=20] > ../data/seed_dataset.jsonl
// Every row is produced by running a library bug, so the labels are exact by construction.
import { PACKS, makeRng } from '../src/engine/index.ts';

const rowsPerBug = Number(process.argv[2] ?? 20);
for (const pack of PACKS) {
  const pool = pack.generate(1, 80);
  for (const bug of pack.bugs) {
    const rng = makeRng(bug.id.length * 977 + 13);
    const showing = pool.filter((it) => { const a = bug.apply(it); return a !== null && a !== pack.correct(it); });
    const controls = pool.filter((it) => !showing.includes(it));
    for (let i = 0; i < rowsPerBug; i++) {
      const items = [...rng.shuffle(showing).slice(0, 4), ...rng.shuffle(controls).slice(0, 1)];
      const lines = rng.shuffle(items).map((it) => `${it.prompt.replace(' = ?', '')}  ->  student wrote ${pack.display(it, bug.apply(it) ?? pack.correct(it))}`);
      console.log(JSON.stringify({
        prompt: `Skill: ${pack.name}.\nA student gave these answers:\n${lines.join('\n')}\nWhat rule is the student following?`,
        completion: `${bug.name}. ${bug.description} In the student's words: "${bug.studentVoice}"`,
        context: `pack=${pack.id}; bug=${bug.id}; source=${bug.source}`,
      }));
    }
  }
}
