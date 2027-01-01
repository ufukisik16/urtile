# The JavaScript engine on the same floors

Run it yourself: `npm run bench` (three to four minutes). The raw numbers are in [bench/results.json](../bench/results.json). Times are from an Apple M1.

**On all 12 test floors, the rebuilt tile is closer to tiles the engine never read than the best single tile is.** It won every one of the five rounds on every floor. The rival is chosen with hindsight, so nobody could pick a better one by eye.

| Floor | Use | Tiles | Rebuilt | Best single tile | Typical tile | Plain average | Rounds won | Seconds |
|---|---|---|---|---|---|---|---|---|
| Entrance hall, Dresden | development | 90 | 0.83 | 0.79 | 0.75 | 0.85 | 5 of 5 | 5.8 |
| Landing, Butsems floor | test | 21 | 0.98 | 0.97 | 0.97 | 0.98 | 5 of 5 | 2.4 |
| Star floor, Tunis | test | 61 | 0.82 | 0.76 | 0.72 | 0.82 | 5 of 5 | 4.9 |
| Doorway, Tunis | development | 16 | 0.98 | 0.97 | 0.96 | 0.98 | 5 of 5 | 2.2 |
| Compass floor, Tunis | development | 15 | 0.98 | 0.97 | 0.96 | 0.98 | 5 of 5 | 2.9 |
| Cross floor, Tunis | test | 47 | 0.77 | 0.69 | 0.62 | 0.77 | 5 of 5 | 3.8 |
| Doorstep, Perpignan | test | 41 | 0.48 | 0.36 | 0.27 | 0.48 | 5 of 5 | 3.1 |
| Cube floor | test | 84 | 0.83 | 0.79 | 0.71 | 0.83 | 5 of 5 | 5.4 |
| Church floor, Camamu | test | 208 | 0.81 | 0.79 | 0.71 | 0.82 | 5 of 5 | 16.4 |
| Star floor, Rincão | test | 21 | 0.92 | 0.90 | 0.88 | 0.92 | 5 of 5 | 3.7 |
| Carved pavement, Pelotas | test | 37 | 0.60 | 0.53 | 0.44 | 0.61 | 5 of 5 | 3.2 |
| Hexagon pavement, Pelotas | test | 21 | 0.72 | 0.65 | 0.56 | 0.71 | 5 of 5 | 3.2 |
| Crazy pavement, Pelotas | test | 27 | 0.71 | 0.62 | 0.54 | 0.72 | 5 of 5 | 5.6 |
| Red and white pavement, Pelotas | test | 26 | 0.45 | 0.31 | 0.25 | 0.45 | 5 of 5 | 5.1 |
| Church cubes, Itacaré | test | 89 | 0.68 | 0.61 | 0.47 | 0.68 | 5 of 5 | 7.3 |

Scores are the likeness of fine detail to hidden tiles. 1 is identical.

## How a floor is scored

1. The engine finds all tiles. They are dealt into five groups. The marked tile is never in a group, because a person points at it.
2. One group is hidden. The engine runs again and never reads those tiles.
3. The rebuilt tile is compared with the hidden tiles. So is every single tile the engine did read.
4. Steps 2 and 3 are repeated for each group, and the scores are averaged.

This is stricter than the [gate](gate-results.md), which hid one group and let the search step see it. The scores of the two are not comparable.

## What these numbers do not show

- **These 12 floors are no longer unseen.** The one clean test was the gate, run once on the Python engine. This engine was improved while looking at these floors.
- **Floor 3 (the landing) passes because it was used to fix the colour problem.** Its pass is not independent evidence.
- **A plain average scores the same or slightly better.** What does the work is finding and aligning the copies.
- **Which tiles count is the engine's own choice.** A piece it rejects, such as a border, is not used to judge it.
- **The lead is small on clean floors.** Where every tile is well kept, one good tile is almost as good as the rebuilt one.

## What changed after the gate, and why

| Change | Why |
|---|---|
| Compare tiles in colour, not just grey | Floor 3 had tiles turned the wrong way and failed the gate |
| No weights per tile | They made no clear difference, so they were not worth explaining |
| Kept the step that fades stains | It does not raise the score. `npm test` shows it brings true colours back where stains overlap |
| Each layer of detail gets the strength it has on the clearest tiles | Distant and blurred tiles made the average soft and pale. The score hardly changes, because it ignores contrast |
| New tiles are laid with the contrast, colour and shadows of their place | On well-kept floors the new floor looked worse than the real one. [Checked below](#does-the-new-floor-look-like-the-real-one) |
| Faint lines are strengthened again, where wear can be measured | Most copies have lost them, so the average shows them too pale. On the Dresden floor the best-kept tiles have lines 3.1 times as strong. The score there falls from 0.85 to 0.83, still above the best single tile. [How it was checked](wear-results.md#pale-lines-get-darker-again) |
| Tiles aligned as a group may not drift together | A drawn floor with a plain diagonal lost every tile |
| The search steps over gaps | A row of covered tiles used to cut the floor in two |
| At most 240 tiles are searched and 150 combined | Time |

## Does the new floor look like the real one?

`npm run bench:laid` lays the new tile back into the photo and compares it with the real tile in each place. Bold shapes do not wear, so they should be just as strong: 1 is the same. The table shows the range that holds the middle 8 of 10 tiles.

| Floor | Contrast, first version | Contrast now | Colour, first version | Colour now |
|---|---|---|---|---|
| Entrance hall, Dresden | 0.88 to 1.05 | 0.98 to 1.09 | 0.90 to 1.17 | 0.96 to 1.08 |
| Landing, Butsems floor | 0.94 to 1.09 | 1.02 to 1.06 | 0.93 to 1.10 | 1.01 to 1.04 |
| Star floor, Tunis | 0.87 to 1.09 | 0.97 to 1.02 | 0.49 to 1.30 | 0.90 to 1.03 |
| Doorway, Tunis | 0.87 to 1.11 | 0.98 to 1.00 | 0.50 to 1.47 | 0.89 to 1.01 |
| Star floor, Rincão | 0.84 to 1.20 | 0.94 to 1.03 | 0.92 to 1.08 | 0.99 to 1.01 |
| Carved pavement, Pelotas | 0.80 to 1.05 | 0.93 to 1.05 | 0.83 to 1.16 | 0.99 to 1.02 |

These are the six floors on the page. Colour stays wrong on one of the others: on the church floor in Camamu it is 0.46 to 1.08.

- **Shadow edges stay sharp.** A shadow runs across a tile, and a stain mostly lies inside it. That is how the two are told apart, so a large stain that crosses two sides of a tile can still leave a faint mark.
- **Carved floors stay softer than the photo.** The bright rims of raised lines fall differently on every tile, so they average away.

## How well must the tile be marked?

`npm run bench:marks` marks all 15 floors well, a little off, and plainly wrong.

- **Corners up to about 4% of a tile off were accepted on all 15 floors.** The command does not measure how much sharper an exact mark is.
- **A square of the wrong size was accepted on 2 of 30 tries.** The rest were refused, or doubted with a message.
- **A square shifted by part of a tile is often still right,** because on many floors any square of that size repeats. Where it was not, the result was refused or doubted when the copies did not lie side by side.

The limit for doubt was chosen on these same floors, so expect it to be less exact on others.
