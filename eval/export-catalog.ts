// Export the misconception library as JSON for docs, prompts and the UI.
//   node eval/export-catalog.ts > ../data/misconception_catalog.json
import { PACKS } from '../src/engine/index.ts';
const out = PACKS.map((p) => {
  const pool = p.generate(1, 80);
  return {
    packId: p.id, name: p.name, gradeBand: p.gradeBand, description: p.description,
    questionTypes: [...new Set(pool.map((i) => i.template))],
    bugs: p.bugs.map((b) => {
      const ex = pool.find((it) => { const a = b.apply(it); return a !== null && a !== p.correct(it); })!;
      return {
        id: b.id, name: b.name, description: b.description, studentVoice: b.studentVoice, source: b.source,
        example: { prompt: ex.prompt, studentAnswer: p.display(ex, b.apply(ex)!), correctAnswer: p.display(ex, p.correct(ex)) },
        showsOn: `${pool.filter((it) => { const a = b.apply(it); return a !== null && a !== p.correct(it); }).length} of ${pool.length} pool items`,
      };
    }),
  };
});
console.log(JSON.stringify(out, null, 2));
