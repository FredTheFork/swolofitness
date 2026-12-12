resource "aws_sqs_queue" "dead_letter" {
  name                              = "${local.name}-domain-dlq"
  message_retention_seconds         = 1209600
  kms_master_key_id                 = aws_kms_key.data.arn
  kms_data_key_reuse_period_seconds = 300
  tags                              = { Name = "${local.name}-domain-dlq" }
}

resource "aws_sqs_queue" "domain" {
  name                              = "${local.name}-domain"
  visibility_timeout_seconds        = 120
  message_retention_seconds         = 345600
  receive_wait_time_seconds         = 20
  kms_master_key_id                 = aws_kms_key.data.arn
  kms_data_key_reuse_period_seconds = 300

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.dead_letter.arn
    maxReceiveCount     = 5
  })

  tags = { Name = "${local.name}-domain" }
}
