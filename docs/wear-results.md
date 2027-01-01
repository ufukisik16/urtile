# Can the wear map be believed?

Repeat with `npm run bench:wear`.

**On drawn floors, where the true wear of every tile is known, the measure follows it closely: 0.98 to 1.00, where 1 is perfect.** On real floors the truth is not known. There the page shows a map only when the photo can carry one, and otherwise says why not. It showed a map on 6 of the 15 bench floors, and said why not on 9.

![Wear on the Dresden floor](images/page-wear.webp)

Photo: [Jörg Blobelt, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:20070916355DR_Dresden-L%C3%B6btau_Klingestra%C3%9Fe_7_Fliesen.jpg), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The picture carries the same licence.

## Drawn floors

All of them have the same design, with a path of worn lines down the middle. Only the faint lines fade. The bold shapes stay, which is also what the method expects of a real floor.

| Floor | Measured against known wear | Tiles that lost more than half | Truly | Shown? |
|---|---|---|---|---|
| From above | 0.98 | 28 of 100 | 33 | yes |
| At an angle | 0.98 | 19 of 56 | 24 | yes |
| From above, half out of focus | 0.98 | 27 of 100 | 33 | yes |
| At an angle, far end out of focus | 0.99 | 21 of 56 | 24 | yes |
| Small tiles, 45 pixels wide | 1.00 | 30 of 100 | 33 | yes |
| From above, wide path | 0.99 | 47 of 100 | 50 | yes |
| At an angle, wide path | 0.99 | 32 of 56 | 33 | yes |
| From above, very wide path | 0.99 | 57 of 100 | 71 | yes |
| New | | 0 of 100 | 0 | yes |
| New, half out of focus | | 0 of 100 | 0 | no: two measurements disagree |
| Out of focus all over | | 0 of 100 | 33 | no: no sharp edges to tell the blur by |

Where a map was shown, the count was never too high. It was up to 6 tiles too low, and 14 too low on the very wide path. There even the best-kept tiles, which set the scale, had lost some of their lines.

## Real floors

| Floor | Shown? | Tiles that lost more than half |
|---|---|---|
| Entrance hall, Dresden | yes | 64 of 90 |
| Landing, Butsems floor | yes | 1 of 21 |
| Carved pavement, Pelotas | yes | 2 of 37 |
| Compass floor, Tunis | yes | 0 of 15 |
| Hexagon pavement, Pelotas | yes | 0 of 21 |
| Red and white pavement, Pelotas | yes, just | 4 of 26 |
| Star floor, Tunis | no: no sharp edges to tell the blur by | |
| Cube floor | no: two measurements disagree | |
| Doorway and Cross floor, Tunis | no: no faint lines to judge by | |
| Perpignan, Camamu, Rincão, Crazy pavement, Itacaré | no: no faint lines to judge by | |

The red and white pavement is a borderline case. Its trust was 0.799 with the first published version, just under the limit of 0.80, and is 0.85 now. The numbers per tile hardly changed.

Only Dresden shows a clearly worn area. It is one floor, so it is an example and not proof that the map finds worn areas on every floor.

## How it works

1. The rebuilt tile is laid back into the photo, so a new tile and the real one can be compared at the same size and slant.
2. Bold edges stay when a surface wears, but blur softens them. So they tell how blurred the photo is at each tile, and the new tile gets the same blur.
3. What is then still missing from the faint lines counts as wear. The best-kept tiles in the photo set the scale.
4. Each tile is measured twice, on two halves laid out like a chessboard. The halves share no pixels. If they disagree, no map is shown.

## Pale lines get darker again

Where most tiles have lost their faint lines, the average of all tiles shows them pale. The wear measure tells how much stronger they are on the best-kept tiles, so the rebuilt tile gets that strength. Bold edges are left alone. When the wear can't be measured, nothing is changed.

On drawn floors the right answer is known: the tile rebuilt from the same floor without wear. 100% means lines as dark as on that one.

| Floor | Averaged | Then strengthened |
|---|---|---|
| From above | 80% | 82% |
| At an angle | 71% | 72% |
| From above, half out of focus | 71% | 77% |
| At an angle, far end out of focus | 61% | 67% |
| Small tiles, 45 pixels wide | 74% | 90% |
| From above, wide path | 57% | 75% |
| At an angle, wide path | 42% | 64% |
| From above, very wide path | 36% | 70% |

- **It helps most where most tiles are worn, and it never made lines too dark here.** They stay somewhat paler than the truth.
- **Clear lines gain little.** When a line is strong enough to count as a bold edge, it is left alone.
- **On the Dresden floor** the lines of the best-kept tiles were 3.1 times as strong as those of the average. Afterwards they are 0.87 times as strong as those of the rebuilt tile, so there it goes slightly too far.
- **Noise gets stronger too.** With few tiles more of it is left, so the strengthening stops at half the square root of the number of tiles: 2 times for 16 tiles, 4.7 times for 90.
- **No lines are added.** What is gone from every tile stays gone.

Everything else in this document is measured on the average, before this step.

## What was tried and dropped

These versions are gone, so their numbers cannot be repeated.

- **Fine detail alone.** It follows known wear at only 0.47 when half the photo is out of focus. This one is still printed by the bench.
- **Evening out the contrast first.** It made worn tiles look better kept than they were, and counted 18 tiles where 33 had lost more than half.
- **Showing a map for lines under 2 grey levels.** It called 67 of 89 tiles on the Itacaré floor worn. Those lines were only soft halos round the bold shapes.
- **Two halves that shared their blur estimate.** A review pointed out that a shared mistake looks like agreement. With separate estimates, the red and white pavement dropped to the limit.

## What this does not show

- The limits for showing a map were chosen on these same floors.
- The map shows lost lines. Dirt, glare and repairs can hide lines too.
- "Best kept" means best in this photo. If the whole floor is worn, the map cannot tell.

## The Proof view

![One spot of the rebuilt Dresden tile, next to the same spot on twelve real tiles](images/page-proof.webp)

This picture is made from the same photo as the one at the top and carries the same licence.

Picking a spot counts the real tiles that still show its faint lines. Bold edges do not count, because worn tiles have them too. To learn what chance would give, the bench also compares each spot with wrong spots. Wrong spots matched on 0% to 5% of the tiles.

The right spot matched on 12% to 100%, depending on the floor. A low number means that few single tiles show the lines, and the rebuilt tile shows them only because many tiles were combined.
