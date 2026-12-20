export type Role = 'creator' | 'credit' | 'source' | 'copyright' | 'caption' | 'filename';
export type Field = { role: Role; path: string; value: string; encoding?: string };
export type Agency = {
  id: string;
  label: string;
  aliases: string[];
  parent?: string;
  fileHints?: string[];
};
export type Policy = { version: string; prefix: string; agencies: Agency[] };
export const messages = {
  no_metadata: 'В файле нет полей авторства',
  author_missing: 'В файле нет имени автора',
  agency_missing: 'Агентство не указано или не распознано',
  unknown_credit: 'Для этого фотокредита нет правила. Сверьте исходную строку',
  creators_disagree: 'Имена авторов расходятся',
  credits_disagree: 'В файле разные строки фотокредита',
  sources_disagree: 'В файле указаны разные источники',
  reference_disagrees: 'Подписи в файле и каталоге расходятся',
  reference_only: 'Подпись взята из каталога по точному совпадению файла',
  weak_evidence: 'Подсказка из описания, копирайта или имени файла требует проверки',
  encoding_check: 'Проверьте восстановленную кодировку',
  verify_credit: 'Сверьте состав и порядок частей подписи с первоисточником',
  invalid_file: 'Формат файла не поддерживается или файл поврежден',
  too_large: 'Файл превышает лимит 64 МиБ',
  unreadable: 'Не удалось прочитать файл',
  parser_error: 'Не удалось разобрать метаданные',
  worker_error: 'Обработка прервана',
} as const;
export type Reason = keyof typeof messages;
/** A separate credit supplied by a caller's local catalog. Never written into embedded fields. */
export type Reference = { label: string; credit: string };
export type Decision = {
  fileName: string;
  status: 'ready' | 'review' | 'blocked';
  credit: string | null;
  suggestion: string | null;
  author: string | null;
  agency: string | null;
  reasons: Reason[];
  trace: {
    ruleVersion: string;
    rule: string;
    authorFrom: string[];
    agencyFrom: string[];
    fields: Field[];
    reference?: Reference;
  };
};
export type Extraction = { fields: Field[]; error?: Reason };
export type BatchRecord = Decision & { duplicateOf: number | null };
export const MAX_BYTES = 64 * 1024 * 1024;
export const clean = (s: string) =>
  s
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
export const key = (s: string) =>
  clean(s)
    .toLowerCase()
    .replace(/\s*[/⁄∕／]\s*/gu, '/');
export const fileLabel = (name: string) => clean(name.split(/[\\/]/u).at(-1) || 'image').slice(0, 256);
