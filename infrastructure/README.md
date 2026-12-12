# Infrastructure

| Path | Purpose | Active now? |
|---|---|---|
| `local/` | Local container definitions are at the repository root in [`docker-compose.yml`](../docker-compose.yml); the local design is [`docs/LOCAL_DEV_INFRASTRUCTURE.md`](../docs/LOCAL_DEV_INFRASTRUCTURE.md) | **Yes** — free, loopback only |
| `terraform/` | The production AWS stack (VPC, RDS, ElastiCache, S3, SQS, ECS, ALB, alarms). Written and ready to plan; **never applied** | **No** — needs owner spend approval at Phase 18C |
| [`BACKUP_RESTORE.md`](BACKUP_RESTORE.md) | Backup targets, restore drill and incident procedure | Procedure ready; drill not yet run |
| [`../scripts/migrate.sh`](../scripts/migrate.sh) | Migration runner for a host or the production-like compose profile | Ready |
| [`../scripts/db-backup.sh`](../scripts/db-backup.sh), [`../scripts/db-restore.sh`](../scripts/db-restore.sh) | Portable logical backup and restore with checksum verification | Ready |

No AWS account, state bucket, credential, domain or billable resource exists.
Nothing in `terraform/` should be applied without explicit owner approval
(ADR-062, `docs/RELEASE_GATES.md`). The production design is
[`docs/architecture/INFRASTRUCTURE.md`](../docs/architecture/INFRASTRUCTURE.md).

## CI publishing and deploy

`.github/workflows/images.yml` builds the four images for every `v*` tag and
publishes them to GHCR. To publish the same images to ECR (what ECS pulls),
set these repository variables:

| Variable | Example |
|---|---|
| `ECR_PUSH` | `true` |
| `AWS_REGION` | `eu-west-2` |
| `ECR_REGISTRY` | `000000000000.dkr.ecr.eu-west-2.amazonaws.com` |
| `ECR_PREFIX` | `swolo-production` |
| `API_HOSTNAME` | `api.swolo.app` (health check) |
| `ECS_CLUSTER` | from `terraform output ecs_cluster` |
| `MIGRATE_TASK_DEFINITION` | from `terraform output migrate_task_definition` |
| `ECS_SUBNETS`, `ECS_SECURITY_GROUP` | private subnet ids and the service security group |
| `DEPLOY_ENABLED` | `true` only when deployment is approved |

Plus the environment secret `AWS_ROLE_ARN` (OIDC role with ECR push, ECS
deploy and `iam:PassRole`). `.github/workflows/deploy.yml` skips cleanly until
`DEPLOY_ENABLED` is set and the confirmation input is `deploy`.

## Deliberate omissions

- No WAF, CDN or cross-region replica yet. See `terraform/README.md`.
- `terraform validate` and `plan` were not run in this environment because the
  Terraform binary and AWS credentials are absent. Run both before apply.
- The Docker images were not built here because Docker is absent. The build
  targets, compose file and workflows were syntax-checked only.
