import defaults from '../rules/editorial.json';
import {
  clean,
  fileLabel,
  key,
  type Agency,
  type Decision,
  type Extraction,
  type Field,
  type Policy,
  type Reason,
} from './model.js';
import { extract, fieldsFromTags } from './extract.js';

const hasText = (s: unknown): s is string =>
  typeof s === 'string' && clean(s) === s && s.length > 0 && s.length <= 120;
const escapePattern = (s: string) => s.replace(/[.*+?^\x24{}()|[\]\\]/g, '\\$&');
function compile(config: Policy) {
  const policy: Policy = structuredClone(config);
  if (
    !policy ||
    !hasText(policy.version) ||
    !hasText(policy.prefix) ||
    !Array.isArray(policy.agencies) ||
    !policy.agencies.length ||
    policy.agencies.length > 100
  )
    throw Error('Некорректная версия, префикс или список агентств');
  const ids = new Set<string>(),
    aliases = new Set<string>();
  for (const a of policy.agencies) {
    if (
      !a ||
      !hasText(a.id) ||
      ids.has(a.id) ||
      !hasText(a.label) ||
      !Array.isArray(a.aliases) ||
      !a.aliases.length ||
      a.aliases.length > 32 ||
      !a.aliases.every(hasText) ||
      (a.fileHints && (!Array.isArray(a.fileHints) || !a.fileHints.every(hasText)))
    )
      throw Error('Некорректное правило агентства');
    ids.add(a.id);
    for (const s of a.aliases.map(key)) {
      if (aliases.has(s)) throw Error('Повторяющийся псевдоним агентства: ' + s);
      aliases.add(s);
    }
  }
  for (const a of policy.agencies) {
    if (a.parent && !policy.agencies.some((q) => q.id === a.parent && !q.parent))
      throw Error('Некорректное родительское агентство');
  }
  const boundary = (s: string) =>
    new RegExp('(?:^|[^\\p{L}])' + escapePattern(key(s)) + '(?!\\p{L})', 'u');
  const rules = policy.agencies.map((agency) => ({
    agency,
    aliases: agency.aliases.map(key),
    detect: agency.aliases.map(boundary),
    hints: agency.fileHints?.map(boundary) ?? [],
  }));
  function match(field: Field) {
    const s = key(field.value);
    const hits = rules.filter((r) =>
      (field.role === 'filename' ? r.hints : r.detect).some((re) => re.test(s)),
    );
    return hits.filter((r) => !hits.some((other) => other.agency.parent === r.agency.id));
  }
  return { policy, match };
}

const validName = (s: string) =>
  s.length <= 140 &&
  /\p{L}/u.test(s) &&
  !/^(?:unknown|неизвест(?:но|ен)|без автора|staff|handout|pool|n\/a|anonymous|editorial|photographer)$/iu.test(
    s,
  ) &&
  !/[<>\uFFFD]/u.test(s);
function candidatePair(s: string, agency: Agency) {
  const normalized = clean(s).replace(/^(?:Фото|Photo)\s*:\s*/iu, '');
  const halves = normalized.split(/\s*[/／⁄∕]\s*/u);
  const known = (value: string) => agency.aliases.some((alias) => key(alias) === key(value));
  if (known(normalized)) return { simple: true };
  if (halves.length >= 2 && known(halves.slice(1).join('/'))) {
    const name = halves[0].replace(/^(?:(?:copyright|\(c\)|©)\s*)+(?:\d{4}\s*)?/iu, '');
    if (validName(name) && name.split(' ').length <= 8 && !/[,:;]/.test(name))
      return { name, simple: true };
  }
  return { simple: false };
}

/** Pure editorial policy. Keep conflicting evidence available but never export it as a ready credit. */
export function createEngine(config: Policy = defaults) {
  const { match, policy } = compile(config);
  function decide(input: Extraction, name = 'image'): Decision {
    const fileName = fileLabel(name);
    const fields = input.fields.map((f) => ({ ...f }));
    const trace: Decision['trace'] = {
      ruleVersion: policy.version,
      rule: 'none',
      authorFrom: [],
      agencyFrom: [],
      fields,
    };
    const empty = {
      fileName,
      trace,
      status: 'blocked' as const,
      author: null,
      agency: null,
      credit: null,
      suggestion: null,
    };
    if (input.error) return { ...empty, reasons: [input.error] };
    const issues = new Set<Reason>();
    const file: Field = { role: 'filename', path: 'filename', value: fileName };
    const credits = fields.filter((f) => f.role === 'credit');
    const byline = fields.filter((f) => f.role === 'creator');
    const lookup = (f: Field) => match(f).map((hit) => ({ field: f, agency: hit.agency }));
    const explicit = credits.flatMap(lookup);
    const source = fields.filter((f) => f.role === 'source').flatMap(lookup);
    const indirect = fields
      .filter((f) => f.role === 'copyright' || f.role === 'caption')
      .flatMap(lookup);
    // Source, copyright owner and credited supplier can legitimately differ.
    let hits = explicit.length ? explicit : source.length ? source : indirect;
    if (!hits.length) {
      hits = lookup(file);
      if (hits.length) fields.push(file);
    }
    if (!fields.length) return { ...empty, reasons: ['no_metadata'] };
    const families = new Set(hits.map((h) => h.agency.parent ?? h.agency.id));
    if (families.size > 1) issues.add('sources_disagree');
    const selected = families.size === 1 ? (hits.find((h) => h.agency.parent) ?? hits[0]) : null;
    const agency = selected?.agency;
    trace.agencyFrom = Array.from(new Set(hits.map((h) => h.field.path)));
    if (!explicit.length && !source.length && hits.length) issues.add('weak_evidence');
    if (credits.some((c) => !match(c).length)) issues.add('unknown_credit');
    if (new Set(credits.map((c) => key(c.value))).size > 1) issues.add('credits_disagree');

    const names = new Map<string, string>();
    function addAuthor(value: string, path: string) {
      if (!validName(value)) {
        issues.add('verify_credit');
        return;
      }
      if (!names.has(key(value))) names.set(key(value), value);
      if (!trace.authorFrom.includes(path)) trace.authorFrom.push(path);
    }
    for (const f of byline) addAuthor(f.value, f.path);
    let complex: string | undefined;
    if (agency) {
      for (const { field } of hits) {
        if (field.role === 'filename') continue;
        const tail =
          field.role === 'caption'
            ? field.value
                .replace(/^.*(?:Фото|Photo)\s*:\s*/iu, '')
                .replace(/^.*\p{L}{2}[.!?]\s+/u, '')
                .replace(/[.]$/u, '')
            : field.value;
        const pair = candidatePair(tail, agency);
        if (pair.name) addAuthor(pair.name, field.path);
        if (!pair.simple && field.role === 'credit') {
          complex = field.value.replace(/^(Фото|Photo)\s*:\s*/iu, '');
          issues.add('verify_credit');
        }
        if (!pair.simple && field.role === 'source') issues.add('verify_credit');
      }
    }
    if (names.size > 1) issues.add('creators_disagree');
    const author = names.size === 1 ? [...names.values()][0] : null;
    if (!names.size) issues.add('author_missing');
    if (!hits.length) issues.add('agency_missing');
    const used = new Set([...trace.authorFrom, ...trace.agencyFrom]);
    if (
      fields.some((f) => used.has(f.path) && (f.encoding?.endsWith('?') || f.value.includes('\uFFFD')))
    )
      issues.add('encoding_check');
    if (
      author &&
      agency &&
      (agency.aliases.some((s) => key(s) === key(author)) || /[/／⁄∕]/u.test(author))
    )
      issues.add('verify_credit');
    const ambiguous =
      issues.has('credits_disagree') ||
      issues.has('creators_disagree') ||
      issues.has('sources_disagree');
    let body: string | null = null;
    if (!ambiguous && !issues.has('unknown_credit') && agency) {
      if (complex) body = complex;
      else if (author) body = author + ' / ' + agency.label;
    }
    const suggestion = body ? policy.prefix + ': ' + body : null;
    const status =
      !issues.size && suggestion
        ? 'ready'
        : suggestion || ambiguous || (credits.length && !issues.has('author_missing'))
          ? 'review'
          : 'blocked';
    trace.rule = (agency?.id ?? 'unresolved') + (complex ? '.preserve' : '.format');
    return {
      fileName,
      status,
      credit: status === 'ready' ? suggestion : null,
      suggestion,
      author,
      agency: agency?.label ?? null,
      reasons: [...issues],
      trace,
    };
  }
  const analyze = (bytes: Uint8Array, name?: string) => decide(extract(bytes), name);
  const fromTags = (tags: unknown, name?: string) => decide({ fields: fieldsFromTags(tags) }, name);
  return { decide, analyze, fromTags, version: policy.version };
}
export type Engine = ReturnType<typeof createEngine>;
export const engine = createEngine();
export const { analyze, fromTags } = engine;
