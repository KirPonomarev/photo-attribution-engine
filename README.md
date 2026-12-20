# Photo Attribution Engine

**[Скачать для macOS · Apple Silicon](https://github.com/KirPonomarev/photo-attribution-engine/releases/download/v0.3.0/Photo-Attribution-Engine-macOS-arm64.dmg)** · **[Скачать для Windows · x64](https://github.com/KirPonomarev/photo-attribution-engine/releases/download/v0.3.0/Photo-Attribution-Engine-Windows-x64-Setup.exe)** · [Открыть демо](https://kirponomarev.github.io/photo-attribution-engine/) · [Разбор проекта](https://kirponomarev.github.io/photo-attribution-engine/case/) · [English](docs/README.en.md)

[![Проверка ядра и интерфейсов](https://github.com/KirPonomarev/photo-attribution-engine/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/KirPonomarev/photo-attribution-engine/actions/workflows/check.yml) [![Проверка опубликованных файлов](https://github.com/KirPonomarev/photo-attribution-engine/actions/workflows/release.yml/badge.svg)](https://github.com/KirPonomarev/photo-attribution-engine/actions/workflows/release.yml) · Версия 0.3.0 · Правила 1.1.0

**Photo Attribution Engine собирает фотокредиты по метаданным снимка и показывает, откуда взялись имя автора и агентство.**

В седьмом примере IPTC и XMP указывают одно агентство, Reuters, и двух разных фотографов. В IPTC записана Анна Соколова, в XMP — Илья Орлов. Если выбрать первое имя автоматически, в публикацию может попасть неверная подпись.

Утилита показывает обе записи и оставляет выбор редактору. До подтверждения этот снимок пропускается при массовом копировании. В API поле `credit` остается пустым.

![Трассировка кадра 07. Два имени, одна редакционная проверка, поле credit пустое](docs/images/trace.png)

*Снимок в окне трассировки — Jhovanni Solano / USDA Forest Service. [Источник и условия](https://commons.wikimedia.org/wiki/File:Angeles_National_Forest_firefighters_at_the_Eaton_Fire_on_21_January_2025.jpg).*

## Попробовать за минуту

Откройте [демо в браузере](https://kirponomarev.github.io/photo-attribution-engine/). Снимки обрабатываются на устройстве. После загрузки страницы для анализа не требуется интернет. Оригиналы остаются без изменений.

В демо [14 репортажных снимков с Wikimedia Commons](https://kirponomarev.github.io/photo-attribution-engine/photos/). Нажмите на фото, чтобы увидеть автора, дату и лицензию. Фотокредит внизу окна рассчитан по учебным данным.

1. **Кадр 02** открывается первым. Наведите указатель на `Mila Rowe` и `Reuters`. Подсветка связывает каждую часть подписи с полем XMP.
2. **Кадр 07** выберите по имени файла или через фильтр «Проверить». Откройте «Трассировка» → «Проверить…». Пока вы не подтвердите имя, массовое копирование пропустит этот кадр.
3. **Свой файл** перетащите в окно. Подойдут JPEG, TIFF, PNG и WebP до 64 МиБ на снимок. В выгрузке из мессенджера нужные поля могут отсутствовать.

![Просмотр снимка и полей XMP рядом с журналом обработки](docs/images/inspector.png)

*Эвакуация жителей Порту-Алегри, 4 мая 2024 года. [Julio Ferreira / PMPA](https://commons.wikimedia.org/wiki/File:IBPA_133950_-_Guarda_Municipal_efetua_resgate_de_moradores_no_centro_-_2024-05-04_-_Julio_Ferreira-PMPA.jpeg).*

## Проверить реальные метаданные

Выберите **Файл → Проверить фото галереи**. На кадре 02 в EXIF стоит Pedro Piegas / PMPA, а в [карточке муниципалитета](https://bancodeimagens.portoalegre.rs.gov.br/imagem/133950) — Julio Ferreira / PMPA. «Проверить…» показывает оба варианта. Выберите источник или введите свою строку. До подтверждения подпись нельзя скопировать через меню.

![Выбор между EXIF и локальной записью Wikimedia Commons](docs/images/catalog.png)

Для своих снимков достаточно имени автора в IPTC, XMP или EXIF. Если агентство неизвестно, утилита предлагает черновик. При отсутствии данных можно открыть оригинал или ввести подпись вручную. Сверка с Wikimedia Commons работает офлайн для точных копий 14 снимков из галереи. Поиска по изображению в интернете нет.

## Скачать 0.3.0

| Вариант | Как запустить |
|---|---|
| [Автономный HTML](https://github.com/KirPonomarev/photo-attribution-engine/releases/download/v0.3.0/Photo-Attribution-Engine.html) | Сохраните один файл и откройте его в браузере |
| [macOS · Apple Silicon · DMG](https://github.com/KirPonomarev/photo-attribution-engine/releases/download/v0.3.0/Photo-Attribution-Engine-macOS-arm64.dmg) | Откройте DMG, перетащите приложение в «Программы» и запустите оттуда |
| [Windows · x64 · Setup.exe](https://github.com/KirPonomarev/photo-attribution-engine/releases/download/v0.3.0/Photo-Attribution-Engine-Windows-x64-Setup.exe) | Запустите установщик. Приложение появится в меню «Пуск». Права администратора не нужны |
| [SDK и CLI](https://github.com/KirPonomarev/photo-attribution-engine/releases/download/v0.3.0/photo-attribution-engine-0.3.0.tgz) | Локальный npm-пакет для Node.js 22+ · [Инструкция](docs/API.md) |

На Mac используется локальная подпись без нотариального заверения Apple. Сборка для Windows без подписи издателя. Если система ограничивает запуск, используйте [браузерную версию](https://kirponomarev.github.io/photo-attribution-engine/).

[Установка и удаление](docs/APP.md) · [SHA-256 установщиков](https://github.com/KirPonomarev/photo-attribution-engine/releases/download/v0.3.0/INSTALLERS-SHA256.txt) · [Проверка установки](https://github.com/KirPonomarev/photo-attribution-engine/actions/workflows/installers.yml) · [ZIP для Mac](https://github.com/KirPonomarev/photo-attribution-engine/releases/download/v0.3.0/Photo-Attribution-Engine-macOS-arm64.zip) · [ZIP для Windows](https://github.com/KirPonomarev/photo-attribution-engine/releases/download/v0.3.0/Photo-Attribution-Engine-Windows-x64.zip)

[Скачать документацию и демо одним архивом](https://github.com/KirPonomarev/photo-attribution-engine/releases/download/v0.3.0/Photo-Attribution-Engine-docs.zip) · [Контрольные суммы](https://github.com/KirPonomarev/photo-attribution-engine/releases/download/v0.3.0/SHA256SUMS.txt) · [Все версии](https://github.com/KirPonomarev/photo-attribution-engine/releases) · [Руководство](docs/APP.md)

## Из исходников

Для ядра нужен Node.js 22 или новее. Для сборки настольных приложений используйте Node.js 24. Команды выполняются из корня проекта.

```sh
npm ci --ignore-scripts
npm run build
node dist/photo-credit.cjs --demo --explain
node dist/photo-credit.cjs --json examples/07-conflict.jpg
```

Откройте `dist/Photo-Attribution-Engine.html`. Первичная установка зависимостей требует доступа к реестру npm или заполненного кеша. Собранное приложение работает офлайн.

## Как принять решение

| Статус | Что получает редактор | Что доступно для автоматической вставки |
|---|---|---|
| `ready` | Согласованный фотокредит и его источники | `credit` |
| `review` | Расхождение, сложный кредит или слабый признак | `null`, возможен черновик `suggestion` |
| `blocked` | Причина отсутствия подписи или ошибка чтения | `null` |

Профиль учитывает РИА Новости, ТАСС, Reuters, Getty Images и Shutterstock. «Фотохроника ТАСС» оформляется отдельно. Это демонстрационные правила. Перед внедрением их надо сопоставить с требованиями поставщиков. Метаданные сами по себе не подтверждают права на публикацию.

## Что проверено

На [14 синтетических файлах](tests/corpus.json) совпали все ожидаемые решения. **8** подписей готовы, **4** требуют проверки, у **2** недостаточно данных. Ошибочных автоподстановок в этой выборке нет. Отдельно проверено чтение трех полей автора на [эталоне IPTC 2024.1](reports/iptc-2024.1.json). Точность на редакционном архиве и экономию рабочего времени еще предстоит измерить.

```sh
npm run check
npm run test:browser
npm run format:check
```

`npm run check` собирает пакет, выполняет тесты, сверяет разметку и запускает бенчмарк. Тест браузерного SDK использует временный профиль Chrome. Путь к Chrome задается через `CHROME_BIN`. Зависимости и команды для интерфейса приведены в [инструкции](docs/APP.md).

## Инженерная документация

- [Архитектура и пять проектных решений](docs/ARCHITECTURE.md) — извлечение данных, выбор подписи, очередь, адаптеры и сверка с каталогом.
- [CLI, TypeScript SDK, Web Workers и локальный HTTP API](docs/API.md) — команды, формат ответа и интеграция.
- [Контроль качества](docs/QUALITY.md) — точность по полям, сравнение правил, медиана и P95.
- [Демонстрационные файлы](docs/DEMO.md) — что искать в каждом примере и откуда взялись изображения.
- [Сборка и выпуск](docs/RELEASE.md) · [История версий](CHANGELOG.md) · [Сторонние компоненты](THIRD_PARTY_NOTICES.md).

Автор — [Кирилл Пономарев](https://kirillponomarev.ru/). Это самостоятельная утилита. В комплект не входят браузерное расширение редакции, доступ к рабочей CMS и отправка материалов на публикацию. Пакет предназначен для локальной установки из архива.

## Лицензия

[MIT](LICENSE) · © 2026 Кирилл Пономарев. [Фотографии](docs/PHOTOS.md) распространяются на условиях их авторов. Для сторонних библиотек и шрифта JetBrains Mono действуют [их собственные лицензии](THIRD_PARTY_NOTICES.md).
