![A loupe lies on an old printed chart. The numbers it has read stand in a table beside the true ones, and a new chart is drawn from them below.](.github/screenshot.jpg)

# ChartTrace

**[charttrace.deadlymind.com](https://charttrace.deadlymind.com)**

ChartTrace reads the numbers back out of a picture of a chart. Open a screenshot or a scan, compare the four values it found on the axes, click a line, and save the table.

It is one of the free tools in [Loadout](https://deadlymind.com/en/loadout). It runs in the browser, in English and 19 other languages, and works offline after the first visit.

## What it does

- **Finds the axes.** Four pins go to the first and last printed number of each axis. The numbers are read as well: years, decimals, thousands, percentages, currencies, powers of ten. If 8.000 can mean eight or eight thousand, it asks. Logarithmic axes are recognised. A page that lies up to three degrees askew is read as it is, and a photo that lies further askew is turned straight first.
- **Knows names.** Months or countries along an axis are counted. Typed once, or pasted from a spreadsheet, they stand in the table.
- **Reads lines** from end to end by their colour: over the grid, through crossings, across the gaps of dashes, under marks of their own or another colour. Points come at even steps, every so many pixels, or only where the line bends.
- **Reads bars**, upright, lying, side by side or stacked, filled or only outlined, and **dots**, also when they touch. One click finds all of them, and tells for itself whether it was meant for a line, a bar or a dot. For bars that stand on others the table holds the length of each one, or where it ends if you prefer.
- **Says what it doubts**: a line that is hidden behind another one, a bar that seems to be missing, a dot that may belong to the key. The doubt stays beside the save button until you have checked it ([`doubts.ts`](src/engine/doubts.ts)).
- **Reads dates.** Type a date at two pins, and the table has a row for the first of every month, or whatever step you choose.
- **Checks itself.** The tracing paper lays the result over the original. The check measures the distance between the two along the whole line, shows where it is largest, and works out from the picture how far off a single reading may be.
- **Fits a curve**: straight line, polynomial, exponential, logarithm or power, with its equation, R² and a formula for a spreadsheet.
- **Leaves you the last word.** Points can be added, dragged, nudged with the arrow keys, typed in and removed. Everything can be undone.
- **Saves** CSV, TSV or JSON, with a point or a comma for the decimals, or sends the table to [ChartSnap](https://chartsnap.deadlymind.com), which draws a new chart from it. A project file keeps the picture together with the work. Up to six series fit in one table.

It cannot read pie charts, radar charts, maps or anything drawn in perspective, and it does not open PDF files. Times of day on an axis are not supported.

## Two designs

Two designs of this app live at the same address: the classic one, which visitors see first, and this new one. The button in the header changes between them, and a cookie remembers the choice. The branch `new-design` holds the finished state of the new design, [`main`](https://github.com/Deadlymind/charttrace/tree/main) the classic one. `.github/workflows/publish.yml` on `main` builds both and publishes them together, and `src/design/` explains how the change works.

## Privacy

Pictures are opened, read and saved by the page itself. There is no upload, no account, no tracking and no server that could receive a chart. The editor keeps your last chart in the storage of your browser, and the privacy page has a button that deletes it. The one cookie there is remembers the design if you change it.

## How it works

Everything that looks at pixels lives in [`src/engine`](src/engine), as plain functions on an array of bytes. They run in a worker, know nothing about the page, and are tested against drawings whose numbers are known.

- **Between the pixels.** The edge of a printed stroke is a row of half-covered pixels. How much of each is covered says where the line really lies, so its middle is found to about a tenth of a pixel ([`line.ts`](src/engine/line.ts)).
- **Crossings.** Where two lines of one colour meet, only the outline of the blot is known. The tracer keeps to the edge it came in by until the blot is thinnest, and leaves by the edge that carries on in the same direction. What fills a whole row or column of the picture is the grid and never the line.
- **Corners.** A line drawn from point to point is cut into straight pieces, and the pieces are extended until they meet. That gives back the points it was drawn from, without the rounding of the corner ([`bends.ts`](src/engine/bends.ts)).
- **Axes.** The picture is squeezed into profiles along both directions, and all tilts up to three degrees are tried: with the right one, the lines of the grid add up to sharp peaks. Marks, dashes, frames and digits are then told apart by how evenly their ink is spread ([`frame.ts`](src/engine/frame.ts)).
- **Numbers beside the axes.** There is no trained model to download. The page draws digits in the typefaces of its own system, compares them with the printed ones, and accepts a reading only if at least three numbers fit one even scale, linear or logarithmic ([`signs.ts`](src/engine/signs.ts), [`labels.ts`](src/engine/labels.ts)). A misread digit falls out of the pattern. The four values are still worth a look before you go on.
- **Photos.** The edges in the picture fall into sharp lines when the page is turned back by the right angle, across and down alike. That angle is looked for up to twenty degrees ([`turn.ts`](src/engine/turn.ts)).
- **Marks on a line.** A shape that comes back along a line, in its own colour or in another one, is a mark. Its middle is a point of the line, and what it hides is worked out from the straight pieces beside it ([`marks.ts`](src/engine/marks.ts), [`lids.ts`](src/engine/lids.ts)).
- **Dots that touch.** The place where a dot of the usual size covers the most ink is a dot. Its ink is taken away, and the search goes on until too little is left for another one ([`dots.ts`](src/engine/dots.ts)).
- **Nothing is staged.** The old prints on the home page are drawn from numbers that are listed in [`prints.ts`](src/prints/prints.ts), turned into pixels, aged with stains and dust, and read with the same code as your own picture. The errors shown beside them are measured in your browser.

The rest is a static site: Next.js, React and TypeScript, without any other library for the charts, the pictures or the numbers.

## Development

You need Node.js 26 and npm 12.

```sh
npm ci
npm run dev      # http://localhost:3000
npm run check    # lint, types, unit tests and the static build in out/
npm run e2e      # browser tests against that build
npx playwright test -c measure   # reads hundreds of charts with known numbers
```

`src/engine` reads pictures, `src/prints` draws the samples, `src/editor` is the workspace, `src/home` the first page, and `src/kit` is shared with the other Loadout apps. A push to `main` builds both designs, tries them in a browser and publishes them.
