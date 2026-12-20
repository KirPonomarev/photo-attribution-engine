# Photo Attribution Engine

**[Try the demo](https://kirponomarev.github.io/photo-attribution-engine/)** · [Download for macOS, Windows or a browser](https://github.com/KirPonomarev/photo-attribution-engine/releases/latest) · [Русский](../README.md)

An offline desktop and browser tool for editorial photo credits. It reads IPTC IIM, XMP and EXIF, compares the creator and supplier fields, and shows the evidence behind each decision. The interface is in Russian. The SDK and CLI return structured results with stable field names and reason codes.

Each of the [14 Wikimedia Commons photographs](PHOTOS.md) has its own credit. Click the image to see the caption and license or copy the attribution. The sample agency metadata is synthetic. The Porto Alegre rescue photo is by Julio Ferreira / PMPA.

## Reviewing real files

Select **Файл → Проверить фото галереи** to analyze the actual JPEGs. The app compares each file with 14 local Wikimedia Commons credits by SHA-256. A match can supply a draft when metadata is missing. A discrepancy leaves both credit and suggestion empty until you choose a source or enter a credit. The app does not search online. For other photos a creator alone is enough for an editable draft. Bulk copy skips unconfirmed drafts.

## The interesting case

Choose `07-conflict.jpg` in the file list and select **Трассировка** (Trace). Both credit fields name Reuters, but IPTC and XMP name different photographers. Picking the first would produce a plausible, potentially wrong attribution. The engine returns `review`, sets `credit` to `null` and preserves both records. Bulk copy skips the photo until an editor confirms a choice.

![Two conflicting creator fields and the resulting review decision](images/trace.png)

## Getting started

- **Browser** — open the demo above, or download the [single HTML file](https://github.com/KirPonomarev/photo-attribution-engine/releases/download/v0.3.0/Photo-Attribution-Engine.html) for offline use. Drop a JPEG, TIFF, PNG or WebP file up to 64 MiB. Photos are processed locally. The tool does not write to the original files or publish to a CMS.
- **macOS on Apple Silicon** — open the [DMG](https://github.com/KirPonomarev/photo-attribution-engine/releases/download/v0.3.0/Photo-Attribution-Engine-macOS-arm64.dmg), drag the app to Applications and eject the disk image. Launch the installed copy from Applications. The app is ad hoc signed and has not been notarized by Apple.
- **Windows x64** — run [Setup.exe](https://github.com/KirPonomarev/photo-attribution-engine/releases/download/v0.3.0/Photo-Attribution-Engine-Windows-x64-Setup.exe) to install for the current user. Launch from Start and uninstall from Settings. The installer has no publisher signature.
- [Installer checksums](https://github.com/KirPonomarev/photo-attribution-engine/releases/download/v0.3.0/INSTALLERS-SHA256.txt) · [Portable ZIPs](https://github.com/KirPonomarev/photo-attribution-engine/releases/tag/v0.3.0) · [Installation tests](https://github.com/KirPonomarev/photo-attribution-engine/actions/workflows/installers.yml)
- **Developers** — use Node.js 22+ for the core, or Node.js 24 to build the desktop app. From a source checkout run

```sh
npm ci --ignore-scripts
npm run build
node dist/photo-credit.cjs --json examples/07-conflict.jpg
npm run check
```

## Design

1. Read the file signature and extract relevant metadata. Preserve field paths, values and available encoding information.
2. Apply a versioned [editorial policy](../rules/editorial.json). Creator, required credit, source and copyright holder can refer to different parties. The five provider profiles are examples and must be checked against each outlet's agreements.
3. Return `ready`, `review` or `blocked`. Only `ready` supplies a machine-usable `credit`. Use `suggestion` solely as a draft for human review.
4. Batch processing is bounded. Byte-identical files share extraction within a batch. The policy runs separately per filename. Web Workers, Node.js workers, the CLI and the loopback HTTP service use the same decision logic.

## Evidence

[14 synthetic examples](../tests/corpus.json) yield 8 ready, 4 requiring review and 2 blocked. All expected decisions matched. An [independent IPTC reference file](../reports/iptc-2024.1.json) checks agreement across three creator fields. [Benchmarks](../reports/benchmark.json) measure in-memory parsing and decision time only. Production accuracy and time saved by editors still require a field study.

[CI results](https://github.com/KirPonomarev/photo-attribution-engine/actions/workflows/check.yml) · [Release history](https://github.com/KirPonomarev/photo-attribution-engine/releases) · [Third-party notices](../THIRD_PARTY_NOTICES.md) · [Kirill Ponomarev](https://kirillponomarev.ru/)

## License

[MIT](../LICENSE) · © 2026 Kirill Ponomarev. [Demo photographs](PHOTOS.md), third-party libraries and JetBrains Mono retain [their own licenses](../THIRD_PARTY_NOTICES.md).
