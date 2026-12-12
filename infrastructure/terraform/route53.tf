locals {
  api_hostname      = split("://", var.api_origin)[1]
  realtime_zone_dns = var.realtime_hostname == "" ? null : var.realtime_hostname
}

resource "aws_route53_record" "api" {
  count   = var.route53_zone_id == "" ? 0 : 1
  zone_id = var.route53_zone_id
  name    = local.api_hostname
  type    = "A"

  alias {
    name                   = aws_lb.main.dns_name
    zone_id                = aws_lb.main.zone_id
    evaluate_target_health = true
  }
}

resource "aws_route53_record" "realtime" {
  count   = var.route53_zone_id == "" || local.realtime_zone_dns == null ? 0 : 1
  zone_id = var.route53_zone_id
  name    = local.realtime_zone_dns
  type    = "A"

  alias {
    name                   = aws_lb.main.dns_name
    zone_id                = aws_lb.main.zone_id
    evaluate_target_health = true
  }
}
