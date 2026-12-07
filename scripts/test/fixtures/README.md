# Test fixtures

`repo/` is a tiny copy of the repository layout (`src/content/…`, `src/data/sito.json`) in the exact
format the admin writes. `admin-store.test.mjs` seeds the mock GitHub API with it and
`admin-model.test.mjs` round-trips its files.

It is deliberately **not** the live `src/content`: Tiziana's admin changes that every day and Deploy runs
`npm test` before every build, so a test that depended on it would block publishing after her first save.
The tests derive their expected values from these files; the photos are 9-byte stand-ins (never decoded).

`repo/src/content/opere/guardami/opera.json` deliberately has **no `colore` key**: it stands for a file saved by an older
admin, before the field existed (CONTRACTS.md §4.1). The admin must read it as `colore: null` and write the
key on the next save. Keep one such work when you edit the fixture.

`repo/src/content/collezioni/collezioni.json` (CONTRACTS.md §4.4) covers the three kinds of collection the
admin lists:
- «noi, DONNA.»: defined in the file (period, a two-paragraph text, «In home») and used by three works,
  `guardami` (the work without `colore`) among them, so renaming it rewrites that work in the current format;
- «Paesaggi»: defined, with every optional value empty, and no work;
- «Ritratti»: *implicit*, the `collezione` of `estasi` only, not in the file.

Keep all three when you edit the fixture.
