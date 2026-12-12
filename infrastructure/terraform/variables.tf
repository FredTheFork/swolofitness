variable "project" {
  description = "Short project name used in resource names."
  type        = string
  default     = "swolo"
}

variable "environment" {
  description = "Deployment environment class. One state per environment."
  type        = string
  default     = "production"

  validation {
    condition     = contains(["production", "closed-test"], var.environment)
    error_message = "environment must be production or closed-test. Staging is not a standing environment (ADR-067)."
  }
}

variable "aws_region" {
  description = "AWS region. UK-first launch baseline (A-03)."
  type        = string
  default     = "eu-west-2"
}

variable "availability_zones" {
  description = "Two availability zones in the selected region."
  type        = list(string)
  default     = ["eu-west-2a", "eu-west-2b"]
}

variable "vpc_cidr" {
  description = "VPC CIDR block."
  type        = string
  default     = "10.40.0.0/16"
}

variable "api_image_tag" {
  description = "Immutable image tag for the API (commit SHA)."
  type        = string
  default     = "latest"
}

variable "realtime_image_tag" {
  description = "Immutable image tag for the realtime gateway (commit SHA)."
  type        = string
  default     = "latest"
}

variable "worker_image_tag" {
  description = "Immutable image tag for the worker (commit SHA)."
  type        = string
  default     = "latest"
}

variable "migrate_image_tag" {
  description = "Immutable image tag for the one-off migration task (commit SHA)."
  type        = string
  default     = "latest"
}

variable "api_origin" {
  description = "Public HTTPS origin of the API, for example https://api.example.com."
  type        = string
}

variable "realtime_url" {
  description = "Public WSS URL of the realtime gateway, for example wss://realtime.example.com."
  type        = string
}

variable "realtime_hostname" {
  description = "Host header used to route realtime traffic. Empty means no host rule is created."
  type        = string
  default     = ""
}

variable "admin_hostname" {
  description = "Host header for the staff console. Empty keeps the console off the public load balancer."
  type        = string
  default     = ""
}

variable "admin_allowed_cidrs" {
  description = "Optional source CIDRs allowed to reach the staff console. Empty allows any source that reaches the ALB."
  type        = list(string)
  default     = []
}

variable "email_from" {
  description = "Verified transactional sender, for example 'SWOLO <no-reply@swolo.app>'."
  type        = string
}

variable "support_email" {
  description = "Published support address."
  type        = string
}

variable "apple_bundle_id" {
  description = "Apple bundle identifier used to verify StoreKit transactions."
  type        = string
}

variable "google_play_package_name" {
  description = "Google Play package name used to verify purchase tokens."
  type        = string
}

variable "route53_zone_id" {
  description = "Optional Route 53 hosted zone for the API and realtime aliases. Empty creates no DNS records."
  type        = string
  default     = ""
}

variable "map_style_url" {
  description = "Absolute HTTPS map style URL. Must be licensed before launch."
  type        = string
}

variable "certificate_arn" {
  description = "ACM certificate for the HTTPS listener. Empty creates an HTTP-only stack for a closed test."
  type        = string
  default     = ""
}

variable "db_instance_class" {
  description = "RDS instance class."
  type        = string
  default     = "db.t4g.medium"
}

variable "db_allocated_storage" {
  description = "Allocated database storage in GiB."
  type        = number
  default     = 50
}

variable "db_max_allocated_storage" {
  description = "Storage autoscaling ceiling in GiB."
  type        = number
  default     = 200
}

variable "db_multi_az" {
  description = "Run the database in Multi-AZ. Keep true for production."
  type        = bool
  default     = true
}

variable "db_deletion_protection" {
  description = "Protect the database from accidental deletion."
  type        = bool
  default     = true
}

variable "redis_node_type" {
  description = "ElastiCache node type."
  type        = string
  default     = "cache.t4g.small"
}

variable "redis_multi_az" {
  description = "Run Redis with a replica and automatic failover."
  type        = bool
  default     = true
}

variable "api_cpu" {
  type    = number
  default = 1024
}

variable "api_memory" {
  type    = number
  default = 2048
}

variable "api_desired_count" {
  type    = number
  default = 2
}

variable "realtime_cpu" {
  type    = number
  default = 512
}

variable "realtime_memory" {
  type    = number
  default = 1024
}

variable "realtime_desired_count" {
  type    = number
  default = 2
}

variable "worker_cpu" {
  type    = number
  default = 512
}

variable "worker_memory" {
  type    = number
  default = 1024
}

variable "worker_desired_count" {
  type    = number
  default = 1
}

variable "log_retention_days" {
  type    = number
  default = 30
}

variable "alarm_email" {
  description = "Optional email for CloudWatch alarm notifications. Empty creates no subscription."
  type        = string
  default     = ""
}

variable "enable_container_insights" {
  type    = bool
  default = true
}
