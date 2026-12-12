output "api_origin" {
  description = "Public API origin."
  value       = var.api_origin
}

output "realtime_url" {
  description = "Public realtime URL."
  value       = var.realtime_url
}

output "load_balancer_dns" {
  description = "ALB DNS name. Point the API hostname at it."
  value       = aws_lb.main.dns_name
}

output "ecs_cluster" {
  description = "ECS cluster name for deploy scripts."
  value       = aws_ecs_cluster.main.name
}

output "ecs_services" {
  description = "ECS service names."
  value = {
    api      = aws_ecs_service.api.name
    realtime = aws_ecs_service.realtime.name
    worker   = aws_ecs_service.worker.name
  }
}

output "migrate_task_definition" {
  description = "Task definition ARN for the one-off migration job."
  value       = aws_ecs_task_definition.migrate.arn
}

output "media_bucket" {
  description = "S3 media bucket."
  value       = aws_s3_bucket.media.bucket
}

output "domain_queue_url" {
  description = "SQS domain queue URL."
  value       = aws_sqs_queue.domain.url
}

output "app_secret_arn" {
  description = "Secrets Manager secret holding runtime secrets."
  value       = aws_secretsmanager_secret.app.arn
}

output "ecr_repositories" {
  description = "ECR repository URLs by service."
  value       = { for key, repo in aws_ecr_repository.service : key => repo.repository_url }
}
