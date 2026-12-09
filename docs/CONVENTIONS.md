# SWOLO — Conventions

| | |
|---|---|
| Status | Phase 1 baseline; Phase 2 tooling enforces the mechanical subset; feature conventions take effect with their phases |
| Last reviewed | 2026-12-06 |
| Authority | Code style, structure, naming, commits, reviews |
| Companions | [`AGENTS.md`](../AGENTS.md), [`GLOSSARY.md`](GLOSSARY.md) |

Conventions exist to make three codebases look like one decision. Where a convention is arguable, the argument is settled once and written down — not re-litigated per pull request.

---

## 1. Repository

```
apps/ios/          Xcode workspace + Swift packages
apps/android/      Gradle multi-module project
apps/support-web/  static privacy/support/deletion pages (Phase 15/18B; not a consumer app)
backend/api/       NestJS HTTP application
backend/realtime/  WebSocket gateway
backend/workers/   queue consumers and schedulers
backend/libs/      shared platform packages (config, database, cache, storage, map fixtures)
backend/db/        forward-only SQL migrations
contracts/openapi/ versioned OpenAPI documents
contracts/websocket/ event schemas and protocol notes
infrastructure/    Terraform modules (future production; not applied before 18C)
.local/            gitignored local media, exports, backups and logs
docs/              this documentation set
docs/architecture/ iOS, Android, backend and infrastructure specifications
docs/phases/       brief and execution record per phase
scripts/           developer and CI entrypoints
testing/           shared fixtures, seeds, scenario harnesses
```

- No file over ~400 lines without a reason; split by responsibility, not by line count target.
- No module reads another module's tables. Enforced by import-boundary lint.
- Generated code lives in clearly named `generated/` folders and is never hand-edited.

### 1.1 Architecture conformance

The authorities are [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) for the server, [`architecture/IOS_ARCHITECTURE.md`](architecture/IOS_ARCHITECTURE.md) and [`architecture/ANDROID_ARCHITECTURE.md`](architecture/ANDROID_ARCHITECTURE.md) for the clients, and [`architecture/INFRASTRUCTURE.md`](architecture/INFRASTRUCTURE.md) for environments. These rules are enforced, not advisory:

- The backend has **20 bounded contexts containing 27 NestJS modules**. A new concern gets a module and an owner; it does not get folded into an unrelated one.
- A module's `internal/` folder is the only code that touches its tables. Cross-module calls go through the owning module's application service or an interface in `backend/libs/contracts`.
- Two modules that need each other depend on a shared contract package, never on each other (ADR-043). Feature/client edges are checked now; the backend module graph and table ownership become mechanically enforceable when Phase 3 creates the modules and tables, and are review rules until then.
- A module may read another module's **public read model** only where the owning document says so; a join across ownership boundaries in a repository is a defect.
- On iOS, a feature package may import Core and Domain packages; it may not import another feature package. Cross-feature navigation goes through typed routes in the shared Navigation package (ADR-031, ADR-033).
- On Android, feature modules do not depend on each other; cross-feature navigation uses route contracts in `:core:navigation` (ADR-034, ADR-036).
- **Contract first**: an endpoint or event is added to `contracts/` before either client consumes it. A hand-edited generated model is a defect.
- A schema change updates `DATABASE_SCHEMA.md` and the migration in the same change; the ERD is not allowed to drift from the migrations.
- **Provider-neutral:** domain/application code depends on ports in `libs/platform`, never on AWS/Stripe/Firebase/mail SDKs. Feature-specific filesystem calls are forbidden; use `ObjectStoragePort`.
- **Local-first:** every feature must run against the local PostgreSQL/PostGIS, Redis, filesystem, Mailpit, fake payments, log push, MapKit and Android MapLibre fixtures. A feature that only works with a paid provider is not complete.
- **No paid activation:** do not provision AWS, buy a domain, create paid accounts or activate Stripe in a change. Record the requirement in `EXTERNAL_SERVICES.md` and proceed locally.

---

## 2. TypeScript (backend)

- Strict mode on; `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`. No `any` in committed code; `unknown` plus narrowing at boundaries.
- One exported symbol per file where practical; barrel files only at module boundaries.
- DTOs are explicit classes with validation decorators; no spread of request bodies into entities.
- No provider SDK import outside `libs/platform/providers`; no `fs` outside the local storage adapter; no `nodemailer` outside the email adapter.
- Adapter selection happens at composition time from `APP_ENV`/`*_DRIVER`; business logic never branches on environment.
- Errors: domain errors are typed and mapped to the API error register; never throw bare strings.
- Logging: structured, with a request-scoped logger; never `console.log` in committed code.
- Time: always UTC in storage; convert at the presentation boundary using a named zone.
- Money: integer minor units in a value object; never float arithmetic.
- Naming: `snake_case` in the database, `camelCase` in TypeScript, `PascalCase` for types, `SCREAMING_SNAKE_CASE` for constants.

---

## 3. Swift (iOS)

- Swift 6 language mode; strict concurrency; `async/await` and actors rather than completion handlers.
- One type per file when the type is more than a small value; extensions grouped by protocol conformance.
- `@Observable` view models marked `@MainActor`; no networking in views.
- Naming follows the Swift API Design Guidelines; no abbreviations except established ones (`URL`, `ID`).
- Feature packages are independent: they depend on Core/Domain, never on one another. Shared navigation is typed and lives in one package.
- Errors: typed `enum` conforming to `Error`, mapped to a user-facing message at the presentation boundary; never `try?` to silence a failure.
- Strings: `String(localized:)` or a generated catalogue; never a literal in a view.
- Accessibility: every interactive element has a label; decorative images are hidden from the reader.
- Formatting: `swift-format` config committed; no manual formatting debates.

---

## 4. Kotlin (Android)

- Kotlin 2.x, explicit API mode in library modules, `-Werror` for warnings that matter.
- Coroutines and Flow; no blocking calls on the main thread; `StateFlow` for UI state.
- Compose: stateless composables with hoisted state; no business logic in composables.
- Naming: `camelCase` for functions/properties, `PascalCase` for types, `SCREAMING_SNAKE_CASE` for constants, resource ids `snake_case`.
- Strings in `strings.xml`; plurals via `plurals`; no concatenation.
- Room: migrations are explicit and tested; `fallbackToDestructiveMigration` is forbidden in release.
- Feature modules are independent Gradle modules; they do not depend on one another. Shared routes live in `:core:navigation`, shared UI primitives in `:core:designsystem` (structure only, no styling work).
- Formatting: ktlint + detekt configs committed.

---

## 5. API and database naming

- Paths: plural nouns, kebab-free lowercase (`/v1/events`, `/v1/conversations/{id}/messages`), verbs only for actions that are not CRUD (`/cancel`, `/accept`, `/verify`).
- `operationId` is a stable `verbResource` camelCase name (`createEvent`, `listClubMembers`); generated client method names derive from it, so renaming it is a breaking change.
- Every request and response body is a named schema component. Inline object schemas are rejected by review because they cannot be generated.
- JSON: `snake_case`; booleans read as assertions (`is_active`, `has_more`); timestamps end in `_at`; durations end in `_ms` or `_minutes`.
- Database: singular table names, `snake_case`, `id` primary key, `<entity>_id` foreign keys, indexes named `ix_<table>_<columns>`, constraints named `ck_`/`uq_`/`fk_`/`ex_`.
- Migrations: `NNNN_description` with a zero-padded sequence, never edited after merge.
- Requirement IDs and ADR numbers are cited in commit bodies and test names where relevant.

---

## 6. Branches, commits, reviews

| Item | Convention |
|---|---|
| Branch | `phase<N>/<short-slug>` |
| Commit | Imperative, scoped, ≤ 72-character subject, body explains *why* |
| PR size | Prefer under ~400 changed lines; large changes split by vertical increment |
| PR body | Requirement IDs, what changed, what was verified (commands + results), what was not verified, risks |
| Review | At least one reviewer; a change touching auth, permissions, payments or migrations needs two |
| Merge | Squash to a single logical commit; tree must build at every commit on the main line |
| Forbidden | Force-push to shared branches, committing secrets, skipping hooks, committing generated code by hand |

Review checklist (the short version of `AGENTS.md` §11): does it do the real thing, is authorisation server-side, is it on both platforms, is the contract updated, is it tested, are the docs updated, did anything get disabled to make it pass?

---

## 7. Dependencies

- Platform-native capability first; a dependency needs a recorded reason, a licence check and a security review.
- No npm package with an unnecessary install script; no SDK that collects data we do not disclose.
- Versions pinned via lockfiles; upgrades are their own PRs with a changelog note.
- Adding a dependency that changes a store privacy declaration requires a `STORE_COMPLIANCE.md` update in the same change.
- A dependency that requires a paid key for ordinary local development is not accepted; implement a port and a local adapter instead.
- Generated clients are never hand-patched; local adapters are never selected in production.

---

## 8. Feature flags

- Named `feature.<domain>.<capability>`; evaluated server-side; the client receives state, never the flag table.
- Every flag has an owner, a creation reason, and a deletion date once fully rolled out.
- A flag defaulting to on in production without review is a defect.

---

## 9. Documentation style

- Markdown, ASCII or Mermaid diagrams, relative links.
- Present tense, concrete, no marketing language.
- Every statement about behaviour must be true of the code; otherwise mark it `TBD` with an owner.
- Update the document in the same change as the behaviour (`AGENTS.md` §7).

---

## 10. Definition of done (per increment)

This is the increment-level subset of the phase protocol in [`AGENTS.md`](../AGENTS.md) §6. Where the two differ, `AGENTS.md` wins.

- [ ] Requirement IDs implemented and referenced
- [ ] Contract updated, clients regenerated
- [ ] Server-side authorisation and validation for every new path
- [ ] iOS implementation complete and building
- [ ] Android implementation complete and building
- [ ] Tests at the layers `TESTING.md` requires for that surface
- [ ] Permission-matrix coverage for new resources
- [ ] Failure path handled (network, permission, capacity, conflict)
- [ ] Accessibility labels on new UI
- [ ] Strings externalised
- [ ] Docs updated (`AGENTS.md` §7)
- [ ] `PHASE_PROGRESS.md` and `DEV_LOG.md` updated
- [ ] No secret, no mock data, no disabled check
- [ ] Domain uses provider ports; local adapter contract tests pass
- [ ] No paid service provisioned and no development-only path reachable in production
