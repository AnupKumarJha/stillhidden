# Roadmap

This version prioritizes a local release review. It deliberately excludes dataset discovery, remote downloads, bulk scanning, inferred maps and individual error feedback on uploaded originals.

## Before recommending field use

- Seek independent conservation, community governance and disclosure review. Ask native Spanish speakers to review the interface and test regional date, locality and coordinate formats.
- Test with more consented, non-sensitive collections including herbaria and marine surveys. Measure text, older-copy, locality and photo false negatives against independent examples.
- Validate repaired Camtrap and Darwin Core packages against full external schemas. Preserve more optional resources and custom delimiters, handle complex joins and identifier migration, and produce a field-by-field treatment history.
- Compare several older copies at once, follow columns renamed between releases, and try new selected rows against the open rows of an older copy. Improve mixed-precision surveys, duplicate IDs, global wraparound, fixed-grid recognition and review of year-only estimates.
- Read metres with a thousands mark and run-together degrees in notes, and a second position split over columns in extension tables.
- Offer a repair for selected rows whose dates cannot be read, instead of an inconclusive recheck.
- Extend the repair cost comparison to alternative combinations of fields. The release uses ordered edits and rechecks rather than exhaustive optimization.
- Add a richer original-data review for trusted environments if a design resists probing. No plan to publish inferred points.
- Improve command-line spelling suggestions, folder selection, archive warnings, report pagination and export choices. Measure large checks on physical mid-range phones and low-memory computers.
