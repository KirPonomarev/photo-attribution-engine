# Иллюстрации для демо

Файл `assets/demo.png` содержит сетку из 16 черно-белых иллюстраций. Первые 14 используются по порядку списка `tests/corpus.json`. Изображение и тестовые метаданные независимы. Источник композиции второго кадра — утвержденный макет Photo Attribution Engine 06 Trace.

Запрос для ImageGen сохранен дословно.

```text
Use case: image asset for a photo inspector. Extract the black and white press microphones photograph in the supplied software mockup as the SECOND rectangle (first row, second column) in a 4x4 edge-to-edge rectangular atlas of 16 unique BLACK AND WHITE editorial sample photographs. The result is just a landscape photographic atlas, without the UI, without words or symbols. Landscape canvas, approx 3:2. Grid MUST be exactly FOUR equal-width columns by FOUR equal-height rows, each tile 25% of width by 25% of height, fully touching edge to edge, NO GAPS, ZERO margins, ZERO borders, no labels, no contact sheet numbers. Each tile is its own complete high quality reportage photograph with a different story. Photorealistic 35mm high-contrast black and white silver gelatin photojournalism with proper blacks, white highlights, fine detail. Important: first row second column must precisely recreate the reference's striking shot of four microphones and press photographers with one strong flash at upper right, shallow focus, empty podium, same composition and lighting as the input photo, most important tile. Each photo is tightly composed around the center so it can also work as a small thumbnail. No recognizable public figures, no logos or text, no interface elements anywhere.
Row 1 left to right: archive press shot of a massive steel truss bridge in low fog; that exact reference microphones photograph; mid-century government facade with stone columns and low sun; pair of silhouetted suited delegates walking away under a huge concrete arch.
Row 2 left to right: dramatic view overhead of commuters at a zebra crossing; wind-whipped white flags in front of an office tower; photojournalist in profile aiming an SLR toward a press event; an empty legislative assembly hall with curved tiers of empty seats.
Row 3 left to right: a train pulling into a monumental industrial station; mountainous horizon with a sun shaft and clouds; close up of hands on a mechanical typewriter; fishing trawler in rough ocean.
Row 4 left to right: big passenger jet on approach over runway; giant satellite dishes in a field; empty sports stadium under floodlights; shadow on the steps of a modern art museum. 
Each photograph is its own cinematic landscape tile. EXACT FOUR BY FOUR uniform regular matrix, never merge photos together, never vary the tile size. Crop away all software UI and text.
```
