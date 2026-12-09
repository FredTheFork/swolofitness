# SWOLO — Machine-readable contracts

**Status**: Phase 1 contract accepted; Phase 1.5 amendment applied (environment-independent, unchanged paths) · **Last reviewed**: 2026-12-06
**Authority**: The HTTP and WebSocket contracts consumed by both native applications
**Companions**: [`../docs/API_SPECIFICATION.md`](../docs/API_SPECIFICATION.md), [`../docs/architecture/BACKEND_ARCHITECTURE.md`](../docs/architecture/BACKEND_ARCHITECTURE.md)

Two files live here:

| File | Contract | Consumed by |
|---|---|---|
| [`openapi/swolo.v1.yaml`](openapi/swolo.v1.yaml) | HTTP API, version 1 | iOS, Android, backend response validation, CI lint |
| [`websocket/events.schema.json`](websocket/events.schema.json) | WebSocket envelopes and event payloads, version 1 | iOS, Android, realtime process |

## Authority

The OpenAPI document is the **source of truth for HTTP shapes**. `docs/API_SPECIFICATION.md` explains the rules and the catalogue; where the two disagree, this file wins and the prose is corrected in the same change. The same applies to the WebSocket schema and `API_SPECIFICATION.md` §10.

The spec is **authored**, not generated from decorators. NestJS DTOs and controllers are written to match it, and CI validates real responses against the schema. Generating the spec from code would make the implementation define the contract, which is exactly backwards for two independently built clients (`ADR-009`).

**Response schemas are response-only.** Where a resolved value is exposed on a response object — `Product.purchase_rail` and `ProfessionalService.purchase_rail` — it is marked `readOnly` and described as resolved from `purchase_classification`; clients never submit it. The authoritative resolved rail for a purchase lives on the `Order`.

**The contract is environment-independent.** It contains no `servers` list, no `localhost`, no tunnel host, no production domain and no provider key. Clients receive the member API, realtime and admin base URLs from configuration/`/v1/config`; production hosts are placeholders until 18B. The fake payment provider and local storage ticket route sit behind the same API shapes and are not new public endpoints (ADR-058, ADR-060). `/v1/admin/*` operations are in the document but are served only by the separate staff listener; member tokens cannot authorise them and generated member clients must not call them.

## Phase status

This is the **Phase 1 contract**. Every path in `API_SPECIFICATION.md` §8 is present, plus the payment, connected-account, notification-read and staff operations the payment and moderation phases require. Conventions, security and envelopes are binding. Phase 3 adds exact per-operation fields, examples and per-operation limits, and the CI pipeline that validates responses; it does not invent new endpoints.

What is already binding:

- Server and security model, including the separate staff realm described in the prose specification.
- Envelope shapes: single resources are returned directly; collections use `{ data, page }`; errors use `application/problem+json`.
- Error code register.
- Idempotency header semantics.
- Cursor pagination shape.
- Every module in the Phase 1 brief has at least its principal operations represented.

What Phase 3 adds:

- Full request/response schemas for operations that currently use a generic envelope.
- Real examples per operation.
- Per-operation rate-limit annotations.
- Response-schema validation fixtures in `testing/contract/`.
- Regenerated Swift and Kotlin clients committed in the same change.

## Validation (Phase 2 CI)

```bash
# YAML and OpenAPI 3.1 structural validation
npx @redocly/cli lint contracts/openapi/swolo.v1.yaml

# Breaking-change diff against the last released tag
npx oasdiff breaking contracts/openapi/swolo.v1.yaml <previous-tag>

# JSON Schema validation of the WebSocket contract
npx ajv-cli validate -s contracts/websocket/events.schema.json -d 'testing/contract/ws/*.json'

# Client generation (models only; transport stays hand-written)
npx @openapitools/openapi-generator-cli generate \
  -i contracts/openapi/swolo.v1.yaml \
  -g swift5 -o apps/ios/Packages/SwoloAPI/Generated
npx @openapitools/openapi-generator-cli generate \
  -i contracts/openapi/swolo.v1.yaml \
  -g kotlin -o apps/android/core/network/generated
```

Generated output is committed and regenerated in CI; a diff means someone hand-edited generated code or changed the contract without regenerating.

## Change rules

1. **Additive first.** New optional fields, new endpoints and new enum values ship in `v1`. Removing or renaming a field, tightening a validator, changing a status code or changing a default is breaking.
2. **Breaking changes need `/v2`** and an ADR, with a deprecation window of at least two release cycles (`API_SPECIFICATION.md` §12).
3. **Enum values are additive.** Clients must tolerate an unknown value and degrade gracefully; the contract documents this once rather than per enum.
4. **No secrets in examples.** Example tokens and ids are obviously fake; real credentials never appear here.
5. **Phase discipline.** A contract change lands with the implementation and the documentation update (`AGENTS.md` R4, R8).

## Placeholder hosts

The product domain has not been purchased (`Q-09`). The contract does not embed a host; clients use configuration. Future production hosts use the reserved `.example` TLD until 18B:

- `https://api.swolo.example` — future production API
- `https://realtime.swolo.example` — future WebSocket endpoint
- `https://links.swolo.example` — future universal links / App Links host

Local development uses `http://localhost:3000` and `ws://localhost:3001`; closed-test uses the Quick Tunnel URLs. Replacing a host is configuration, not a contract change.
