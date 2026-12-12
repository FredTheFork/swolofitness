resource "aws_sns_topic" "alarms" {
  name              = "${local.name}-alarms"
  kms_master_key_id = aws_kms_key.data.id
}

resource "aws_sns_topic_subscription" "email" {
  count     = var.alarm_email == "" ? 0 : 1
  topic_arn = aws_sns_topic.alarms.arn
  protocol  = "email"
  endpoint  = var.alarm_email
}

locals {
  alarm_actions = [aws_sns_topic.alarms.arn]

  alarms = {
    api_5xx = {
      description = "API target returned 5xx responses"
      namespace   = "AWS/ApplicationELB"
      metric      = "HTTPCode_Target_5XX_Count"
      dimensions  = { LoadBalancer = aws_lb.main.arn_suffix, TargetGroup = aws_lb_target_group.api.arn_suffix }
      statistic   = "Sum"
      comparison  = "GreaterThanOrEqualToThreshold"
      threshold   = 5
      period      = 300
    }
    realtime_unhealthy = {
      description = "Realtime target has no healthy hosts"
      namespace   = "AWS/ApplicationELB"
      metric      = "UnHealthyHostCount"
      dimensions  = { LoadBalancer = aws_lb.main.arn_suffix, TargetGroup = aws_lb_target_group.realtime.arn_suffix }
      statistic   = "Maximum"
      comparison  = "GreaterThanOrEqualToThreshold"
      threshold   = 1
      period      = 60
    }
    database_cpu = {
      description = "Database CPU is above 80%"
      namespace   = "AWS/RDS"
      metric      = "CPUUtilization"
      dimensions  = { DBInstanceIdentifier = aws_db_instance.main.identifier }
      statistic   = "Average"
      comparison  = "GreaterThanOrEqualToThreshold"
      threshold   = 80
      period      = 300
    }
    database_storage = {
      description = "Database free storage is below 10 GiB"
      namespace   = "AWS/RDS"
      metric      = "FreeStorageSpace"
      dimensions  = { DBInstanceIdentifier = aws_db_instance.main.identifier }
      statistic   = "Average"
      comparison  = "LessThanThreshold"
      threshold   = 10737418240
      period      = 300
    }
    queue_backlog = {
      description = "Domain queue has a sustained backlog"
      namespace   = "AWS/SQS"
      metric      = "ApproximateNumberOfMessagesVisible"
      dimensions  = { QueueName = aws_sqs_queue.domain.name }
      statistic   = "Average"
      comparison  = "GreaterThanOrEqualToThreshold"
      threshold   = 100
      period      = 300
    }
    redis_cpu = {
      description = "Redis engine CPU is above 75%"
      namespace   = "AWS/ElastiCache"
      metric      = "EngineCPUUtilization"
      dimensions  = { ReplicationGroupId = aws_elasticache_replication_group.main.id }
      statistic   = "Average"
      comparison  = "GreaterThanOrEqualToThreshold"
      threshold   = 75
      period      = 300
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "service" {
  for_each = local.alarms

  alarm_name          = "${local.name}-${each.key}"
  alarm_description   = each.value.description
  namespace           = each.value.namespace
  metric_name         = each.value.metric
  dimensions          = each.value.dimensions
  comparison_operator = each.value.comparison
  statistic           = each.value.statistic
  threshold           = each.value.threshold
  period              = each.value.period
  evaluation_periods  = 2
  datapoints_to_alarm = 2
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.alarm_actions
  ok_actions          = local.alarm_actions
}
