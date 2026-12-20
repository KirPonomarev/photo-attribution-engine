import type { Field } from '../model.js';
import { all, byId, button, make } from './dom.js';
import {
  type Frame,
  evidence,
  eventLog,
  pad,
  reasons,
  sources,
  status,
  finalCredit,
} from './session.js';

const tree = byId('tree'),
  credit = byId('credit');
const wire = document.querySelector<SVGSVGElement>('#wire')!;
const tabs = all('[data-tab]');
let origin: Field | undefined;
let anchor: HTMLButtonElement | undefined;
let activeFrame: Frame;
let tab: string;
let tick = 0;
function draw() {
  tick = 0;
  wire.setAttribute('hidden', '');
  const target = tree.querySelector<HTMLElement>('.active');
  if (!target || !anchor || !tree.clientHeight || !credit.clientHeight) return;
  const bounds = byId('app').getBoundingClientRect();
  const r = target.getBoundingClientRect(),
    c = credit.getBoundingClientRect(),
    t = tree.getBoundingClientRect();
  const word = anchor.getBoundingClientRect(),
    right = byId('inspector').getBoundingClientRect();
  const legend = byId('legend').getBoundingClientRect();
  if (
    right.left < bounds.left + 100 ||
    r.top + r.height / 2 < t.top ||
    r.top + r.height / 2 >= t.bottom ||
    word.right < c.left ||
    word.left > c.right
  )
    return;
  const px = (v: number) => Math.round(v) + 0.5;
  const x = px((Math.max(word.left, c.left) + Math.min(word.right, c.right)) / 2 - bounds.left);
  const y = px(c.top - bounds.top);
  const lane = px((right.left + t.left) / 2 - bounds.left - 1);
  const gap = px((byId('result').getBoundingClientRect().top + legend.top) / 2 - bounds.top);
  const end = px(t.left - bounds.left - 1);
  const middle = px(r.top + r.height / 2 - bounds.top);
  const size = 3;
  const channel = Math.max(x, px(legend.right - bounds.left + 5));
  wire
    .querySelector('.line')!
    .setAttribute(
      'd',
      ['M', x, y, 'V', y - 5, 'H', channel, 'V', gap, 'H', lane, 'V', middle, 'H', end - size].join(' '),
    );
  wire
    .querySelector('.ends')!
    .setAttribute(
      'd',
      [
        'M',
        x - size,
        y - size,
        'h',
        size * 2,
        'v',
        size * 2,
        'h',
        -size * 2,
        'Z M',
        end,
        middle,
        'l',
        -size * 1.72,
        -size,
        'v',
        2 * size,
        'Z',
      ].join(' '),
    );
  wire.removeAttribute('hidden');
}
export function queueWire() {
  if (!tick) tick = requestAnimationFrame(draw);
}
const observer = new ResizeObserver(queueWire);
for (const el of [byId('app'), credit, tree]) observer.observe(el);
document.fonts.ready.then(queueWire);
credit.onscroll = tree.onscroll = queueWire;

function point(field?: Field, part?: HTMLButtonElement) {
  origin = field;
  anchor = part;
  for (const node of all('.part')) node.classList.toggle('active', node === anchor);
  renderRows(field?.path.split('.')[0] ?? tab);
}
function renderRows(channel: string) {
  tab = channel;
  for (const node of tabs) {
    node.setAttribute('aria-selected', String(node.dataset.tab === tab));
    node.tabIndex = node.dataset.tab === tab ? 0 : -1;
  }
  const fields = evidence(activeFrame).filter((f) => f.path.startsWith(tab + '.'));
  const scroll = tree.scrollTop;
  tree.replaceChildren();
  if (!fields.length) tree.append(make('span', 'Полей ' + tab + ' нет', 'empty'));
  fields.forEach((f, i) => {
    const row = button(
      '',
      () => {
        const bound = all('.part').find(
          (node) =>
            node.dataset.source === f.path && (f.role !== 'creator' || node.textContent === f.value),
        );
        point(f, bound);
        tree.querySelector<HTMLButtonElement>('.active')?.focus({ preventScroll: true });
      },
      'row' + (f === origin ? ' active' : ''),
    );
    const index = fields.slice(0, i + 1).filter((k) => k.path === f.path).length;
    const suffix =
      f.path === 'XMP.dc:creator' || fields.filter((k) => k.path === f.path).length > 1
        ? '[' + index + ']'
        : '';
    row.title = f.path + ' · ' + f.value;
    row.append(make('span', f.path.slice(tab.length + 1) + suffix), make('span', f.value));
    tree.append(row);
  });
  tree.scrollTop = scroll;
  const selected = tree.querySelector<HTMLElement>('.active');
  if (selected) {
    const b = tree.getBoundingClientRect(),
      s = selected.getBoundingClientRect();
    if (s.bottom > b.bottom) tree.scrollTop += s.bottom - b.bottom + 2;
    else if (s.top < b.top) tree.scrollTop -= b.top - s.top + 2;
  }
  queueWire();
}
for (const [i, node] of tabs.entries()) {
  node.onclick = () => renderRows(node.dataset.tab!);
  node.onkeydown = (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.stopPropagation();
    e.preventDefault();
    const target = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    target.click();
    target.focus();
  };
}
function addPart(name: string, field?: Field) {
  if (!field || field.role === 'filename') {
    credit.append(name);
    return;
  }
  const btn = button(name, () => point(field, btn), 'part');
  btn.title = 'Источник · ' + field.path;
  btn.dataset.source = field.path;
  btn.onfocus = () => point(field, btn);
  btn.onpointerenter = () => {
    if (anchor !== btn || field.path.split('.')[0] !== tab) point(field, btn);
  };
  credit.append(btn);
  return btn;
}
export function inspector(item: Frame, edit: () => void) {
  activeFrame = item;
  const log = byId('log');
  log.replaceChildren();
  eventLog(item).forEach(([verb, arg, code], i) => {
    const row = make('div', '', 'log');
    row.title = verb + ' ' + arg;
    row.append(
      make('span', pad(i)),
      make('span', verb),
      make('span', arg, verb === 'emit' && arg === 'ready' ? 'ok' : ''),
      make('span', code, code === 'OK' ? 'ok' : 'warn'),
    );
    log.append(row);
  });
  log.scrollTop = log.childElementCount > 7 ? log.scrollHeight : 0;
  tree.scrollTop = 0;
  const r = item.result;
  tab = evidence(item)[0]?.path.split('.')[0] ?? 'XMP';
  const copy = byId('copy'),
    legend = byId('legend');
  const text = finalCredit(item);
  const draft = !text && r.suggestion;
  const review = status(item) !== 'ready';
  copy.toggleAttribute('data-review', review);
  copy.querySelector('span')!.textContent = review
    ? status(item) === 'blocked'
      ? 'Указать…'
      : 'Проверить…'
    : 'Копировать';
  copy.title = review ? 'Сверить метаданные и подтвердить подпись' : 'Скопировать фотокредит';
  const label = item.selected
    ? 'Вручную'
    : review
      ? r.status === 'blocked'
        ? 'Без подписи'
        : draft
          ? r.reasons.includes('reference_only')
            ? 'Черновик · Commons'
            : 'Черновик'
          : 'Проверить'
      : 'Фотокредит';
  legend.textContent = item.photo
    ? label === 'Фотокредит'
      ? 'Учебный фотокредит'
      : label + ' · демо'
    : label;
  legend.classList.toggle('warn', review);
  credit.replaceChildren();
  credit.title = text ?? reasons(item).join('\n');
  const chosen = item.selected?.origin;
  const author = chosen?.role === 'creator' ? chosen.value : r.author;
  if (!text) {
    const msg =
      draft ||
      (r.reasons.includes('creators_disagree')
        ? 'Конфликт авторов · выбрать источник'
        : r.reasons.includes('reference_disagrees')
          ? 'Подписи в файле и каталоге расходятся'
          : r.reasons.includes('credits_disagree')
            ? 'Строки фотокредита расходятся'
            : r.reasons.includes('no_metadata')
              ? 'Нет данных об авторе · открыть оригинал или указать вручную'
              : reasons(item)[0]);
    const action = button(msg, edit, 'why plain warn' + (draft ? ' draft' : ''));
    action.title = reasons(item).join('\n');
    credit.append(action);
    point(sources(item, 'author')[0] ?? evidence(item)[0]);
    credit.scrollLeft = 0;
    return;
  }
  if (author && text === 'Фото: ' + author && !item.selected?.catalog) {
    credit.append('Фото: ');
    const from = sources(item, 'author')[0];
    point(from, addPart(author, from));
  } else if (
    author &&
    r.agency &&
    text === 'Фото: ' + author + ' / ' + r.agency &&
    !item.selected?.catalog
  ) {
    credit.append('Фото: ');
    const name = addPart(author, sources(item, 'author')[0]);
    credit.append(' / ');
    const agency = addPart(r.agency, sources(item, 'agency')[0]);
    const part = name ?? agency;
    point(name ? sources(item, 'author')[0] : agency ? sources(item, 'agency')[0] : undefined, part);
  } else {
    credit.append(text);
    point(item.selected ? undefined : evidence(item)[0]);
  }
  credit.scrollLeft = 0;
}
