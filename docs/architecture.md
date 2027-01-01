# Architecture

**Shape:** one static page. The engine runs in a Web Worker in the person's browser. There is no server.

```
src/engine/   pure TypeScript, no browser APIs, no dependencies
  pixels      blur, resize, colour planes, light removal
  geometry    homography: solve, fit, apply
  grid        one marked tile in, every copy out
  register    fine alignment of each copy
  combine     copies in, one tile out, as clear as the clearest copies
  lay         the new tile back into the photo, in the contrast and light of each place
  evidence    what the real tiles show at one spot
  wear        how much of its faint lines each tile has lost, and giving them back their strength
  index       the whole run, with progress events
src/save/     files to take away, also without browser pages or dependencies
  pixels      enlarge smoothly, compress without loss
  png, pdf    write the two formats by hand
  words       the text on a print and the photo credit
src/worker    runs the engine and passes messages
src/ui        the page
  stage       the photo: zoom, corners, spreading tiles, wipe
  cut         small straightened pictures of tiles
  pattern     the new floor from straight above
  evidence    the views Proof and Wear
  save        the view Save
bench/        scores the engine on the test floors, in Node
research/     the Python engine that passed the gate, kept as a reference
```

## Decisions

| # | Decision | Why | Cost |
|---|---|---|---|
| AD-1 | Write the engine by hand, without OpenCV | OpenCV for the web is several megabytes, and the hand-written steps are the point of the project | More code to test |
| AD-2 | The engine never touches the page or the browser | The same code runs in the page, the tests and the bench, so the published scores are the product's scores | Pixels are passed in as plain arrays |
| AD-3 | Compare tiles in light and colour, after removing uneven light | Shadows and lamps change brightness more than hue. Floor 3 failed on grey alone | Three planes to compare instead of one |
| AD-4 | Combine with an average that trusts a pixel less where it strays from the other tiles | Stains, cracks and stray grout fade out. Weights per tile were tried and dropped, see [engine-results.md](engine-results.md) | It does not raise the score, only the look |
| AD-5 | No framework in the page | One screen with one flow | Hand-written state handling |
| AD-6 | Fonts and samples ship with the site | The page must make no outside requests | A larger download |
| AD-7 | A security policy in the built page forbids sending | That the photo never leaves the device is then enforced by the browser, not just promised | Nothing can be fetched either, so samples load as images. The worker must be started from a blob, because the policy does not reach a worker loaded from a file |
| AD-8 | Doubt a result when the copies do not lie side by side | A square marked across two tiles still finds lookalikes and gives a clean picture of nonsense. `npm run bench:marks` shows how well this separates good marks from bad ones | The person can still ask to see the result |
| AD-9 | Show a wear map only when the photo can carry it | Blur, distance and photo noise look like wear. See [wear-results.md](wear-results.md) | Many floors get a plain "can't tell" |
| AD-10 | Write PDF and PNG by hand | Both need only a few parts, and the real size must be exact. PDF libraries are several times larger than all the page's code | Text in the PDF is limited to Western European letters |
| AD-11 | Strengthen each layer of detail to what the clearest copies show, and match contrast, colour and shadow where a tile is laid | A plain average looked softer and paler than a well-kept floor | The run takes about a third longer. Carved floors still come out softer |

## Checks

- Unit tests use answers worked out by hand or made by drawing a known tile, never by running the engine first. `test/drawn-floor.ts` draws the floors.
- `npm run bench` scores all test floors against tiles the engine never read. See [engine-results.md](engine-results.md).
- `npm run bench:laid` compares the new floor with the real one. See [engine-results.md](engine-results.md#does-the-new-floor-look-like-the-real-one).
- `npm run bench:wear` checks the wear map on floors whose wear is known. See [wear-results.md](wear-results.md).
- `npm run test:page` uses the built page in Chromium, by mouse, touch and keyboard, and its main steps in Firefox and WebKit. It fails on any request to another site.
