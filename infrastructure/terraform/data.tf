data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

resource "aws_kms_key" "data" {
  description             = "${local.name} data at rest (RDS, S3, SQS, Secrets Manager)"
  enable_key_rotation     = true
  deletion_window_in_days = 30
  tags                    = { Name = "${local.name}-data" }
}

resource "aws_kms_alias" "data" {
  name          = "alias/${local.name}-data"
  target_key_id = aws_kms_key.data.key_id
}

resource "random_password" "database" {
  length           = 32
  special          = true
  override_special = "!#$%&*()-_=+[]{}<>:?"
}

resource "random_password" "jwt" {
  length  = 48
  special = false
}

resource "random_password" "staff_jwt" {
  length  = 48
  special = false
}

resource "random_password" "refresh_pepper" {
  length  = 48
  special = false
}

resource "random_id" "bucket" {
  byte_length = 4
}
