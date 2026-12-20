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
  type Reference,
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
  return { policy, match, aliases };
}

const validName = (s: string) =>
  s.length <= 140 &&
  /\p{L}/u.test(s) &&
  !/^(?:unknown(?: author)?|неизвест(?:но|ен|ный автор)|автор неизвестен|нет данных|без автора|staff|handout|pool|n\/a|none|null|anonymous|editorial|photographer|фотограф|admin|user|copyright|all rights reserved)$/iu.test(
    s,
  ) &&
  !/[<>\uFFFD@]|https?:|www\./iu.test(s);
const unprefix = (value: string) => value.replace(/^(?:Фото|Photo)\s*:\s*/iu, '');
function candidatePair(s: string, agency: Agency) {
  const normalized = unprefix(clean(s));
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
  const { match, policy, aliases } = compile(config);
  function decideMetadata(input: Extraction, name: string): Decision {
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
    const sourceFields = fields.filter((f) => f.role === 'source');
    const source = sourceFields.flatMap(lookup);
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
    // Compare values only within the same editorial role. A source may be different
    // from the agency named in the credit line. Exact aliases count as one value.
    const distinct = (list: Field[]) =>
      new Set(
        list.map((f) => {
          const value = key(unprefix(f.value));
          const exact = match(f).find((r) => r.aliases.includes(value));
          return exact ? 'agency:' + exact.agency.id : 'text:' + value;
        }),
      ).size;
    if (distinct(sourceFields) > 1) issues.add('sources_disagree');
    const families = new Set(hits.map((h) => h.agency.parent ?? h.agency.id));
    if (families.size > 1) issues.add('sources_disagree');
    const selected = families.size === 1 ? (hits.find((h) => h.agency.parent) ?? hits[0]) : null;
    const agency = selected?.agency;
    trace.agencyFrom = Array.from(new Set(hits.map((h) => h.field.path)));
    if (!explicit.length && !source.length && hits.length) issues.add('weak_evidence');
    if (credits.some((c) => !match(c).length)) issues.add('unknown_credit');
    if (distinct(credits) > 1) issues.add('credits_disagree');

    const names = new Map<string, string>();
    function addAuthor(value: string, path: string) {
      if (!validName(value) || aliases.has(key(value))) {
        issues.add('verify_credit');
        return;
      }
      if (!names.has(key(value))) names.set(key(value), value);
      if (!trace.authorFrom.includes(path)) trace.authorFrom.push(path);
    }
    for (const f of byline) {
      const value = unprefix(f.value);
      const pair = agency && candidatePair(value, agency);
      addAuthor(pair?.name ?? value, f.path);
    }
    // An explicit author label is useful for review. Never lift unlabelled
    // prose, a copyright holder or a filename into the author field.
    for (const f of fields) {
      if (f.role !== 'caption') continue;
      const label = /(?:^|\s)(?:Фото|Photo)\s*:\s*([^.!?;\n]{2,100})[.]?$/iu.exec(f.value);
      if (!label || !validName(label[1]) || label[1].split(' ').length > 8) continue;
      const candidate = (agency && candidatePair(label[1], agency).name) ?? label[1];
      if (!names.size) issues.add('weak_evidence');
      addAuthor(candidate, f.path);
    }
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
    if (author && agency && /[/／⁄∕]/u.test(author)) issues.add('verify_credit');
    const ambiguous =
      issues.has('credits_disagree') ||
      issues.has('creators_disagree') ||
      issues.has('sources_disagree');
    let body: string | null = null;
    if (!ambiguous && !issues.has('unknown_credit') && agency) {
      if (complex) body = complex;
      else if (author)
        body =
          issues.has('verify_credit') && /[/／⁄∕]/u.test(author)
            ? author
            : author + ' / ' + agency.label;
    }
    let rule = (agency?.id ?? 'unresolved') + (complex ? '.preserve' : '.format');
    if (!ambiguous && !body) {
      // Preserve a non-profiled credit rather than asserting a new supplier.
      const line = credits[0] && unprefix(credits[0].value);
      if (line && issues.has('unknown_credit') && validName(line)) {
        const parts = key(line).split('/');
        if (!author) body = parts.length > 1 && parts.every(validName) ? line : null;
        else if (parts.includes(key(author)) || key(line) === key(author)) body = line;
        else if (parts.length === 1 && !/[/／⁄∕]/u.test(author)) body = author + ' / ' + line;
        else issues.add('credits_disagree');
      } else body = author;
      if (body) rule = body === author ? 'creator.draft' : 'credit.review';
    }
    const suggestion = body ? policy.prefix + ': ' + body : null;
    const status =
      !issues.size && suggestion
        ? 'ready'
        : suggestion || ambiguous || (credits.length && !issues.has('author_missing'))
          ? 'review'
          : 'blocked';
    trace.rule = rule;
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
  // The catalog never supplies embedded metadata or promotes a draft to ready.
  function decide(input: Extraction, name = 'image', reference?: Reference): Decision {
    const row = decideMetadata(input, name);
    if (!reference || input.error) return row;
    const catalog = unprefix(clean(reference.credit));
    if (!catalog || catalog.length > 1024) return row;
    row.trace.reference = { label: clean(reference.label), credit: catalog };
    if (!input.fields.length) {
      row.trace.rule = 'reference.draft';
      row.trace.agencyFrom = [];
      return {
        ...row,
        agency: null,
        status: 'review',
        suggestion: policy.prefix + ': ' + catalog,
        reasons: ['no_metadata', 'reference_only'],
      };
    }
    if (row.suggestion && key(row.suggestion) !== key(policy.prefix + ': ' + catalog)) {
      row.trace.rule = 'reference.conflict';
      return {
        ...row,
        status: 'review',
        credit: null,
        suggestion: null,
        reasons: [...row.reasons, 'reference_disagrees'],
      };
    }
    return row;
  }
  const analyze = (bytes: Uint8Array, name?: string) => decide(extract(bytes), name);
  const fromTags = (tags: unknown, name?: string) => decide({ fields: fieldsFromTags(tags) }, name);
  return { decide, analyze, fromTags, version: policy.version };
}
export type Engine = ReturnType<typeof createEngine>;
export const engine = createEngine();
export const { analyze, fromTags } = engine;
