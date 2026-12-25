# Misuse and responsible reporting

## What this method can do in the wrong hands

Wildlife observations are often published with a blurred location. The rest of a survey can narrow that blur considerably. A precise clock, a station label or a photograph may tell someone more than the publisher intended. Old releases matter even after the latest copy changes. A person who knows the area may need very little extra information.

That threatens animals and plants at risk of capture, collection or disturbance. It also puts rangers, landowners and people who live nearby at risk. Some communities never agreed to publication of knowledge about their land. The people who collected the records may be relying on protections that fail in combination. A careless report about a leak can become a second disclosure.

## Why we publish it anyway

The risk has a public history. [Cassa and colleagues](https://pmc.ncbi.nlm.nih.gov/articles/PMC2526988/) described repeated releases in 2008. [Chapman, section 3](https://docs.gbif.org/sensitive-species-best-practices/master/en/) describes collectors, dates and number sequences. [iNaturalist's own help](https://help.inaturalist.org/en/support/solutions/articles/151000169938-what-is-geoprivacy-what-does-it-mean-for-an-observation-to-be-obscured-) describes the risk from other observations.

Publishers with small budgets may have no practical way to test their own exports. They need to see why an edit matters and whether it damages the value of the data. Conservation workers need useful records too. The purpose of this project is to give the publisher a local rehearsal before release, including a chance to withhold the records entirely. Use it on material you are responsible for protecting.

## What we left out

There is no dataset search, download by address, bulk mode, map service, terrain model or lookup of rare species. No server receives the survey. The application does not draw the place it inferred or provide directions or helper row numbers. A report can identify fields, rows and distances. It omits cell values, original filenames and species names. The example is invented. The frozen comparison uses common species with identifying information and absolute positions removed.

No distance to a private original is returned. The checker flags coordinates in notes without checking whether they lie near the published point. It suppresses location-dependent precision in those notes, spreads of selected groups (where such a spread is smaller than the open rows were recorded, it shows their median stated uncertainty, a property of the whole file), and distances based on overlapping blurs. It never substitutes the uncertainty of an individual helping row for a time estimate. Both individual measurements and group medians can be abused as a ranging oracle by supplying fabricated guesses as if they were private data. A validated original is used only to snap repeated blurs to one grid square, which depends solely on the user's supplied coordinate. A plausible match does not prove ownership. Never distribute the original, an identifier crosswalk, a screen capture of a loaded file or working notes.

## What this does not prevent

Source code is available. Someone who can program can remove output restrictions or reproduce a calculation independently. A skilled reader can use a field name and row number to reason about another row by hand. Repeated runs with fabricated files can reveal patterns. The checks on an original do not prove ownership. Browser extensions, other software on the computer and a person watching the screen may see local data. Use a trusted device. Clear files releases the working copies and revokes temporary download links. It cannot erase the originals, saved downloads, browser history, backups or printed reports.

No result establishes that disclosure is harmless. Read the limitations and involve people who understand the species, the site and the permissions attached to the records. If consequences could be severe, defer release until a qualified reviewer has considered the whole package.

## If you find a leaking dataset

Stop. Do not publish the finding, post a screenshot, name the dataset in an issue or circulate a copy. Contact the publisher privately using the contact listed by the portal. Give row numbers and columns, never positions. Ask for a review of old copies and attachments too. If there is no answer after 14 days, write privately to the portal helpdesk. This is the project's suggested escalation interval.

**English**

> I noticed a possible location disclosure in a survey you publish. Please review rows [numbers] and columns [names], including associated photographs and earlier releases. I have not included positions. Could you confirm receipt and tell me how to provide further details privately?

**Español** · Traducción automática, pendiente de revisión por una persona nativa.

> Detecté una posible divulgación de ubicaciones en un muestreo que publican. Revisen las filas [números] y columnas [nombres], las fotos asociadas y las versiones anteriores. No he incluido ubicaciones. ¿Podrían confirmar la recepción e indicarme cómo enviar más detalles en privado?

## Reporting a way round the guard

Follow [SECURITY.md](../SECURITY.md) and use GitHub private vulnerability reporting. Reproduce the problem with invented records. Describe the interface, the version and what was visible. Never attach real observations or credentials.

## What travels with a download

A repaired survey can still contain the open observations you supplied, including their exact positions. These may deserve protection too. The private identifier file links old identifiers with replacements and omits identifiers recognized as coordinate pairs. Keep that file separate. A report is a different download and does not contain cleaned records. Review every file inside an archive before deciding who may receive it.
