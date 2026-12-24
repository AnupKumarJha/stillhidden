# Still Hidden

Still Hidden helps biodiversity data managers check whether other records, photographs or earlier releases could give away a blurred wildlife location.

[Open Still Hidden](https://stillhidden.vercel.app/) · [Run the comparisons](https://stillhidden.vercel.app/proof) · [Español](https://stillhidden.vercel.app/?lang=es)

![A camera-trap example. Turning on the time brings the estimated distance down to 1.3 km.](docs/survey.png)

## Try it in a minute

**Browser.** Press Time on the invented camera trap, then Station and Photo. Press Fix it. The ring shows the distance to the invented animal. Open a local CSV, TSV, Darwin Core Archive, Camtrap DP package or JPEG, select sensitive species and run the checks. Review the different costs of the repairs before saving a copy. The browser can work offline once it has cached the site.

**Terminal.** Use Node 22 or later in a checkout. The demonstration files are inventions.

```sh
npm ci
node bin/cli.js columns data/demo/survey-second-copy.csv
node bin/cli.js check data/demo/survey-second-copy.csv --sensitive "Lucernictis ficta"
node bin/cli.js fix data/demo/survey-second-copy.csv --sensitive "Lucernictis ficta" --plan links --out corrected
node bin/cli.js check corrected/survey-second-copy.csv --sensitive "Lucernictis ficta"
```

The two checks return 1 and 0 respectively. For a first look from GitHub, use `npx github:AnupKumarJha/stillhidden --help`. Installation needs a connection. The actual check uses local files. Pass one dataset per invocation. Use `--lang es` for Spanish reports and `--format json` for automation.

| Exit | Meaning                                                       |
| ---- | ------------------------------------------------------------- |
| 0    | No leak found by the checks that ran. Read review items too.  |
| 1    | A leak or narrowing clue was found.                           |
| 2    | Input or command problem. No conclusion.                      |
| 3    | Output written, but findings or an earlier disclosure remain. |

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
| Rules for blurring             |     11 |     9 |      2 |    0 |
| Blurring the same place again  |      7 |     7 |      0 |    0 |
| Places written as text         |     18 |    18 |      0 |    0 |
| Photographs                    |     10 |    10 |      0 |    0 |
| Sixteen planted fields         |     16 |    16 |      0 |    0 |
| Formats and vocabulary         |      9 |     9 |      0 |    0 |
| Common species, places removed |      8 |     8 |      0 |    0 |
| The tool against itself        |      7 |     7 |      0 |    0 |
| Total                          |    107 |   103 |      4 |    0 |

The London projection example differs in easting and band. A simple uniform-cell model underestimates two species' published mean distances. The [validation report](docs/VALIDATION.md) lists the exact disagreements, data selection, calibration and failures. Run `npm run bench` for the longer planted survey comparison. None of these counts is a probability of protecting a species.

## Limits and misuse

You decide what is sensitive locally. Extinction risk alone does not answer that question. These checks miss clues in pictures, terrain, place names and knowledge outside the file. A printed distance is an estimate. Review missing checks and have someone who knows the place review the file. Earlier copies may need to be withdrawn.

Reports identify fields and row numbers. They exclude inferred positions and helper identities. The cleaned survey still contains records and needs a separate disclosure review. Private-original distance feedback is disabled in the public interface because even group medians act as a ranging oracle under repeated probing. Do not post real records in issues. See [limits](docs/LIMITS.md), [misuse and private reporting](docs/MISUSE.md) and [security](SECURITY.md).

## How it works

The checker temporarily hides open records and measures how well other rows predict them. It also looks for positions in text, multiple versions of a blur, fine coordinates, photo metadata, locality clues and earlier copies. It tests changes on copies and shows the precision lost. [Architecture](docs/ARCHITECTURE.md) describes the public interface and local worker.

We did not find another tool that tests a blurred file through its other rows. Saira and the Atlas of Living Australia's service blur and blank fields well; use them, then test the result here.

## Roadmap and contributions

See the [roadmap](ROADMAP.md) and [contributing guide](CONTRIBUTING.md). Invented examples of tricky exports and specialist review are welcome. Spanish is machine-drafted and awaits a native reviewer.

[Provenance and machine checks](docs/PROVENANCE.md) describe AI assistance and the lack of expert review.

## Licence and citation

Code is [Apache-2.0](LICENSE). Original documentation and data are [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Other data retain their [source licences](data/SOURCES.md). Cite Anup Kumar Jha, _Still Hidden_, using [CITATION.cff](CITATION.cff).
