resource "aws_ecs_cluster" "main" {
  name = local.name

  setting {
    name  = "containerInsights"
    value = var.enable_container_insights ? "enabled" : "disabled"
  }
}

resource "aws_cloudwatch_log_group" "api" {
  name              = "/ecs/${local.name}/api"
  retention_in_days = var.log_retention_days
  kms_key_id        = aws_kms_key.data.arn
}

resource "aws_cloudwatch_log_group" "realtime" {
  name              = "/ecs/${local.name}/realtime"
  retention_in_days = var.log_retention_days
  kms_key_id        = aws_kms_key.data.arn
}

resource "aws_cloudwatch_log_group" "worker" {
  name              = "/ecs/${local.name}/worker"
  retention_in_days = var.log_retention_days
  kms_key_id        = aws_kms_key.data.arn
}

resource "aws_cloudwatch_log_group" "migrate" {
  name              = "/ecs/${local.name}/migrate"
  retention_in_days = 30
  kms_key_id        = aws_kms_key.data.arn
}

locals {
  common_environment = [
    { name = "NODE_ENV", value = "production" },
    { name = "APP_ENV", value = "production" },
    { name = "APP_ORIGIN", value = var.api_origin },
    { name = "LOG_LEVEL", value = "info" },
    { name = "API_BIND", value = "0.0.0.0" },
    { name = "API_PORT", value = "3000" },
    { name = "ADMIN_BIND", value = "0.0.0.0" },
    { name = "ADMIN_PORT", value = "3002" },
    { name = "REALTIME_BIND", value = "0.0.0.0" },
    { name = "REALTIME_PORT", value = "3001" },
    { name = "REALTIME_URL", value = var.realtime_url },
    { name = "CACHE_DRIVER", value = "elasticache" },
    { name = "STORAGE_DRIVER", value = "s3" },
    { name = "S3_BUCKET", value = aws_s3_bucket.media.bucket },
    { name = "S3_REGION", value = var.aws_region },
    { name = "S3_SIGNED_URL_TTL_SECONDS", value = "900" },
    { name = "QUEUE_DRIVER", value = "sqs" },
    { name = "SQS_QUEUE_URL", value = aws_sqs_queue.domain.url },
    { name = "SQS_REGION", value = var.aws_region },
    { name = "EMAIL_DRIVER", value = "ses" },
    { name = "SES_REGION", value = var.aws_region },
    { name = "EMAIL_FROM", value = var.email_from },
    { name = "SUPPORT_EMAIL", value = var.support_email },
    { name = "PAYMENT_DRIVER", value = "stripe" },
    { name = "STORE_BILLING_DRIVER", value = "store" },
    { name = "APPLE_BUNDLE_ID", value = var.apple_bundle_id },
    { name = "APPLE_IAP_ENVIRONMENT", value = "production" },
    { name = "GOOGLE_PLAY_PACKAGE_NAME", value = var.google_play_package_name },
    { name = "PUSH_DRIVER", value = "apns" },
    { name = "PLACES_DRIVER", value = "licensed" },
    { name = "MODERATION_DRIVER", value = "licensed" },
    { name = "ATTESTATION_DRIVER", value = "platform" },
    { name = "SECRETS_DRIVER", value = "aws-secrets-manager" },
    { name = "AWS_SECRETS_MANAGER_SECRET_ID", value = aws_secretsmanager_secret.app.name },
    { name = "MAP_STYLE_URL", value = var.map_style_url },
    { name = "CAPABILITIES", value = "{}" },
  ]

  api_environment = concat(local.common_environment, [])
}

resource "aws_ecs_task_definition" "api" {
  family                   = "${local.name}-api"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.api_cpu
  memory                   = var.api_memory
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task.arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  container_definitions = jsonencode([{
    name      = "api"
    image     = "${aws_ecr_repository.service["api"].repository_url}:${var.api_image_tag}"
    essential = true

    portMappings = [
      { containerPort = 3000, protocol = "tcp" },
      { containerPort = 3002, protocol = "tcp" },
    ]

    environment = local.api_environment

    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.api.name
        "awslogs-region"        = var.aws_region
        "awslogs-stream-prefix" = "api"
      }
    }

    healthCheck = {
      command     = ["CMD-SHELL", "node -e \"fetch('http://127.0.0.1:3000/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))\""]
      interval    = 30
      timeout     = 5
      retries     = 3
      startPeriod = 60
    }
  }])

  tags = { Name = "${local.name}-api" }
}

resource "aws_ecs_task_definition" "realtime" {
  family                   = "${local.name}-realtime"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.realtime_cpu
  memory                   = var.realtime_memory
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task.arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  container_definitions = jsonencode([{
    name      = "realtime"
    image     = "${aws_ecr_repository.service["realtime"].repository_url}:${var.realtime_image_tag}"
    essential = true

    portMappings = [{ containerPort = 3001, protocol = "tcp" }]
    environment  = local.common_environment

    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.realtime.name
        "awslogs-region"        = var.aws_region
        "awslogs-stream-prefix" = "realtime"
      }
    }
  }])

  tags = { Name = "${local.name}-realtime" }
}

resource "aws_ecs_task_definition" "worker" {
  family                   = "${local.name}-worker"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.worker_cpu
  memory                   = var.worker_memory
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task.arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  container_definitions = jsonencode([{
    name      = "worker"
    image     = "${aws_ecr_repository.service["worker"].repository_url}:${var.worker_image_tag}"
    essential = true

    environment = local.common_environment

    # The worker has no listener. Readiness is the Redis heartbeat it writes
    # every five seconds; a task with no fresh heartbeat is replaced.
    healthCheck = {
      command     = ["CMD-SHELL", "node --input-type=module -e \"import {Redis} from 'ioredis'; const c = new Redis(process.env.REDIS_URL, {maxRetriesPerRequest: 1, connectTimeout: 2000, lazyConnect: true}); await c.connect(); const v = await c.get('swolo:' + process.env.APP_ENV + ':worker:heartbeat'); await c.quit(); process.exit(v ? 0 : 1);\""]
      interval    = 30
      timeout     = 10
      retries     = 3
      startPeriod = 60
    }

    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.worker.name
        "awslogs-region"        = var.aws_region
        "awslogs-stream-prefix" = "worker"
      }
    }
  }])

  tags = { Name = "${local.name}-worker" }
}

resource "aws_ecs_task_definition" "migrate" {
  family                   = "${local.name}-migrate"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = 512
  memory                   = 1024
  execution_role_arn       = aws_iam_role.execution.arn
  task_role_arn            = aws_iam_role.task.arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  container_definitions = jsonencode([{
    name      = "migrate"
    image     = "${aws_ecr_repository.service["migrate"].repository_url}:${var.migrate_image_tag}"
    essential = true
    command   = ["pnpm", "--filter", "@swolo/platform", "db:migrate"]

    environment = [
      { name = "APP_ENV", value = "production" },
      { name = "SECRETS_DRIVER", value = "env" },
      { name = "MIGRATIONS_DIR", value = "/repo/backend/db/migrations" },
      { name = "LOG_LEVEL", value = "info" },
    ]

    secrets = [
      {
        name      = "DATABASE_URL"
        valueFrom = "${aws_secretsmanager_secret.app.arn}:DATABASE_URL::"
      },
      {
        name      = "JWT_SIGNING_KEY"
        valueFrom = "${aws_secretsmanager_secret.app.arn}:JWT_SIGNING_KEY::"
      },
      {
        name      = "STAFF_JWT_SIGNING_KEY"
        valueFrom = "${aws_secretsmanager_secret.app.arn}:STAFF_JWT_SIGNING_KEY::"
      },
      {
        name      = "REFRESH_TOKEN_PEPPER"
        valueFrom = "${aws_secretsmanager_secret.app.arn}:REFRESH_TOKEN_PEPPER::"
      },
    ]

    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = aws_cloudwatch_log_group.migrate.name
        "awslogs-region"        = var.aws_region
        "awslogs-stream-prefix" = "migrate"
      }
    }
  }])

  tags = { Name = "${local.name}-migrate" }
}

resource "aws_ecs_service" "api" {
  name            = "${local.name}-api"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.api.arn
  desired_count   = var.api_desired_count
  launch_type     = "FARGATE"

  network_configuration {
    subnets          = aws_subnet.private[*].id
    security_groups  = [aws_security_group.service.id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.api.arn
    container_name   = "api"
    container_port   = 3000
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.admin.arn
    container_name   = "api"
    container_port   = 3002
  }

  health_check_grace_period_seconds = 60

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  depends_on = [aws_lb_listener.http, aws_lb_listener.https]

  tags = { Name = "${local.name}-api" }
}

resource "aws_ecs_service" "realtime" {
  name            = "${local.name}-realtime"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.realtime.arn
  desired_count   = var.realtime_desired_count
  launch_type     = "FARGATE"

  network_configuration {
    subnets          = aws_subnet.private[*].id
    security_groups  = [aws_security_group.service.id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.realtime.arn
    container_name   = "realtime"
    container_port   = 3001
  }

  health_check_grace_period_seconds = 30

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  depends_on = [aws_lb_listener.http, aws_lb_listener.https]

  tags = { Name = "${local.name}-realtime" }
}

resource "aws_ecs_service" "worker" {
  name            = "${local.name}-worker"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.worker.arn
  desired_count   = var.worker_desired_count
  launch_type     = "FARGATE"

  network_configuration {
    subnets          = aws_subnet.private[*].id
    security_groups  = [aws_security_group.service.id]
    assign_public_ip = false
  }

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  tags = { Name = "${local.name}-worker" }
}
