# Brainstorm: a new image processing project

**Date**: 2026-12-31
**Mode**: Ideas for a new product
**Context**: A project that is useful, fun and new. Every idea had to work without big datasets or access to a factory, and be testable in an afternoon.

*These are the first notes, written before anything was built. The [README](../README.md) says what became of them.*

## Recommendation: Urtile (working name)

**Photograph a worn patterned floor and get back the original tile, plus a map of where people walked.**

In an old tiled floor, every tile is a damaged copy of the same design. Each copy lost something different, so together they can still hold the whole thing. "Ur-" means original, as in *Urtext*.

It is the same problem as rebuilding a lost text from flawed manuscripts, and the same rule applies: witnesses should be weighed, not counted.

### Test result

One real photo: the entrance hall of a Dresden apartment building from about 1903. 90 tiles, with the fine mosaic lines rubbed away in the middle.

![A badly worn tile, a plain median of all tiles, and the rebuilt tile](images/rebuilt-tile.png)

The score is the correlation of fine lines with 8 tiles the method never saw (1 is perfect, 0 is chance).

| Method | Score |
|---|---|
| **Weighed rebuild (82 tiles)** | **0.66** |
| Plain average | 0.60 |
| Best single tile | 0.54 |
| Plain median | 0.53 |
| Rebuild turned the wrong way round (control) | 0.16 |
| Random noise (control) | 0.04 |

- The rebuild beat the best single tile on 7 of the 8 unseen tiles.
- Using only the 20 most worn tiles it scored 0.44, against 0.23 for the best of those 20. On that subset, weighing was no better than a plain average.
- With only 3 to 10 tiles the gain over the best single tile was small. It became clear at about 20.

![The floor, and a map of its wear](images/wear-map.png)

Bright areas are the most worn. This came free with the alignment step.

### What the test does not show

- It is **one photo**, taken almost straight on, with a square grid.
- The four corners were marked by hand. Finding the grid automatically is not done.
- The rebuilt picture has its contrast raised to match the best-kept tiles. The score ignores contrast.
- The mirror-image control scored 0.43 (0.45 on the 20 most worn), so part of the recovered pattern is mirror-symmetric and that control cannot separate right from wrong.
- The wear map measures lost detail. That it follows footsteps is a reasonable reading, not something verified.

### Is it new?

| Piece | Exists? | Evidence |
|---|---|---|
| Finding a repeating grid and its typical tile | Yes, since 2000 or earlier | [Liu and Collins](https://www.cs.cmu.edu/~rcollins/Pub/cvpr00.html) |
| Using repeats to restore ancient pottery | Yes, in research | [Eurographics GCH 2022](https://www.tugraz.at/fileadmin/user_upload/Institute/CGV/Projects/Cross_SAVE/_GCH22__Repetitive_Pattern_Reconstruction.pdf), [colour restoration, 2016](https://cris.haifa.ac.il/en/publications/color-restoration-of-scanned-archaeological-artifacts-with-repeti/) |
| AI pattern extractors | Yes, commercial | [Patternful](https://patternful.ai/seamless-pattern-retriever) says missing detail "is rebuilt by the model" |
| **A tool that rebuilds a floor tile only from what the photo shows, marks what is unknown, and maps the wear** | **Not found** | Web and GitHub searches |

The honest claim is "I found no tool that does this", not "nobody has ever done this".

**Is it useful?** A tile maker offers [vintage tile reproduction](https://originalmissiontile.com/custom-tile-reproduction-how-original-mission-tile-reproduces-any-vintage-tile-pattern/) for historic floor repairs and asks customers for a straight-on photo and one showing several repeats. That suggests demand, but no user has been asked.

## All 15 ideas

Novelty: **checked** = web search, **light** = GitHub keywords only, **not checked** = judgement only.

### PM perspective
1. **Urtile**: rebuild a worn tile design from all its copies | Impact: H | Effort: M | checked, not found
2. **Meme family tree**: work out which copy came from which | Impact: M | Effort: M | checked, **taken** ([research](https://arxiv.org/pdf/1801.06510), [tool](https://github.com/PixelsBH/ImageProvenanceGraph))
3. **Where They Gave Up**: photograph library books from the side and see how far readers got | Impact: M | Effort: M | checked, not found. Inspired by [Dirty Books](https://jhna.org/articles/dirty-books-quantifying-patterns-of-use-medieval-manuscripts-using-a-densitometer/)
4. **Faded receipt rescue** | Impact: H | Effort: L | checked, partly taken ([feedscanpp](https://github.com/chazeon/feedscanpp))
5. **Shelf sorter**: fewest moves to put a bookshelf in order | Impact: M | Effort: M | checked, partly taken ([ShelvAR](https://www.fastcompany.com/1745409/hot-librarian-fantasy-new-app-makes-it-even-hotter))

### Designer perspective
6. **Footpath**: map where people walked from floor wear | Impact: M | Effort: L | checked, not found. **Merged into #1**
7. **Napkin**: photograph a wobbly table and learn how many napkin folds fix it | Impact: M | Effort: L | checked, not found
8. **Whiteboard ghosts**: bring back badly erased writing | Impact: M | Effort: L | checked, not found as a tool
9. **Bookmark reader**: page number from a side photo of a book | Impact: L | Effort: M | not checked
10. **Sock pairs**: match a pile of socks | Impact: M | Effort: M | light, **taken** ([SockMatch](https://github.com/KevinBoxuGao/SockMatch))

### Engineer perspective
11. **Evidence view**: click any point of a rebuilt tile to see which real tiles support it | Impact: H | Effort: L | checked with #1. **Merged into #1**
12. **Cable tracer**: tap a plug and see where its cable ends | Impact: H | Effort: H | checked, research only ([HANDLOOM](https://arxiv.org/pdf/2303.08975))
13. **Name that symmetry**: which of the 17 pattern types is your floor? | Impact: L | Effort: M | checked, partly taken ([ornaments](https://github.com/jan-mue/ornaments))
14. **The page beneath**: read pen dents on the next notepad page with a phone torch | Impact: M | Effort: H | not checked
15. **Stitch counter**: count knitting stitches from a photo | Impact: M | Effort: M | light

## Top 5

| Rank | Idea | Why | Main risk | Quick win? |
|---|---|---|---|---|
| 1 | **Urtile** (with 6 and 11) | Passed a real test, clear before and after picture | Angled phone photos may break the alignment | Strategic bet, already de-risked |
| 2 | Where They Gave Up | The funniest story | Modern books may show no visible wear | Test in an afternoon |
| 3 | Napkin | Everyone gets the joke at once | A phone's tilt sensor may do it better | Quick win |
| 4 | Whiteboard ghosts | Easy to score: photograph before and after wiping | Wiped ink may leave nothing; can expose other people's notes | Test in an hour |
| 5 | Cable tracer | Useful to almost everyone | Research systems are only 80% accurate with several identical cables | Strategic bet |

## Assumptions to test before building Urtile

| # | Assumption | Test | Pass |
|---|---|---|---|
| A1 | It works on ordinary phone photos | Photograph 10 different worn floors by hand, at normal angles | Beats the best single tile on at least 7 |
| A2 | The grid can be found from a few taps, or none | Run on the same 10 photos | At least 7 need four taps or fewer |
| A3 | It can say when it doesn't know | Compare its confidence with its errors on unseen tiles | Low confidence marks most of the errors |
| A4 | People want it | Show the before and after to 5 tile owners, restorers or tile makers | 3 offer a floor of their own |

**A1 decides it. If fewer than 5 of 10 floors work, stop.**

## Run the test again

The first test scripts were replaced by the engine in this repository. Run `npm run bench`, and see [engine-results.md](engine-results.md).

## Credit

Floor photo: [Jörg Blobelt, Wikimedia Commons](https://commons.wikimedia.org/wiki/File:20070916355DR_Dresden-L%C3%B6btau_Klingestra%C3%9Fe_7_Fliesen.jpg), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0). The two pictures above are adapted from it and carry the same licence.
