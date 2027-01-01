# Gate results

Run once on 2026-12-31, with the engine and the [rules](gate-protocol.md) frozen beforehand. This repository was published as a single commit, so its history does not show that order.

**9 of 10 floors passed, so the decision is to build it.** Both extra floors passed too.

Scores are the likeness of fine detail to tiles that were kept out of the rebuild. 1 is perfect.

| # | Floor | Tiles used | Rebuilt | Best single tile (picked with hindsight) | Typical single tile | Plain average | Result |
|---|---|---|---|---|---|---|---|
| 3 | Landing with a Butsems floor (steep, two medallions) | 41 | 0.51 | 0.93 | 0.48 | 0.58 | **Fail** |
| 7 | Star floor, Tunis (steep) | 61 | 0.81 | 0.75 | 0.71 | 0.82 | Pass |
| 11 | Cross floor, Tunis | 50 | 0.65 | 0.58 | 0.53 | 0.65 | Pass |
| 20 | Doorstep cubes, Perpignan (half cemented over) | 41 | 0.43 | 0.38 | 0.26 | 0.43 | Pass |
| 49 | Cubes, place not stated | 84 | 0.75 | 0.72 | 0.65 | 0.75 | Pass |
| 51 | Church floor, Camamu, Brazil (very steep) | 248 | 0.78 | 0.73 | 0.65 | 0.78 | Pass |
| 55 | Star floor, Rincão, Brazil (hard shadow) | 21 | 0.94 | 0.91 | 0.88 | 0.94 | Pass |
| 57 | Pavement, Pelotas, Brazil (carved, very steep) | 38 | 0.61 | 0.51 | 0.43 | 0.62 | Pass |
| 59 | Pavement, Pelotas (stained) | 19 | 0.74 | 0.65 | 0.53 | 0.73 | Pass |
| 60 | Pavement, Pelotas (dim) | 27 | 0.67 | 0.57 | 0.52 | 0.67 | Pass |
| 61 | Pavement, Pelotas (extra) | 27 | 0.50 | 0.32 | 0.26 | 0.49 | Pass |
| 62 | Church cubes, Itacaré, Brazil (extra) | 99 | 0.64 | 0.59 | 0.44 | 0.64 | Pass |

![The grid found on each floor from one marked tile](images/gate-grids.jpg)

Green tiles were used. Red ones were found, then rejected.

Photos: floor 3 CamillaStrong; 7 and 11 Youssefbensaad; 20 Drong~commonswiki; 49 CapozziBruno; 51 Carlotajoaquina9; 55 Elizênio; 57, 59, 60 and 61 Eugenio Hansen, OFS; 62 Friduxa. All are from Wikimedia Commons and were made smaller and drawn on. The README has the [source and licence of each](../README.md#the-floors).

## What we learned

1. **One marked tile is enough.** The grid was found on all 12 floors.
2. **Floor 3 failed because of turns.** Its blue and brown medallions look alike in grey, so some tiles were turned the wrong way. Matching in colour should fix it. Floor 3 is now a development floor, so fixing it does not count as passing the gate.
3. **Weighing the tiles barely helps.** The weighed rebuild and a plain average scored within 0.01 of each other on 11 of the 12 floors, and the average was better on floor 3. Weighing made a clear difference only on the faint lines of the Dresden floor (0.66 against 0.60 in the first test, which scored those lines alone). Do not advertise weighing as the reason it works.
4. **Some wrong tiles get in.** On floor 62 a few pieces of the border were accepted, and on floor 20 a few cells sit on bare cement.

## Limits of this test

- The protocol says tiles are held out before anything runs. In fact they were set aside after the search and alignment, and before the rebuild.
- The tile on each floor was marked during development, so marking by other people is untested.
- Only 4 to 10 tiles were held out on most floors, so small differences mean little.
- Four of the twelve photos are by one photographer in Pelotas, Brazil, and two are by one photographer in Tunis. The floors are not a random sample.
- Most floors are dirty or scratched rather than worn away. Dresden is still the only strong example of a design recovered after its detail was rubbed off most tiles.

**Next:** [engine-results.md](engine-results.md) has the scores of the JavaScript engine that came after this.
