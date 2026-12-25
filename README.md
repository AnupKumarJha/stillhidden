# Still Hidden

Still Hidden helps biodiversity data managers check whether other records, photographs or earlier releases could give away a blurred wildlife location.

[Open Still Hidden](https://stillhidden.vercel.app/) · [Run the comparisons](https://stillhidden.vercel.app/proof) · [Español](https://stillhidden.vercel.app/?lang=es)

![A camera-trap example. The station brings the distance from 1.3 km down to 310 m. A small ring shows that it began at 9.8 km.](docs/survey.png)

Version 0.1.0 · 25 December 2026 · [Source code](https://github.com/AnupKumarJha/stillhidden)

## Try it in a minute

**Browser.** Press Time on the invented camera trap, then Station and Photo. Press Fix it. The ring shows the distance to the invented animal. Open a local CSV, TSV, Darwin Core Archive, Camtrap DP package or JPEG, select sensitive species and run the checks. Review the different costs of the repairs before saving a copy. The browser can work offline once it has cached the site.

**Terminal.** Use Node 24 LTS or newer, or Node 22.12+ in the 22.x line. For a first look, run the CLI from GitHub.

```sh
npx github:AnupKumarJha/stillhidden --help
```

Installation needs a connection. Checks use local files. In a fresh checkout, run this example with the invented survey. The first check intentionally finds a leak, so the shell accepts exit 1 and continues.

```sh
npm ci
node bin/cli.js columns data/demo/survey-second-copy.csv
node bin/cli.js check data/demo/survey-second-copy.csv --sensitive "Lucernictis ficta" || test "$?" -eq 1
node bin/cli.js fix data/demo/survey-second-copy.csv --sensitive "Lucernictis ficta" --plan links --out corrected
node bin/cli.js check corrected/survey-second-copy.csv --sensitive "Lucernictis ficta"
```

The checks exit 1 before repair and 0 after repair. Choose a new output directory each time. Pass one dataset per invocation. Use `--lang es` for Spanish reports and `--format json` for automation.

| Exit | Meaning                                                         |
| ---- | --------------------------------------------------------------- |
| 0    | No leak detected, or selected records omitted. Read the report. |
| 1    | A leak or narrowing clue was found.                             |
| 2    | Invalid input or insufficient evidence. No conclusion.          |
| 3    | Output written, but a leak remains, here or in an older copy.   |

**Library.** In another project run `npm install github:AnupKumarJha/stillhidden`. With a local survey in the current directory, this ES module prints the count of affected rows.

```js
import { readFileSync } from 'node:fs';
import { openSurvey, checkSurvey } from 'stillhidden';
const survey = openSurvey([{ name: 'survey.csv', bytes: readFileSync('survey.csv') }]);
const result = checkSurvey(survey, { sensitive: ['Lucernictis ficta'], level: 0.1 });
console.log(result.rowsWithLeaks, result.notChecked);
```

The treatment note follows the **13 May 2026 draft** of the [TDWG sensitive species treatment schema](https://github.com/tdwg/sensitive-species-extension/tree/cfbce82254ab/Vocabularies). Inspect treatment.csv and occurrence-treatment.csv before reuse. Do not publish PRIVATE-identifiers.csv. Keep it apart from the release files.

## How we check the method

Run `npm run verify` after installation. The table below comes from `npm run proof`.

| Comparison                     | Checks | Match | Differ | Fail |
| ------------------------------ | -----: | ----: | -----: | ---: |
| Measuring on the globe         |     21 |    19 |      2 |    0 |
| Rules for blurring             |     12 |    10 |      2 |    0 |
| Blurring the same place again  |      7 |     7 |      0 |    0 |
| Places written as text         |     18 |    18 |      0 |    0 |
| Photographs                    |     10 |    10 |      0 |    0 |
| Sixteen planted fields         |     16 |    16 |      0 |    0 |
| Formats and vocabulary         |      9 |     9 |      0 |    0 |
| Common species, places removed |      8 |     8 |      0 |    0 |
| Small surveys, everyday files  |     10 |    10 |      0 |    0 |
| The tool against itself        |      7 |     7 |      0 |    0 |
| Total                          |    118 |   114 |      4 |    0 |

The London projection example differs in easting and band. A simple uniform-cell model underestimates two species' published mean distances. The [validation report](docs/VALIDATION.md) lists the exact disagreements, data selection, calibration and failures. Run `npm run bench` for the longer planted survey comparison. None of these counts is a probability of protecting a species.

## Limits and misuse

You decide what is sensitive locally. Extinction risk alone does not answer that question. These checks miss clues in pictures, terrain, place names and knowledge outside the file. A distance can be an estimate or a stated uncertainty. The checker can flag a clue without measuring it, and says why no distance is given. Dates it could not read make the result inconclusive. Review missing checks and have someone who knows the place review the file. Give the checker the copy you already published with `--older FILE`. It tests that copy too and names the rows it still gives away after a repair. No edit takes those back, so ask the portal to withdraw the copy.

Reports identify fields and row numbers. They exclude inferred positions and helper identities. A repaired survey can still contain open records and needs a separate disclosure review. Clearing the page releases its working copies and download links. Originals and files you saved remain on disk. Private-original distance feedback is disabled in the public interface because even group medians act as a ranging oracle under repeated probing. Do not post real records in issues. See [limits](docs/LIMITS.md), [misuse and private reporting](docs/MISUSE.md) and [security](SECURITY.md).

## How it works

The checker temporarily hides open records and measures how well other rows predict them. It also looks for positions in text, multiple versions of a blur, fine coordinates, photo metadata, locality clues and earlier copies. It tests changes on copies and shows the precision lost. A repair that takes away a date, a station or a number also moves the hidden rows to the end of the table in shuffled order, because a row standing between two dated neighbours is still dated. [Architecture](docs/ARCHITECTURE.md) describes the public interface and local worker.

Check the exact files you intend to release, including earlier versions and photographs. A spreadsheet with edited coordinates can still disclose a site through its other records.

## Roadmap and contributions

See the [roadmap](ROADMAP.md) and [contributing guide](CONTRIBUTING.md). Invented examples of tricky exports and specialist review are welcome. Spanish is machine-drafted and awaits a native reviewer.

[Provenance and machine checks](docs/PROVENANCE.md) describe AI assistance and the lack of expert review.

## Licence and citation

Code is [Apache-2.0](LICENSE). Original documentation and data are [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Other data retain their [source licences](data/SOURCES.md). Cite Anup Kumar Jha, _Still Hidden_ 0.1.0 (2026), using [CITATION.cff](CITATION.cff).
