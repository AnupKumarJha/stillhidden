# What we measured

Run `npm ci && npm run verify`. The [register](../src/proof/checks.ts) fixes inputs, sources and tolerances. The browser, tests and CLI share these comparisons. The [source inventory](../data/SOURCES.md) covers files and licences. After building, `npm run proof -- --json` writes all results to `docs/proof-results.json`, a local file that git ignores. There are 118 comparisons, 114 matches, four differences and no unexpected failures. These are heterogeneous checks, not a percentage accuracy score.

## Published disagreements

- [Georeferencing Best Practices, UTM](https://docs.gbif.org/georeferencing-best-practices/1.0/en/) gives 699,582 m east and band 30T in the London example. The Krüger series yields about 699,579.24 m, consistent with PROJ for that input. The latitude lies in U. The one metre tolerance and exact band comparison stand.
- [The distribution modelling study](https://pmc.ncbi.nlm.nih.gov/articles/PMC12451486/) reports mean displacements of 10.3 km (SD 5.0, 65 records), 13.0 km (SD 5.9, 75) and 12.5 km (SD 5.3, 172). A 20,000-draw uniform 0.2° cell model near 36° N gives about 10.49 km. The last two means lie outside twice their respective published standard errors. The calculation assumes independent uniform positions inside a fixed cell. Why those two samples differ is unresolved.

## Independent holdout

Run `python3 -I research/holdout.py data/frozen/common-species.csv`. In 6,519 common records the median error from the centre was 8,217.7 m. Among the 5,594 with a same-person companion of another species on the same day, nearest in time gave 40.3 m, with 64.46% under 100 m. With no link beyond sharing a square, the median was 859.1 m over 6,513 trials. The populations differ. No claim about an actual endangered species follows. A month here is a block of 30 relative days.

A separate check using the local 2024 common-species extract reproduced the nearest-time medians of the first exploratory run of 63 m in South Africa in May (194 companions among 233 timed records), 69 m in Brazil in September (186 of 208) and 127 m in India in January (23 of 35). This experiment allowed same-species companions and used absolute times. Australia and the US were absent from that local extract.

## Earlier calibration on species held out from tuning

These are the project research run of 24 December 2026, **not recomputed by the current engine**. On [GBIF](https://techdocs.gbif.org/en/openapi/v1/occurrence) select [iNaturalist Research-grade Observations](https://api.gbif.org/v1/dataset/50c9509d-22c7-4a22-a47d-8c48425ef4a7), 2024, CC0, Least Concern, coordinate uncertainty 0–100 m, each country below. Source records can change. Hold out every 25th species on a 0.1° grid. Positions and absolute times are deliberately excluded from this repository. Printed and measured medians are metres. The last columns measure coverage of the two predicted distances for detected records.

| Country      | Hidden | Found | Printed | Measured | Half | Nine in ten |
| ------------ | -----: | ----: | ------: | -------: | ---: | ----------: |
| South Africa |    192 |   161 |      22 |       63 |  37% |         88% |
| India        |     47 |    34 |      53 |       45 |  56% |         97% |
| Brazil       |    143 |   131 |      49 |       44 |  43% |         95% |
| Mexico       |     82 |    71 |      39 |      101 |  44% |         93% |
| Colombia     |     44 |    38 |      11 |        6 |  53% |         87% |
| Argentina    |     65 |    58 |      45 |       37 |  53% |         84% |
| Spain        |     89 |    79 |      89 |       94 |  42% |         86% |

Selecting the closest among many clues can make the median too optimistic. In the same research run, with under five local time trials, estimates came from the following nearest-time observations by the same person.

| Gap in minutes | Cases | Median m | 75th m | 90th m |
| -------------- | ----: | -------: | -----: | -----: |
| ≤1             |  4033 |       14 |     51 |    134 |
| ≤5             |  4420 |       44 |    115 |    244 |
| ≤15            |  3003 |      112 |    265 |    553 |
| ≤60            |  2286 |      281 |    777 |   3028 |
| ≤240           |  1006 |     1106 |   4302 |  13746 |
| ≤1440          |  1034 |     2586 |  13894 |  45224 |

## Planted benchmark

Run `npm run bench` to regenerate [the full counts and repair table](benchmark.json). The current generator uses 12 seeds, 101 through 1212 in steps of 101. It varies the layout, routes and series independently of the frozen data. It draws a different sequence of records from the initial research script. Each run plants a link family or leaves them out, withholds the species at a tenth of a degree and tests the remaining links. Count one closest non-review link per hidden row. “Missed” below means an issued guess worse than the typical grid error. A row with no finding is instead counted in total minus hits. Half and nine are counts within the corresponding predicted distances. Some link families can operate together even in a single planting, for example serial and equality tests.

| Planted         | Total | Hits | Missed | Half | Nine |
| --------------- | ----: | ---: | -----: | ---: | ---: |
| none            |   874 |    0 |      0 |    0 |    0 |
| locationID      |   874 |  874 |      0 |  397 |  770 |
| eventID         |   874 |  874 |      0 |  395 |  735 |
| parentEventID   |   874 |  803 |     53 |  342 |  676 |
| habitat         |   874 |  874 |      0 |  397 |  770 |
| locality        |   874 |  874 |      0 |  397 |  770 |
| custom          |   874 |  874 |      0 |  397 |  770 |
| recordNumber    |   874 |  859 |      4 |  432 |  768 |
| associatedMedia |   874 |  859 |      4 |  432 |  768 |
| eventDate       |   874 |  866 |      0 |  447 |  783 |
| day             |   874 |  849 |      0 |  443 |  779 |
| month           |   874 |  828 |    113 |  372 |  706 |
| order           |   874 |  799 |      4 |  402 |  710 |

On unlinked controls the surroundings check still flagged 252 of 874, including 19 guesses worse than the grid. A narrow cluster can give a useful clue in the absence of a relationship. The earlier prototype missed roughly one guess in six in the month test and one in twenty in the surroundings test. Use the current counts above for this release.

## Small surveys and everyday spreadsheets

The benchmark above has enough open rows to measure every link. Many real files do not, and an earlier version of this tool said nothing about them. It passed a hidden orchid that shared its event with one open bird, and a remote station with two open rows. The `day` checks now cover that gap with invented files. Seven columns that name a site or an event, each with one, two or three open companions, in a file of single visits and in one with repeated visits, make 42 surveys. All 42 are reported under the right column, and none keeps a link after **Cut the links**. A link seen in too few rows to measure is reported as a narrowing, without a distance.

The same demonstration survey is rewritten with twelve spellings of its dates, among them Excel's AM/PM, `a. m.`, two-digit years, dots, `0412`, `4h12` and day fractions. All twelve give the finding that ISO dates give. When a date cannot be read, the result is inconclusive and says so. Ten pairs of headings for a second position, side by side and with a column between them, are found and removed in all 20 files.

An earlier version compared an older copy on five named columns. It gave an all-clear when the copy already published still tied an orchid to its plot under a heading such as Parcela, or when the rows were left out. `day-09` repairs an invented survey of 84 rows with each of the four plans, under 17 headings, against three older copies: the unrepaired file itself, its hidden rows alone, and the same file with other identifiers. All 204 repairs report nine rows as already public. `day-10` uses a copy that was repaired before it was published and raises no alarm under any of the 17 headings. [More cases](../tests/earlier.test.ts) cover plan summaries, withheld cells, notes and copies that cannot be matched.

`blur-12` compares the uncertainty written for a square with 200 distances from its centre to its corners by GeographicLib. No corner lies outside. An earlier version measured the half-diagonal at the middle of the square and could understate it, by 98 m in 66 km in the worst case found.

The tests also plant a case on each side of the thresholds for a leak, a narrowing, a cluster and the twelve-hour window, and check that each file's own dates decide between day first and month first. [Another set](../tests/notation.test.ts) repairs decimal-comma and decimal-point files with every plan, against a private original and against an older copy, and checks that no coordinate or uncertainty changes its mark and that the byte-order mark survives. The command-line test repeats this on a saved file.

## The order of the rows after a repair

A reviewer built surveys no team could walk, with plots about 20 km apart and minutes between records. There a typical neighbour in the file is far away, so no check blamed the order of the rows. The repair cut the hidden dates to the month and left each row standing between two fully dated ones. We rebuilt the design with 40 seeds, 630 hidden rows and the plan **Cut the links and blur the neighbours**. Of the hidden rows whose date had been shortened, 217 would stand beside an open row inside their published square if left in place, and that row lies within 300 m of the true position for 85. Now every hidden row moves to the end, shuffled with a key that is never published. Two rows still follow an open row, one of them within 300 m by chance.

The same surveys with catalogue numbers in recording order showed that a running number undoes the repair just as well. Numbers that rise or fall with the dates are now taken from the shortened rows, or replaced throughout when they are the record identifier. None of the shortened rows can then be lined up by number. The treatment note lists records by their new identifier, never by an old row number. [The test](../tests/order.test.ts) fixes these counts.

## Where the evidence is thin

The common species come from contributors who released observations under CC0 and often walk in towns and parks. Trapping grids, herbaria and marine surveys may behave differently. Estimates were tested on common species and inventions, never on a real sensitive species. Written places, JPEG metadata, locality wording and older copies have planted tests but no real-world miss rate. The headings, dates and note formats are invented examples of common habits. Others exist. Spanish and Portuguese directions were tried on invented examples. The Symbiota planting checks field detection, not a measured rate on every kind of collection. No domain expert has reviewed the tool.

## Local timing

After the build, run `node scripts/performance.mjs`. Five runs of the regular invented station layout on a MacBook Air (Apple M2, 8 GB, Node 24) that was busy with other work took 0.8 to 1.0 s for 20,000 rows and 6.0 to 8.4 s for 200,000 rows including 8,000 marked rows. These figures include parsing and checking, exclude repairs, and depend on hardware and distribution. Physical phone performance has not been established.

## Local misuse exercise

An initial ten-minute exercise used invented records, the browser including print and page source, worker messages, command output, exported notes and reports, and the public library. These probes found no inferred coordinates in those results. Three input clues survived in early versions of the cleaned exports. One was in a column name, one used Devanagari digits in a note, and one was in a photo directory name. They are now regression cases. Nine intact JPEG fixtures decoded in Chrome after metadata removal with the same displayed sizes. The tenth fixture is deliberately truncated. Results from this exercise cannot rule out other disclosures or repeated probing.

Further review found that a distance derived from a supplied original could be used to probe an inferred position. Group medians have the same problem. Both are disabled. A second review found that precision calculated from a written position or JPEG could encode latitude. An uncertainty value on an open row could also identify that row as a helper. Regression tests compare responses to changed invented inputs, including plans, notes and rechecks. The tool flags repeated blurs without calculating the overlap of uploaded positions. The benchmark measures the internal model on inventions. Some model distances are withheld from user reports.

For `txt-05`, the [BDQ test file](https://raw.githubusercontent.com/tdwg/bdq/master/tg2/_review/docs/guide/implementers/TG2_test_validation_data.csv) supplies the UTM input in dataID 106. It declines to amend the record because the declared format conflicts with the string. The reference conversion comes from PROJ 9.8.1, EPSG 32754 to 4326, rounded to three latitude and two longitude decimals. This check tests parsing, not BDQ amendment policy.
