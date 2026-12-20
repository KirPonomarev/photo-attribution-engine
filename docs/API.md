# Photo Attribution Engine 0.3.0 · интерфейсы разработчика

## Установка

В отдельной папке рядом с `photo-attribution-engine-0.3.0.tgz` выполните

```sh
npm install --offline --ignore-scripts --no-audit --no-fund ./photo-attribution-engine-0.3.0.tgz
npx --offline photo-credit --demo --json
```

Пакет устанавливается из локального архива. В исходниках выполните `npm ci --ignore-scripts` и `npm run build`.

## Командная строка

В примерах замените `photo-credit` на `npx --offline photo-credit` после установки архива или на `node dist/photo-credit.cjs` в корне исходников. Приложения для Mac и Windows запускаются отдельно. Флаг `--rules` принимает путь к собственному JSON-профилю.

```sh
photo-credit --demo
photo-credit --explain ./photos
photo-credit --json ./photos/a.jpg ./photos/b.tiff
photo-credit --jobs 3 --rules rules/editorial.json ./photos
```

При указании папки берутся подходящие файлы верхнего уровня по алфавиту. Скрытые файлы, ссылки внутри папок и вложенные каталоги пропускаются. Для конкретного файла определяющей служит сигнатура. Число обработчиков задается от 1 до 8, по умолчанию 2. Загрузка файлов ограничена 64 МиБ на снимок.

Код выхода 0 означает завершенную обработку, включая штатные решения `review` и `blocked`. Код 1 означает ошибку чтения или разбора хотя бы одного файла. Остальные результаты остаются в отчете. Код 2 означает ошибку запуска или конфигурации.

## Результат

В режиме `--json` возвращаются `version`, `ruleVersion`, `summary` и `rows`. В HTTP API и в методе `analyze` возвращается одна запись.

| Поле | Смысл |
|---|---|
| status | `ready` — подпись сформирована, `review` — нужна проверка, `blocked` — автоматическая подпись невозможна |
| credit | Единственная строка, которую адаптер может подставить автоматически. Для review и blocked всегда null |
| suggestion | Предложенная строка, в том числе черновик для ручной проверки. Не копировать в CMS автоматически |
| author, agency | Кандидаты, когда их удалось выделить однозначно |
| reasons | Машиночитаемые причины. Словарь `messages` содержит русские пояснения |
| trace | Версия, правило, источники имени и агентства, значения выбранных полей |
| duplicateOf | Индекс первого побайтового совпадения с нуля в пакетном результате либо null |

Отчет может содержать имена, названия файлов и фрагменты описаний. Не прикладывайте отчеты с внутренними данными к публичным задачам.

### Кадр 07 · сокращенный ответ

```json
{
  "status": "review",
  "credit": null,
  "suggestion": null,
  "author": null,
  "agency": "Reuters",
  "reasons": ["creators_disagree"],
  "trace": {
    "ruleVersion": "1.1.0",
    "rule": "reuters.format",
    "authorFrom": ["IPTC.By-line", "XMP.dc:creator"],
    "agencyFrom": ["IPTC.Credit", "XMP.photoshop:Credit"]
  }
}
```

При интеграции связывайте ответ с версией вложения. Вставляйте только `credit` при `status === 'ready'`. Если редактор успел заменить снимок или исправить строку вручную, отложенный результат предыдущей проверки надо отбросить.

## TypeScript / JavaScript

Пример запускается из корня собранных исходников как модуль `.mjs`. При использовании установленного пакета укажите путь к своему снимку и профилю.

```ts
import { analyze, createEngine, fromTags, messages } from 'photo-attribution-engine';
import { readFile } from 'node:fs/promises';

const file = await readFile('examples/02-newsroom.jpg');
const result = analyze(file, '02-newsroom.jpg');
if (result.credit) console.log(result.credit);
else console.log(result.reasons.map(reason => messages[reason]));

const rules = JSON.parse(await readFile('rules/editorial.json', 'utf8'));
const local = createEngine(rules);
const replay = local.analyze(file, '02-newsroom.jpg');
const demo = fromTags({ iptc: { 'By-line': 'Mila Rowe', Credit: 'Reuters' } });
```

## Черновики и внешний каталог

Одиночное имя в `IPTC.By-line`, `XMP.dc:creator` или `EXIF.Artist` дает `review`, `agency: null`, `credit: null` и черновик `suggestion`. При расхождении авторов, источников одной роли или строк кредита черновик остается пустым.

Методы `batch` и `analyzeFiles` принимают необязательный параметр `references: ReadonlyMap<string, Reference>`. Ключ — SHA-256 всех байтов в нижнем регистре hex, значение — `{ label: string, credit: string }` без префикса «Фото». Утилита использует уже рассчитанный хеш. При прямом вызове `engine.decide(extraction, name, reference)` за привязку записи к файлу отвечает вызывающий код.

- `trace.reference` содержит запись каталога отдельно от полей файла в `trace.fields`.
- `reference_only` означает, что поля атрибуции отсутствуют. Черновик из каталога требует подтверждения.
- `reference_disagrees` означает, что подписи расходятся. Обе строки `credit` и `suggestion` остаются пустыми. Кандидаты видны в трассировке.
- В интерфейсе подключен локальный каталог для 14 фотографий галереи. CLI и HTTP работают только с полями файла.

## Браузер и приложение

Готовый интерфейс `dist/Photo-Attribution-Engine.html` работает автономно. Скрипты, тестовые файлы, шрифт и обработчик встроены в HTML. Для подключения SDK к своему интерфейсу используйте пример ниже.

Положите `dist/browser.mjs` и `dist/worker.mjs` рядом. Для веб-приложения подойдет HTTPS или локальный сервер. При использовании сборщика или в расширении явно передайте URL локального файла обработчика.

```js
import { analyzeFiles } from './browser.mjs';
const results = await analyzeFiles(files, { jobs: 2 });
const approved = results.filter(row => row.status === 'ready');
```

`files` — выбранные пользователем объекты File. Опция `workerUrl: false` отключает Web Workers. Для отмены передайте `signal` от `AbortController` и вызовите `abort()`. Промис отклоняется без выдачи частичной подборки. Модуль сам не подписывается на события страницы. Он не меняет DOM и буфер обмена. При замене снимка повторно обработайте новый файл и привяжите решение к текущей версии вложения. Ручную правку редактора сохраняйте отдельно.

## Локальный API

Запускается только командой `photo-credit --serve 7077`. Завершение через Ctrl+C. Значение 0 выбирает свободный порт.

```sh
curl http://127.0.0.1:7077/health
curl --data-binary @examples/07-conflict.jpg -H 'Content-Type: image/jpeg' 'http://127.0.0.1:7077/v1/credit?name=07-conflict.jpg'
```

Выполните запросы во втором терминале из корня исходников. `GET /health` возвращает версию правил. `POST /v1/credit` возвращает HTTP 200 и решение, в том числе при расхождении авторов. В таком случае статус решения — `review`.

| HTTP | Значение |
|---|---|
| 400 | Ошибка чтения запроса |
| 403 | Запрос содержит Origin или неверный Host |
| 404 | Метод или путь не поддерживается |
| 413 | Превышен лимит 64 МиБ |
| 415 | Тип содержимого не поддерживается |
| 422 | Неизвестный формат или ошибка разбора файла |
| 429 | Уже обрабатываются два запроса |

Принимает только содержимое файла с типом image/jpeg, image/tiff, image/png, image/webp или application/octet-stream. Параметр name необязателен. Путь к локальному файлу или URL в теле не обрабатывается. При ошибке формата возможны ответы 415 и 422, при превышении лимита 413. Сервер слушает 127.0.0.1, отклоняет запросы с заголовком Origin и не ведет журнал снимков. Для интеграции веб-страницы используйте модуль браузера. Сервер предназначен для локального тестирования без внешней публикации.
