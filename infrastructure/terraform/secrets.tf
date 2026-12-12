locals {
  database_name = replace(var.project, "-", "")
  database_url  = "postgresql://swolo:${urlencode(random_password.database.result)}@${aws_db_instance.main.address}:5432/${local.database_name}?sslmode=require"
  redis_url     = "rediss://${aws_elasticache_replication_group.main.primary_endpoint_address}:6379"

  # Generated values only. Provider keys (Stripe, Apple, Google, moderation,
  # push credentials) are added to this secret by the operator before the
  # services start; the API merges the JSON into its environment at boot.
  app_secrets = {
    DATABASE_URL          = local.database_url
    REDIS_URL             = local.redis_url
    JWT_SIGNING_KEY       = random_password.jwt.result
    STAFF_JWT_SIGNING_KEY = random_password.staff_jwt.result
    REFRESH_TOKEN_PEPPER  = random_password.refresh_pepper.result
    SUPPORT_EMAIL         = var.support_email
  }
}

resource "aws_secretsmanager_secret" "app" {
  name                    = "${local.name}/app"
  description             = "${local.name} runtime secrets"
  kms_key_id              = aws_kms_key.data.arn
  recovery_window_in_days = 7
}

resource "aws_secretsmanager_secret_version" "app" {
  secret_id     = aws_secretsmanager_secret.app.id
  secret_string = jsonencode(local.app_secrets)

  lifecycle {
    ignore_changes = [secret_string]
  }
}
