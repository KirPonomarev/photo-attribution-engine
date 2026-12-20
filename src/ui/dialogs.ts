import { clean, type Field } from '../model.js';
import { byId, make, button, modal, close, flash } from './dom.js';
import {
  type Frame,
  type Photo,
  type Status,
  finalCredit,
  status,
  labels,
  grouped,
  pad,
  reasons,
} from './session.js';
import rules from '../../rules/editorial.json';
export function list(queue: Frame[], index: number, go: (n: number) => void, filter?: Status) {
  const sheet = modal((filter ? labels[filter] : 'Файлы') + (queue[0].photo ? ' · Демо' : ''), 'list');
  for (const [i, item] of queue.entries()) {
    const state = status(item);
    if (filter && state !== filter) continue;
    const r = button(
      '',
      () => {
        close();
        go(i);
      },
      'listrow plain' + (index === i ? ' current' : ''),
    );
    r.append(
      make('i', '', 'square ' + state),
      make('span', pad(i + 1)),
      make('span', item.result.fileName, 'cut'),
      make('span', item.selected ? 'Вручную' : labels[state]),
    );
    r.title = finalCredit(item) ?? reasons(item).join('\n');
    sheet.append(r);
  }
  sheet.querySelector<HTMLElement>('.current')?.scrollIntoView({ block: 'nearest' });
}
export async function clipboard(value: string, notice = 'Фотокредит скопирован') {
  try {
    await navigator.clipboard.writeText(value);
    flash(notice);
  } catch {
    const box = modal('Копирование вручную');
    const field = make('textarea');
    field.readOnly = true;
    field.value = value;
    box.append(make('p', 'Буфер обмена недоступен. Скопируйте выделенный текст.'), field);
    field.select();
  }
}
export function photoInfo(photo: Photo, native: boolean) {
  const info = make('div', '', 'photo-info');
  const links = make('div', '', 'photo-links');
  const reference = (label: string, url: string) => {
    // The desktop app denies all navigation. Its source URLs can be copied offline.
    if (native) return make('span', label);
    const a = make('a', label);
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  };
  const copy = button('Копировать источник', () => {
    const text = [
      photo.title,
      photo.credit,
      'Wikimedia Commons · ' + photo.source,
      photo.original,
      photo.license + ' · ' + photo.terms,
    ]
      .filter(Boolean)
      .join('\n');
    close();
    void clipboard(text, 'Автор, источник и лицензия скопированы');
  });
  links.append(
    make('strong', photo.credit),
    reference('Wikimedia Commons', photo.source),
    reference(photo.license === 'Attribution' ? 'С указанием автора' : photo.license, photo.terms),
    copy,
  );
  info.append(make('p', photo.caption), links);
  return info;
}
function controls(...buttons: HTMLElement[]) {
  const row = make('div', '', 'buttons');
  row.append(...buttons);
  return row;
}
export function edit(item: Frame, done: () => void) {
  const { result: r } = item;
  const conflict = r.reasons.includes('creators_disagree');
  const body = modal(conflict ? 'Выбор автора' : 'Проверка фотокредита', 'edit');
  body.append(make('p', r.fileName, 'ok'));
  for (const text of reasons(item)) body.append(make('p', text, 'warn'));
  const input = make('textarea');
  input.id = 'editCredit';
  input.rows = 2;
  input.maxLength = 2200;
  const name = make('label', 'Фотокредит');
  name.htmlFor = input.id;
  input.value = finalCredit(item) ?? r.suggestion ?? '';
  input.placeholder = 'Фото: Имя автора / Агентство';
  let chosen = item.selected?.creator;
  const save = button(
    'Подтвердить',
    () => {
      const text = clean(input.value);
      if (!text || save.disabled) return;
      item.selected = { text, creator: chosen };
      close();
      done();
      flash('Подпись подтверждена');
    },
    'silver',
  );
  const update = () => {
    save.disabled = !clean(input.value) || /^фото\s*:?$/iu.test(clean(input.value));
  };
  update();
  const fields = make('div', '', 'sourceList');
  for (const f of r.trace.fields) {
    const line = make('label', '', 'source');
    if (conflict && f.role === 'creator' && r.agency) {
      const radio = make('input');
      radio.type = 'radio';
      radio.name = 'author';
      radio.checked = f === chosen;
      radio.onchange = () => {
        chosen = f;
        input.value = 'Фото: ' + f.value + ' / ' + r.agency;
        update();
      };
      line.append(radio);
    }
    line.append(make('span', f.path), make('span', f.value));
    fields.append(line);
  }
  if (fields.childElementCount) body.append(fields);
  input.oninput = () => {
    chosen = undefined;
    fields.querySelectorAll('input').forEach((n) => (n.checked = false));
    update();
  };
  body.append(
    name,
    input,
    make(
      'p',
      'Изменения действуют до открытия другой подборки. Исходный файл останется без изменений.',
      'secondary',
    ),
  );
  const reset = button('Сбросить', () => {
    delete item.selected;
    close();
    done();
  });
  reset.hidden = !item.selected;
  body.append(controls(reset, button('Отмена', close), save));
  if (!conflict) input.focus();
}
export function trace(item: Frame, format: string, verify: () => void) {
  const { result: r } = item;
  const root = modal('Трассировка · ' + r.fileName, 'trace');
  const graph = make('div', '', 'flow');
  function node(lines: [string, string][], start: number) {
    const box = make('div', '', 'node');
    for (const [i, [k, value]] of lines.entries()) {
      const row = make('div');
      row.append(
        make('span', String(start + i).padStart(4, '0'), 'ok'),
        make('span', k),
        make('span', value, k === 'check' ? 'err' : 'warn'),
      );
      box.append(row);
    }
    return box;
  }
  const groups = grouped(item);
  graph.append(
    node(
      [
        ['open', r.fileName],
        ['format', format],
        ['read', groups.join(', ') || '—'],
      ],
      1,
    ),
  );
  const forks = make('div', '', 'forks');
  const map = new Map<string, Field[]>();
  for (const f of r.trace.fields) {
    const key = f.path.split('.')[0];
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(f);
  }
  let count = 10;
  for (const [prefix, fields] of map) {
    const box = node(
      fields.map((f) => [f.path.slice(prefix.length + 1) || 'name', f.value]),
      count,
    );
    count += Math.max(10, fields.length);
    box.prepend(make('strong', prefix));
    forks.append(box);
  }
  if (map.size) graph.append(forks);
  const lines: [string, string][] = [['rule', r.trace.rule]];
  if (r.duplicateOf != null) lines.push(['reuse', '#' + pad(r.duplicateOf + 1)]);
  for (const issue of r.reasons) lines.push(['check', issue]);
  if (item.selected) lines.push(['confirm', item.selected.creator?.path ?? 'manual']);
  lines.push(['status', status(item)], ['credit', finalCredit(item) ?? 'null']);
  graph.append(node(lines, count));
  root.append(graph);
  root.append(
    controls(
      button('Закрыть', close),
      button(finalCredit(item) ? 'Изменить…' : 'Проверить…', verify, 'silver'),
    ),
  );
}
export function policy() {
  const body = modal('Правила · ' + rules.version);
  body.append(
    make(
      'p',
      'Имя автора и источник сверяются по XMP, IPTC и EXIF. Косвенные данные, неоднозначные записи и восстановленная кодировка требуют проверки.',
    ),
  );
  for (const agency of rules.agencies) {
    const row = make('div', '', 'source');
    row.append(make('span', agency.id), make('span', agency.label));
    body.append(row);
  }
  body.append(
    make(
      'p',
      'Правила формируют подпись. Перед публикацией проверьте условия использования снимка.',
      'secondary',
    ),
  );
}
export function help(version: string) {
  const mod = modal('Photo Attribution Engine · ' + version);
  mod.append(
    make(
      'p',
      'Откройте снимки или перетащите их в окно. JPEG, PNG, TIFF и WebP, до 64 МиБ на файл. Анализ выполняется на устройстве.',
    ),
    make(
      'p',
      'Наведите на имя или агентство в подписи, чтобы увидеть исходное поле. «Трассировка» показывает все шаги. Для файлов с расхождениями подтвердите подпись вручную.',
    ),
    make(
      'p',
      'Нажмите на имя файла для перехода к кадру или на счетчик внизу, чтобы отобрать файлы по статусу.',
    ),
    make(
      'p',
      'В демо 14 фотографий с Wikimedia Commons. Под снимком указан его автор. Нажмите на фото, чтобы открыть источник и лицензию. Поля файла и фотокредит внизу — учебные примеры.',
      'warn',
    ),
    make('p', '← →  Кадры     ·     Ctrl / ⌘ + O  Открыть     ·     Esc  Закрыть', 'secondary'),
    controls(button('Правила', policy), button('Готово', close, 'silver')),
  );
}
export function busy(count: number, cancel: () => void) {
  const body = modal('Чтение метаданных', 'busy');
  byId('dismiss').hidden = true;
  body.append(
    make('p', 'Файлов в очереди · ' + count),
    make('progress'),
    controls(button('Остановить', cancel)),
  );
}
