# Development seeds

Seed data is deterministic, test-only and never reachable from a production
code path (`AGENTS.md` R1, §9).

Phase 2 seeds only the licence-clean MapLibre fixture through
`./scripts/dev-seed`. Taxonomy, venues, clubs, events and test accounts require
the tables that own them, which arrive in Phase 3 and Phase 4. Creating
placeholder records before those migrations exist would be fake product data,
so `dev-seed` reports that boundary instead of inventing them.

When Phase 3 adds the schema, its seed must:

- use stable UUIDs and idempotent `ON CONFLICT` inserts;
- cover the complete Appendix A taxonomy, not a subset that hides missing
  branches;
- create labelled test accounts only in `local` and `closed-test`;
- refuse to run when `APP_ENV=production`;
- be exercised by `dev-reset` from an empty database.
