# Terraform — production only, not provisioned

**Status: deferred until Phase 18C. Nothing here is applied, and no AWS
credentials are required or stored.**

The future production topology (VPC, ECS Fargate api/realtime/worker, RDS
PostgreSQL/PostGIS, ElastiCache Redis, S3/CloudFront, SQS/SNS, Secrets Manager,
CloudWatch/OTel, WAF/ALB, Route 53/ACM) is specified in
[`docs/architecture/INFRASTRUCTURE.md`](../../docs/architecture/INFRASTRUCTURE.md).
That document is authoritative; this folder is intentionally not a second copy
of the design.

When 18C is approved, the modules will be added in this order:

1. `bootstrap/` — state bucket, lock table, OIDC trust, budget alarm.
2. `modules/network`, `modules/data`, `modules/edge`, `modules/observability`.
3. `environments/production` — one environment only; no standing staging.
4. A plan-only CI job; apply requires a reviewed plan and explicit approval.

Before activation, the local adapter contract suites must pass against each
production provider (`docs/RELEASE_GATES.md` §5.2). Until then, local
PostgreSQL/PostGIS, Redis, filesystem storage, BullMQ, Mailpit and log push are
the supported runtime.
