import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { createEngine, engine, extract } from '../dist/index.mjs';
const { values } = parseArgs({
  options: {
    rules: { type: 'string' },
    corpus: { type: 'string', default: 'tests/corpus.json' },
    images: { type: 'string', default: 'examples' },
    details: { type: 'boolean' },
  },
});
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const corpus = json(values.corpus);
if (!Array.isArray(corpus) || !corpus.length) throw Error('Empty test corpus');
const seen = new Set();
const fields = ['author', 'agency'];
const version = json('package.json').version;
for (const truth of corpus) {
  if (
    !truth.file ||
    fields.some(
      (k) => k in truth && truth[k] !== null && (typeof truth[k] !== 'string' || !truth[k].trim()),
    ) ||
    seen.has(truth.file) ||
    !['ready', 'review', 'blocked'].includes(truth.status) ||
    (truth.status === 'ready'
      ? typeof truth.credit !== 'string' || !truth.credit
      : truth.credit !== null)
  )
    throw Error('Invalid or duplicate label');
  seen.add(truth.file);
}
const rows = corpus.map((truth) => ({
  truth,
  extracted: extract(readFileSync(join(values.images, truth.file))),
}));
function evaluate(e) {
  let ready = 0,
    correct = 0,
    errors = 0;
  const mismatches = [];
  const outputs = [];
  const fieldScores = Object.fromEntries(
    fields.map((k) => [k, { specified: 0, correct: 0, expectedNull: 0, correctNull: 0 }]),
  );
  const statuses = { ready: 0, review: 0, blocked: 0 };
  for (const [index, { truth, extracted }] of rows.entries()) {
    if (extracted.error) errors++;
    const actual = e.decide(extracted, truth.file);
    statuses[actual.status]++;
    let fieldMismatch = false;
    for (const k of fields) {
      if (!(k in truth)) continue;
      const s = fieldScores[k];
      const omit = truth[k] === null;
      s[omit ? 'expectedNull' : 'specified']++;
      if (actual[k] === truth[k]) s[omit ? 'correctNull' : 'correct']++;
      else fieldMismatch = true;
    }
    if (actual.status === 'ready') {
      ready++;
      if (actual.credit === truth.credit && truth.status === 'ready') correct++;
    }
    const result = {
      status: actual.status,
      author: actual.author,
      agency: actual.agency,
      credit: actual.credit,
      suggestion: actual.suggestion,
      reasons: actual.reasons,
    };
    outputs.push(result);
    if (
      extracted.error ||
      fieldMismatch ||
      truth.status !== actual.status ||
      truth.credit !== actual.credit ||
      (truth.reason && !actual.reasons.includes(truth.reason)) ||
      ('suggestion' in truth && truth.suggestion !== actual.suggestion)
    ) {
      mismatches.push(values.details ? { example: index + 1, truth, actual: result } : index + 1);
    }
  }
  return {
    outputs,
    summary: {
      version,
      ruleVersion: e.version,
      statuses,
      fieldScores,
      files: rows.length,
      readErrors: errors,
      matched: rows.length - mismatches.length,
      autoReady: ready,
      wrongAuto: ready - correct,
      autoPrecision: ready ? correct / ready : null,
      autoShare: ready / rows.length,
      mismatches,
    },
  };
}
const baseline = evaluate(engine);
const report = { baseline: baseline.summary };
let final = baseline;
if (values.rules) {
  final = evaluate(createEngine(json(values.rules)));
  report.candidate = final.summary;
  report.changed = final.outputs.flatMap((out, i) => {
    const prior = baseline.outputs[i];
    if (JSON.stringify(prior) === JSON.stringify(out)) return [];
    return [values.details ? { example: i + 1, previous: prior, next: out } : i + 1];
  });
}
console.log(JSON.stringify(report, null, 2));
if (final.summary.mismatches.length) process.exitCode = 1;
