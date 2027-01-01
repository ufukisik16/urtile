# Urtile

[![A photo of a worn floor: 90 tiles are found, the original tile is rebuilt, and the worn tiles are coloured](docs/images/urtile.webp)](https://ufukisik16.github.io/urtile/)

Photograph a worn patterned floor and get its original tile back.

**[Try it here](https://ufukisik16.github.io/urtile/)**, on a computer or a phone. Your photo never leaves your device.

In an old patterned floor, every tile is a damaged copy of one design. Each copy has lost something different, so together they can still hold all of it. You mark one tile. Urtile finds the others, lines them up and combines them into the tile as it was laid.

Every pixel comes from the photo. No AI model fills in what is missing, and what is gone from every tile stays gone.

## The page

Choose one of the six floors, or use your own photo, and mark the four corners of one tile. The page then shows four things:

1. **The tile** as it was laid, and your own floor covered with it. Drag across the photo to compare.
2. **The proof.** Choose a spot on the rebuilt tile and see the same spot on the real ones. On the floor above, 61 of 90 tiles still show the lines in the middle, many of them only as a trace.
3. **The wear**, as a map of the floor. If the photo isn't good enough for one, the page says why.
4. **Files to save**: a PDF at the tile's real size, for a tile maker or your own printer, a PNG, and a picture of before and after. For the PDF, measure one tile and fill in its width and height.

## Run it

You need [Node.js](https://nodejs.org/) 22.18 or later.

```sh
npm install
npm run dev     # then open the address it prints
```

`npm run build` writes the page to `dist/`. It needs no server code and requests nothing from other sites.

## How it works

1. **Find.** The marked tile gives the angle of the floor. Urtile steps to each neighbour, compares it in light and colour, in all four turns, and carries on from there.
2. **Line up.** Each copy is moved, a fraction of a pixel at a time, until its lines sit on those of the others.
3. **Combine.** The copies are averaged. A pixel counts less where it strays from the other tiles, so stains and cracks fade out. Blurred and distant tiles don't soften the result, because the clearest tiles set how strong the detail is. Faint lines that most tiles have lost come out pale. If the wear can be measured, they are strengthened to match the best-kept tiles.
4. **Check.** If the copies don't lie side by side, the corners probably didn't fit one tile, and the page says so. This catches most bad marks, not all.

The engine is about 1,500 lines of TypeScript with no dependencies. The page, the tests and the scores below all use the same code. See the [architecture](docs/architecture.md) for how it is built.

## The test

**On 9 of 10 floors it had never seen, the rebuilt tile was better than the best single tile in the photo.** "Better" means closer in fine detail to tiles that were kept out of the rebuild. The photos, the rules and the pass mark were fixed first, and the test was run once. See the [test and its results](docs/gate-results.md).

That was the first version, written in Python, and the step that lines the tiles up had still seen the ones kept out. This version never reads them. It wins on those ten floors and two more, but it was improved on them, so they are no longer unseen. See [all scores](docs/engine-results.md).

- **A plain average scores just as well.** Finding the tiles and lining them up does the work. Fading out the stains only makes the tile look better.
- **A well-kept floor has little to gain.** One good tile is then almost as good as the rebuilt one.
- **The wear map is careful.** On drawn floors, where the true wear is known, it follows the truth at 0.98 or better, where 1 is perfect. On real floors it showed a map on 6 of 15, and only the floor above has a clearly worn area. See [how far to trust it](docs/wear-results.md).

To repeat the checks:

```sh
npm run check         # check the types and test the engine, about a minute and a half
npm run test:page     # use the built page in three browsers
npm run bench         # score all 15 floors
npm run bench:marks   # see what badly marked corners do
npm run bench:laid    # compare the new floor with the real one
npm run bench:wear    # check the wear map, the faint lines and the proof
```

Run `npx playwright install` once before `test:page`.

## Limits

- The floor must be flat, with at least 12 whole tiles of the same design. With few tiles, some noise stays in the result.
- The print is as sharp as the photo. A 20 cm tile from the floor above has about 20 dots per inch, which looks soft up close. The page tells you before you save.
- On carved floors the result is softer than the photo, because the bright rims of raised lines differ from tile to tile.
- Tiles without right angles, such as diamonds, are rebuilt, but not printed in their true shape.
- It hasn't been tried on a real phone yet, only at phone size on a computer, and no PDF has been printed on paper.
- The tiles in the test photos were marked during development, not by new users.

## What already exists

The parts are not new. Finding [the grid in a repeating pattern](https://www.cs.cmu.edu/~rcollins/Pub/cvpr00.html) goes back to at least 2000, and researchers have used repeats to [restore painted pottery](https://www.tugraz.at/fileadmin/user_upload/Institute/CGV/Projects/Cross_SAVE/_GCH22__Repetitive_Pattern_Reconstruction.pdf). AI tools also turn a photo into a clean pattern; [one of them](https://patternful.ai/seamless-pattern-retriever) says that missing detail "is rebuilt by the model".

A search in December 2026 found no tool that rebuilds a floor tile only from what the photo shows and lets you check it. That doesn't prove there is none. The [first notes](docs/brainstorm.md) list what was found.

## The floors

The photos come from Wikimedia Commons and belong to their photographers. They were made smaller. Every picture made from one is under the same licence as its photo.

| Floor | Photographer | Licence |
| --- | --- | --- |
| [Entrance hall, Dresden](https://commons.wikimedia.org/wiki/File:20070916355DR_Dresden-L%C3%B6btau_Klingestra%C3%9Fe_7_Fliesen.jpg) | Jörg Blobelt | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| [Landing, Butsems floor](https://commons.wikimedia.org/w/index.php?curid=159786490) | CamillaStrong | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| [Star floor, Tunis](https://commons.wikimedia.org/wiki/Special:Redirect/page/133896952) | Youssefbensaad | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| [Doorway, Tunis](https://commons.wikimedia.org/w/index.php?curid=133951985) | Youssefbensaad | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| [Compass floor, Tunis](https://commons.wikimedia.org/w/index.php?curid=133951983) | Youssefbensaad | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| [Cross floor, Tunis](https://commons.wikimedia.org/w/index.php?curid=133951982) | Youssefbensaad | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| [Doorstep, Perpignan](https://commons.wikimedia.org/w/index.php?curid=70580580) | Drong~commonswiki | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| [Cube floor](https://commons.wikimedia.org/w/index.php?curid=51744513) | CapozziBruno | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| [Church floor, Camamu](https://commons.wikimedia.org/w/index.php?curid=153692060) | Carlotajoaquina9 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| [Star floor, Rincão](https://commons.wikimedia.org/w/index.php?curid=181566347) | Elizênio | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| [Carved pavement, Pelotas](https://commons.wikimedia.org/w/index.php?curid=19163659) | Eugenio Hansen, OFS | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| [Hexagon pavement, Pelotas](https://commons.wikimedia.org/w/index.php?curid=19163658) | Eugenio Hansen, OFS | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| [Crazy pavement, Pelotas](https://commons.wikimedia.org/w/index.php?curid=19163660) | Eugenio Hansen, OFS | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| [Red and white pavement, Pelotas](https://commons.wikimedia.org/w/index.php?curid=19163661) | Eugenio Hansen, OFS | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| [Church cubes, Itacaré](https://commons.wikimedia.org/w/index.php?curid=122873300) | Friduxa | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |

## Licence

The code is under the [MIT License](LICENSE), © 2026 Ufuk Işık. The photos, and the pictures made from them, keep the licences [listed above](#the-floors). The typeface, Bricolage Grotesque, is under the [SIL Open Font License](public/font-licence.txt).
