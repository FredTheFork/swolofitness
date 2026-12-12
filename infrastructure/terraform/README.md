# Terraform — production stack, not applied

**Status: complete enough to plan, never applied here. No AWS account, state
bucket, credential, domain or billable resource exists.** Activation needs the
owner's explicit spend approval (`docs/RELEASE_GATES.md`, ADR-062).

This stack is the executable form of
[`docs/architecture/INFRASTRUCTURE.md`](../../docs/architecture/INFRASTRUCTURE.md).
That document explains the design; this folder is the implementation.

## What it creates

| File | Resources |
|---|---|
| `network.tf` | VPC, two public and two private subnets, NAT, route tables |
| `security.tf` | Security groups for ALB, services, database and Redis |
| `rds.tf` | PostgreSQL 16 with KMS encryption, 35-day backups, enhanced monitoring, optional Multi-AZ |
| `redis.tf` | ElastiCache Redis 7 with TLS, at-rest encryption, replica and failover |
| `s3.tf` | Media bucket with block-public-access, KMS, versioning, lifecycle, TLS-only policy |
| `sqs.tf` | Domain queue and dead-letter queue with redrive |
| `secrets.tf` | Runtime secret with generated database URL, Redis URL and signing keys |
| `ecr.tf` | Immutable, scanned image repositories for api, realtime, worker and migrate |
| `iam.tf` | ECS execution and task roles with least-privilege S3, SQS, SES, Secrets and KMS access |
| `alb.tf` | ALB, health-checked target groups, HTTPS listener, host rules for realtime and the staff console |
| `ecs.tf` | Cluster, log groups, task definitions and services for api, realtime and worker, plus the migration task |
| `observability.tf` | SNS alarms for 5xx, unhealthy hosts, database CPU/storage, queue backlog and Redis CPU |
| `route53.tf` | Optional API and realtime alias records |
| `outputs.tf` | Cluster, services, migration task, bucket, queue, secret and repository URLs |

## Apply sequence

```bash
# 1. Remote state (create once, outside this stack)
aws s3api create-bucket --bucket swolo-terraform-state --region eu-west-2 \
  --create-bucket-configuration LocationConstraint=eu-west-2

# 2. Plan
terraform init \
  -backend-config="bucket=swolo-terraform-state" \
  -backend-config="key=production/terraform.tfstate" \
  -backend-config="region=eu-west-2" \
  -backend-config="use_lockfile=true"
terraform plan -var-file=terraform.tfvars -out plan.tfplan

# 3. Apply only after review and the owner's spend approval.
terraform apply plan.tfplan
```

## After apply, before first boot

1. Add provider keys to the `swolo-production/app` secret. The API merges the
   JSON into its environment before configuration validation.
2. Publish the legal documents and set `TERMS_URL`, `PRIVACY_URL`,
   `COMMUNITY_GUIDELINES_URL`, `SUPPORT_URL`, `ACCOUNT_DELETION_URL` in the
   secret or the task environment.
3. Verify the SES sender domain and move it out of the sandbox.
4. Confirm the ATTESTATION, MODERATION and PLACES provider accounts exist; the
   task definitions select the licensed drivers.
5. Run the migration task once, then confirm `/health/ready` is green.
6. Run the restore drill in [`../BACKUP_RESTORE.md`](../BACKUP_RESTORE.md).

## Deliberate gaps

- No WAF yet. Add AWS WAF to the ALB before public launch if the threat model
  requires it; the API has its own rate limits.
- No CloudFront. Media URLs are presigned S3 URLs; add a CDN only when media
  volume justifies the cost.
- No cross-region replica. The RPO/RTO targets in `BACKUP_RESTORE.md` assume a
  single-region restore.
- `terraform validate` and `plan` were not run here: the Terraform binary and
  AWS credentials are absent in this environment. Run both before apply.
