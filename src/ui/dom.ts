export const byId = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
export const all = (selector: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>(selector));
export const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') => {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
};
export function button(text: string, fn: () => void, cls = '') {
  const node = make('button', text, cls);
  node.onclick = fn;
  return node;
}
export function modal(title: string, kind = '') {
  const d = byId<HTMLDialogElement>('dialog');
  const content = byId('content');
  byId('heading').textContent = title;
  d.className = kind;
  content.replaceChildren();
  if (!d.open) d.showModal();
  content.scrollTop = 0;
  byId('dismiss').focus();
  return content;
}
export function close() {
  byId<HTMLDialogElement>('dialog').close();
}
let timer = 0;
export function flash(message: string) {
  const node = byId('flash');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(timer);
  timer = window.setTimeout(() => (node.hidden = true), 2250);
}
export function preview(host: HTMLElement, source?: string, illustration?: number) {
  host.replaceChildren();
  if (illustration !== undefined) {
    const art = make('div', '', 'atlas');
    art.style.backgroundPosition =
      ((illustration % 4) * 100) / 3 + '% ' + (Math.floor(illustration / 4) * 100) / 3 + '%';
    host.title = 'Демо · иллюстрация к тестовым метаданным';
    const tile = make('div', '', 'tile');
    tile.append(art);
    host.append(tile);
  } else if (source) {
    host.title = 'Открыть снимок целиком';
    const img = make('img');
    img.alt = 'Снимок';
    img.onerror = () => {
      if (host.contains(img)) host.replaceChildren(make('span', 'Превью недоступно'));
    };
    img.src = source;
    host.append(img);
  } else {
    host.title = '';
    host.textContent = 'Превью недоступно';
  }
}
