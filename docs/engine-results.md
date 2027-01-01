# The JavaScript engine on the same floors

Run it yourself: `npm run bench` (three to four minutes). The raw numbers are in [bench/results.json](../bench/results.json). Times are from an Apple M1.

**On all 12 test floors, the rebuilt tile is closer to tiles the engine never read than the best single tile is.** It won every one of the five rounds on every floor. The rival is chosen with hindsight, so nobody could pick a better one by eye.

| Floor | Use | Tiles | Rebuilt | Best single tile | Typical tile | Plain average | Rounds won | Seconds |
|---|---|---|---|---|---|---|---|---|
| Entrance hall, Dresden | development | 90 | 0.83 | 0.79 | 0.75 | 0.85 | 5 of 5 | 4.8 |
| Landing, Butsems floor | test | 21 | 0.98 | 0.97 | 0.97 | 0.98 | 5 of 5 | 2.5 |
| Star floor, Tunis | test | 61 | 0.82 | 0.76 | 0.72 | 0.82 | 5 of 5 | 4.1 |
| Doorway, Tunis | development | 16 | 0.98 | 0.97 | 0.96 | 0.98 | 5 of 5 | 1.3 |
| Compass floor, Tunis | development | 15 | 0.98 | 0.97 | 0.96 | 0.98 | 5 of 5 | 1.7 |
| Cross floor, Tunis | test | 47 | 0.77 | 0.69 | 0.63 | 0.77 | 5 of 5 | 2.9 |
| Doorstep, Perpignan | test | 41 | 0.48 | 0.36 | 0.27 | 0.48 | 5 of 5 | 2.7 |
| Cube floor | test | 84 | 0.83 | 0.79 | 0.71 | 0.83 | 5 of 5 | 4.3 |
| Church floor, Camamu | test | 208 | 0.81 | 0.79 | 0.71 | 0.82 | 5 of 5 | 13.0 |
| Star floor, Rincão | test | 21 | 0.92 | 0.90 | 0.88 | 0.92 | 5 of 5 | 2.2 |
| Carved pavement, Pelotas | test | 37 | 0.60 | 0.53 | 0.44 | 0.61 | 5 of 5 | 2.4 |
| Hexagon pavement, Pelotas | test | 21 | 0.72 | 0.65 | 0.56 | 0.71 | 5 of 5 | 2.1 |
| Crazy pavement, Pelotas | test | 27 | 0.71 | 0.62 | 0.54 | 0.72 | 5 of 5 | 2.6 |
| Red and white pavement, Pelotas | test | 26 | 0.45 | 0.31 | 0.25 | 0.45 | 5 of 5 | 2.5 |
| Church cubes, Itacaré | test | 89 | 0.68 | 0.61 | 0.47 | 0.68 | 5 of 5 | 6.3 |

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
| Fine detail is strengthened to the level of the best-kept tiles | Averaging softens the picture. The score hardly changes, because it ignores contrast |
| Faint lines are strengthened again, where wear can be measured | Most copies have lost them, so the average shows them too pale. On the Dresden floor the best-kept tiles have lines 3.5 times as strong. The score there falls from 0.85 to 0.83, still above the best single tile. [How it was checked](wear-results.md#pale-lines-get-darker-again) |
| Tiles aligned as a group may not drift together | A drawn floor with a plain diagonal lost every tile |
| The search steps over gaps | A row of covered tiles used to cut the floor in two |
| At most 240 tiles are searched and 150 combined | Time |

## How well must the tile be marked?

`npm run bench:marks` marks all 15 floors well, a little off, and plainly wrong.

- **Corners up to about 4% of a tile off were accepted on all 15 floors.** The command does not measure how much sharper an exact mark is.
- **A square of the wrong size was accepted on 2 of 30 tries.** The rest were refused, or doubted with a message.
- **A square shifted by part of a tile is often still right,** because on many floors any square of that size repeats. Where it was not, the result was refused or doubted when the copies did not lie side by side.

The limit for doubt was chosen on these same floors, so expect it to be less exact on others.
