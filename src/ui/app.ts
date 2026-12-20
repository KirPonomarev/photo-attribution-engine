import { engine, sniff } from '../browser.js';
import { all, byId, make, button, modal, close, flash, preview } from './dom.js';
import {
  type Frame,
  type Collection,
  type Status,
  inspect,
  encoding,
  evidence,
  finalCredit,
  status,
  pad,
} from './session.js';
import { inspector, queueWire } from './inspector.js';
import { busy, clipboard, edit, help, list, photoInfo, policy, trace } from './dialogs.js';

declare const VERSION: string;
type Command = 'close' | 'minimize' | 'maximize';
const host = (window as Window & { paeWindow?: (cmd: Command) => void }).paeWindow;
const isMac = (window as Window & { paeMac?: boolean }).paeMac === true;
const app = byId('app'),
  dialog = byId<HTMLDialogElement>('dialog'),
  files = byId<HTMLInputElement>('files');
let queue: Frame[] = [],
  current = 0,
  source: string | undefined,
  format = '—',
  controller: AbortController | undefined;
const item = () => queue[current];
const open = () => files.click();
const pick = (filter?: Status) => list(queue, current, go, filter);
const editCurrent = () => edit(item(), refresh);
const showTrace = () => trace(item(), format, editCurrent);
const canPreview = (f: Frame) =>
  !f.result.reasons.some((reason) => ['invalid_file', 'unreadable', 'too_large'].includes(reason));
function full() {
  const f = item();
  if (!canPreview(f)) return;
  const origin = f.photo ?? f.gallery;
  const view = modal(
    origin ? origin.place + ' · ' + origin.date.split('-').reverse().join('.') : f.result.fileName,
    origin ? 'zoom news' : 'zoom',
  );
  const photo = make('div', '', 'full-photo');
  preview(photo, f.photo?.src ?? source, origin?.caption);
  photo.title = 'Закрыть';
  photo.onclick = close;
  view.append(photo);
  if (origin) view.append(photoInfo(origin, Boolean(host)));
}
function size(value: number) {
  if (value < 1024) return value + ' B';
  return value < 1048576 ? (value / 1024).toFixed(1) + ' KB' : (value / 1048576).toFixed(1) + ' MB';
}
function stats(f: Frame) {
  const fields = evidence(f);
  const stats = byId('spec');
  stats.replaceChildren();
  for (const [name, value] of [
    ['Формат', format],
    ['Размер', size(f.file.size)],
    ['Поля', String(fields.length)],
    ['Кодировка', encoding(f)],
    ['Профиль', f.result.agency ?? '—'],
  ]) {
    const line = make('div');
    const data = make('dd', value);
    data.title = value;
    line.append(make('dt', name), data);
    stats.append(line);
  }
}
function refresh() {
  const f = item();
  inspector(f, editCurrent);
  const totals = { ready: 0, review: 0, blocked: 0 };
  for (const entry of queue) totals[status(entry)]++;
  for (const counter of all('[data-filter]')) {
    const filter = counter.dataset.filter as Status;
    counter.querySelector('span')!.textContent = String(totals[filter]);
    counter.disabled = !totals[filter];
    counter.onclick = () => pick(filter);
  }
  app.dataset.status = status(f);
}
function go(next: number) {
  if (!queue.length || controller) return;
  byId('flash').hidden = true;
  current = (next + queue.length) % queue.length;
  const f = item();
  const demo = Boolean(f.photo);
  const origin = f.photo ?? f.gallery;
  app.dataset.mode = demo ? 'demo' : f.gallery ? 'gallery' : 'local';
  byId('name').textContent = f.result.fileName;
  byId('filename').title = (demo ? 'Демо · ' : '') + f.result.fileName + ' · Список файлов';
  byId('count').textContent = pad(current + 1) + ' / ' + pad(queue.length);
  const frame = byId('frame');
  frame.replaceChildren(make('span', 'Кадр ' + pad(current + 1)));
  if (origin) frame.append(make('span', origin.place, 'cut'));
  byId('spec-title').textContent = demo ? 'Тестовый файл' : 'Снимок';
  const byline = byId('byline');
  byline.hidden = !origin;
  byline.querySelector('span')!.textContent = origin?.credit ?? '';
  byline.title = origin ? origin.credit + ' · ' + origin.license + ' · Об источнике' : '';
  byline.setAttribute('aria-label', byline.title);
  for (const id of ['prev', 'next']) byId<HTMLButtonElement>(id).disabled = queue.length === 1;
  const picture = byId<HTMLButtonElement>('picture');
  picture.disabled = !canPreview(f);
  if (source) URL.revokeObjectURL(source);
  source = demo || picture.disabled ? undefined : URL.createObjectURL(f.file);
  picture.setAttribute(
    'aria-label',
    origin ? origin.caption + ' Открыть фото и источник' : 'Увеличить снимок',
  );
  preview(picture, f.photo?.src ?? source, origin?.caption);
  format = '—';
  stats(f);
  refresh();
  f.file
    .slice(0, 12)
    .arrayBuffer()
    .then((data) => {
      if (f !== item()) return;
      format = sniff(new Uint8Array(data))?.toUpperCase() ?? '—';
      stats(f);
    })
    .catch(() => {});
}
function blockControls(blocked: boolean) {
  for (const row of app.children)
    if (row instanceof HTMLElement && !['dialog', 'title'].includes(row.id)) row.inert = blocked;
}
function finish() {
  blockControls(false);
  controller = undefined;
  app.removeAttribute('aria-busy');
  byId('dismiss').hidden = false;
  if (dialog.classList.contains('busy') && dialog.open) close();
}
async function load(input: Collection, force = false) {
  if (controller || !input.length) return;
  if (!force && queue.some((f) => f.selected)) {
    const box = modal('Сменить подборку?');
    box.append(
      make(
        'p',
        'Подтвержденные вручную подписи хранятся только в этой подборке. Скопируйте их перед заменой.',
      ),
      button('Отмена', close),
      button(
        'Открыть новую подборку',
        () => {
          close();
          void load(input, true);
        },
        'silver',
      ),
    );
    return;
  }
  const cancel = new AbortController();
  controller = cancel;
  app.setAttribute('aria-busy', 'true');
  dismiss();
  blockControls(true);
  const timer = setTimeout(
    () =>
      busy(input.length, () => {
        cancel.abort();
        finish();
      }),
    280,
  );
  try {
    const frames = await inspect(input, cancel.signal);
    if (cancel.signal.aborted) return;
    finish();
    queue = frames;
    go(Array.isArray(input) ? 0 : 1);
  } catch {
    if (!cancel.signal.aborted) {
      finish();
      flash('Не удалось прочитать подборку. Откройте файлы повторно.');
    }
  } finally {
    clearTimeout(timer);
  }
}
function copy() {
  const value = finalCredit(item());
  if (value) void clipboard(value, item().photo ? 'Скопирован учебный фотокредит' : undefined);
  else editCurrent();
}
function copyReady() {
  const rows = queue.flatMap((f) => {
    const text = finalCredit(f);
    return text ? [f.result.fileName + ' — ' + text] : [];
  });
  if (rows.length)
    void clipboard(
      rows.join('\n'),
      (item().photo ? 'Учебные подписи · ' : 'Скопировано подписей · ') + rows.length,
    );
  else flash('Готовых подписей нет');
}
function fields() {
  const box = modal('Данные · ' + item().result.fileName);
  const sourceFields = item().result.trace.fields;
  if (!sourceFields.length) box.append(make('p', 'Полей атрибуции нет.'));
  for (const field of sourceFields) {
    const line = make('div', '', 'source');
    line.append(make('span', field.path), make('span', field.value));
    if (field.encoding)
      line.lastElementChild!.append(make('small', ' · ' + field.encoding, 'secondary'));
    box.append(line);
  }
}
function sizeWindow(cmd: Command) {
  if (host) {
    host(cmd);
    return;
  }
  if (cmd === 'minimize') {
    document.body.classList.toggle('collapsed');
    queueWire();
    return;
  }
  if (cmd === 'maximize') {
    if (document.body.classList.contains('collapsed')) {
      document.body.classList.remove('collapsed');
      return;
    }
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return;
    }
    if (document.body.requestFullscreen && document.fullscreenEnabled) {
      void document.body.requestFullscreen().catch(() => document.body.classList.toggle('wide'));
      return;
    }
    document.body.classList.toggle('wide');
  }
}
const popup = byId('popup');
function dismiss() {
  popup.hidden = true;
  all('[data-menu]').forEach((n) => n.setAttribute('aria-expanded', 'false'));
}
function menu(trigger: HTMLButtonElement) {
  if (controller) return;
  const previous = trigger.getAttribute('aria-expanded') === 'true';
  dismiss();
  if (previous) return;
  const entries: Record<string, [string, () => void, string?][]> = {
    system: [
      ['Свернуть', () => sizeWindow('minimize')],
      ['Развернуть', () => sizeWindow('maximize')],
    ],
    file: [
      ['Открыть…', open, /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘O' : 'Ctrl+O'],
      ['Список файлов', () => pick()],
      ['Проверить фото галереи', () => void load('gallery')],
      ['Открыть демо', () => void load('demo')],
    ],
    edit: [
      ['Изменить подпись…', editCurrent],
      ['Копировать подпись', copy],
      ['Копировать все готовые', copyReady],
    ],
    view: [
      ['Предыдущий кадр', () => go(current - 1), '←'],
      ['Следующий кадр', () => go(current + 1), '→'],
      ['Увеличить снимок', full],
      ['Трассировка', showTrace],
    ],
    data: [
      ['Исходные поля', fields],
      ['Правила атрибуции', policy],
      ['Копировать все готовые', copyReady],
    ],
    help: [
      ['Справка', () => help(VERSION), 'F1'],
      ['Правила атрибуции', policy],
    ],
  };
  if (host) entries.system.push(['Закрыть', () => sizeWindow('close')]);
  popup.replaceChildren();
  for (const [name, fn, key] of entries[trigger.dataset.menu!]) {
    const row = button(
      name,
      () => {
        dismiss();
        trigger.focus();
        fn();
      },
      'plain',
    );
    if (key) row.append(make('small', key));
    popup.append(row);
  }
  popup.hidden = false;
  trigger.setAttribute('aria-expanded', 'true');
  const rect = trigger.getBoundingClientRect(),
    outer = app.getBoundingClientRect();
  popup.style.left =
    Math.max(0, Math.min(rect.left - outer.left, outer.width - popup.offsetWidth - 5)) + 'px';
  popup.style.top = rect.bottom - outer.top + 'px';
  popup.querySelector('button')!.focus({ preventScroll: true });
}
for (const t of all('[data-menu]')) {
  t.setAttribute('aria-expanded', 'false');
  t.onclick = () => menu(t);
  t.onpointerenter = (event) => {
    if (
      event.pointerType === 'mouse' &&
      !popup.hidden &&
      t.getAttribute('aria-expanded') !== 'true' &&
      t.closest('#menus') &&
      document.querySelector('#menus [aria-expanded=true]')
    )
      menu(t);
  };
}
document.addEventListener('pointerdown', (e) => {
  if (!(e.target as Element).closest('#popup,[data-menu]')) dismiss();
});
document.addEventListener('focusin', (e) => {
  if (!(e.target as Element).closest('#popup,[data-menu]')) dismiss();
});
document.addEventListener('keydown', (e) => {
  if (dialog.open || controller || !queue.length) return;
  if (!popup.hidden) {
    if (e.key === 'Escape') {
      const t = all('[aria-expanded=true]')[0];
      dismiss();
      t?.focus();
      return;
    }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const options = all('#menus button');
      const index = options.findIndex((b) => b.getAttribute('aria-expanded') === 'true');
      if (index >= 0) {
        e.preventDefault();
        menu(options[(index + (e.key === 'ArrowRight' ? 1 : -1) + options.length) % options.length]);
        return;
      }
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const rows = all('#popup button');
      const i = rows.indexOf(document.activeElement as HTMLButtonElement);
      rows[(i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length].focus();
      return;
    }
  }
  if (e.metaKey || e.ctrlKey) {
    if (e.code === 'KeyO') {
      e.preventDefault();
      dismiss();
      open();
    }
    if (e.code === 'KeyC' && !window.getSelection()?.toString() && finalCredit(item())) {
      e.preventDefault();
      copy();
    }
    return;
  }
  if (e.altKey) {
    const n = ['KeyA', 'KeyG', 'KeyD', 'KeyL', 'KeyC'].indexOf(e.code);
    if (n >= 0) {
      e.preventDefault();
      all('#menus button')[n].click();
    }
    return;
  }
  if (document.body.classList.contains('collapsed')) return;
  if (e.key === 'F1') {
    e.preventDefault();
    dismiss();
    help(VERSION);
    return;
  }
  if (['ArrowRight', 'ArrowLeft'].includes(e.key)) {
    dismiss();
    go(current + (e.key === 'ArrowRight' ? 1 : -1));
    e.preventDefault();
  }
});
dialog.oncancel = (e) => {
  if (controller) {
    e.preventDefault();
    controller.abort();
    finish();
  }
};
dialog.onclick = (e) => {
  if (e.target === dialog && !controller) {
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
  }
};
dialog.onclose = () => {
  if (!dialog.open) byId('content').replaceChildren();
  queueWire();
};
byId('dismiss').onclick = close;
byId('open').onclick = open;
byId('filename').onclick = () => pick();
byId('min').onclick = () => sizeWindow('minimize');
byId('max').onclick = () => sizeWindow('maximize');
byId('title').ondblclick = (e) => {
  if (!(e.target as Element).closest('button')) sizeWindow('maximize');
};
byId('picture').onclick = full;
byId('byline').onclick = full;
byId('version').textContent = VERSION;
byId('rules').textContent = 'rules ' + engine.version;
byId('rules').onclick = policy;
byId('trace').onclick = showTrace;
byId('copy').onclick = copy;
byId('prev').onclick = () => go(current - 1);
byId('next').onclick = () => go(current + 1);
byId('credit').ondblclick = editCurrent;
window.addEventListener('resize', () => {
  dismiss();
  queueWire();
});
files.onchange = () => {
  const picked = Array.from(files.files ?? []);
  files.value = '';
  void load(picked);
};
const drop = byId('drop');
document.ondragover = (e) => {
  e.preventDefault();
  if (!controller && !dialog.open && e.dataTransfer?.types.includes('Files')) drop.hidden = false;
};
document.ondragleave = (e) => {
  if (!e.relatedTarget) drop.hidden = true;
};
document.ondrop = (e) => {
  e.preventDefault();
  drop.hidden = true;
  if (!dialog.open && !controller) void load(Array.from(e.dataTransfer?.files ?? []));
};
document.body.classList.toggle('native', !!host);
document.body.classList.toggle('mac', isMac);
window.addEventListener('blur', dismiss);
void load('demo');
