# Local map fixtures

`style.json` is a small, deterministic MapLibre style with three synthetic city
points. It exists so both native clients can render a real MapLibre surface and
resolve a style URL before a production tile provider is chosen.

- **Source**: authored for SWOLO; no third-party map data.
- **Licence**: CC0-1.0 — see [`LICENSE`](LICENSE).
- **Attribution**: "SWOLO local fixture" is displayed by the map UI when the
  local style is active.
- **Not a basemap**: it has no streets, buildings, labels or tiles and must not
  be presented as one. Production tiles require a licensed provider at 18C
  (`DEP-07`, `DEP-20`).
- **Served by**: `GET /v1/map/style.json` only in `local` and `closed-test`.
  `dev-seed` copies the file to `.local/map-fixtures/`.
