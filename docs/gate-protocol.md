# Gate protocol: does Urtile work on ordinary floor photos?

Written 2026-12-31, **before any of these floors were rebuilt**. This replaces the "10 of your own phone photos" test in the brainstorm: the photos come from Wikimedia Commons instead.

## Which photos count

Chosen by looking at the photos only, never at results. A photo is eligible if:

1. It shows a real floor, under an open licence.
2. At least 20 whole tiles of the same design can be seen.
3. The floor is flat, so one straightening step can fix the angle.

The first 10 eligible photos in the download list are used. The Dresden floor from the brainstorm is not counted, because the method was developed on it. If fewer than 10 are eligible, the pass marks scale down in proportion.

## Method

- The four corners of **one** tile are marked by hand. The code finds the other tiles itself. This is what a user would do. (Changed before any run: the first draft had the user mark the whole area and count the tiles.)
- The code and its settings are the same for every floor. Nothing is tuned per floor.
- About 1 in 10 tiles, and at least 4, are held out by position before anything runs. The rebuild never sees them.
- **Score:** correlation of fine detail with the held-out tiles, as in the brainstorm.
- **A floor passes if** the rebuild scores higher than the best single tile, and higher than the same rebuild turned the wrong way (when the design has a wrong way).

### Details fixed after seeing the photos, before running anything

- **One photo per floor.** Two photos of the same floor count once.
- **A "tile" is the smallest piece that repeats.** On a cube pattern that is one cube, even if the factory pressed several cubes into one slab.
- **The whole tile is scored**, apart from a 6% margin where the grout is. The brainstorm score left out strong edges, which would leave nothing to score on a plain geometric design.
- **"Best single tile" is chosen with hindsight**: whichever tile scores best on the held-out tiles. No user could pick it that well, so this makes the test harder.
- Up to 90 degree turns are tried for each tile, since real tiles are often laid turned.
- Eligible, in list order: 3, 7, 11, 20, 49, 51, 55, 57, 59, 60 (the ten that count), then 61 and 62 as extras that do not count.
- Floors 9 and 10 looked eligible at first, but measuring showed only 16 and 15 whole tiles. They were dropped before any run.
- **Development floors:** the code may be adjusted on Dresden, 9 and 10 only. It is then frozen and run on the ten.
- Not eligible: 2, 5, 6, 8, 12, 13, 22, 23, 24, 50, 54, 56, 58 (not a floor, too few whole tiles, or the same floor as another photo). 21, 34 and 37 could not be downloaded.

## Pass marks

| Floors passed, out of 10 | Decision |
|---|---|
| 7 or more | Build it |
| 5 or 6 | Build it, but only for the kind of floor that works, and say which |
| 4 or fewer | Stop |

Failures are reported along with the passes.
