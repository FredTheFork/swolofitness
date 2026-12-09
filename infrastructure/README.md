# Infrastructure

| Path | Purpose | Active now? |
|---|---|---|
| `local/` | Local container definitions are at the repository root in [`docker-compose.yml`](../docker-compose.yml); the local design is [`docs/LOCAL_DEV_INFRASTRUCTURE.md`](../docs/LOCAL_DEV_INFRASTRUCTURE.md) | **Yes** — free, loopback only |
| `terraform/` | Future AWS production stack; see its README | **No** — not provisioned before 18C |

No AWS account, state bucket, credential, domain or billable resource exists.
Nothing in this directory should be applied. The production design is
[`docs/architecture/INFRASTRUCTURE.md`](../docs/architecture/INFRASTRUCTURE.md);
activation requires explicit owner spend approval at Phase 18C
(ADR-062, `docs/RELEASE_GATES.md`).
