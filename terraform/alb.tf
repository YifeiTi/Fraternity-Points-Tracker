variable "backend_container_port" {
  type        = number
  description = "FastAPI container port; coordinate with the ECS task definition"
  default     = 8000
  validation {
    condition     = var.backend_container_port >= 1 && var.backend_container_port <= 65535 && floor(var.backend_container_port) == var.backend_container_port
    error_message = "The backend port must be an integer from 1 through 65535."
  }
}

resource "aws_security_group" "api_link" {
  name_prefix = "fpt-api-link-"
  description = "API Gateway VPC link; outbound only to the internal ALB"
  vpc_id      = aws_vpc.backend.id
}

resource "aws_security_group" "backend_alb" {
  name_prefix = "fpt-alb-"
  description = "Internal ALB; accepts traffic only from the API VPC link"
  vpc_id      = aws_vpc.backend.id
}

resource "aws_vpc_security_group_egress_rule" "link_to_alb" {
  security_group_id            = aws_security_group.api_link.id
  referenced_security_group_id = aws_security_group.backend_alb.id
  ip_protocol                  = "tcp"
  from_port                    = 80
  to_port                      = 80
}

resource "aws_vpc_security_group_ingress_rule" "alb_from_link" {
  security_group_id            = aws_security_group.backend_alb.id
  referenced_security_group_id = aws_security_group.api_link.id
  ip_protocol                  = "tcp"
  from_port                    = 80
  to_port                      = 80
}

resource "aws_vpc_security_group_egress_rule" "alb_to_tasks" {
  security_group_id            = aws_security_group.backend_alb.id
  referenced_security_group_id = aws_security_group.ecs_task.id
  ip_protocol                  = "tcp"
  from_port                    = var.backend_container_port
  to_port                      = var.backend_container_port
}

resource "aws_vpc_security_group_ingress_rule" "tasks_from_alb" {
  security_group_id            = aws_security_group.ecs_task.id
  referenced_security_group_id = aws_security_group.backend_alb.id
  ip_protocol                  = "tcp"
  from_port                    = var.backend_container_port
  to_port                      = var.backend_container_port
  description                  = "FastAPI and health checks from the internal ALB"

  lifecycle {
    precondition {
      condition     = aws_security_group.ecs_task.vpc_id == aws_vpc.backend.id
      error_message = "The ECS task security group must belong to the backend VPC."
    }
  }
}

resource "aws_lb" "backend" {
  name_prefix                = "fpt-"
  internal                   = true
  load_balancer_type         = "application"
  subnets                    = aws_subnet.backend[*].id
  security_groups            = [aws_security_group.backend_alb.id]
  drop_invalid_header_fields = true

  lifecycle {
    precondition {
      condition     = alltrue([for subnet in aws_subnet.backend : subnet.vpc_id == aws_vpc.backend.id])
      error_message = "All ALB subnets must belong to the backend VPC."
    }
    precondition {
      condition     = length(toset([for subnet in aws_subnet.backend : subnet.availability_zone])) >= 2
      error_message = "The ALB needs subnets in at least two distinct availability zones."
    }
  }
}

resource "aws_lb_target_group" "backend" {
  name_prefix = "fpt-"
  vpc_id      = aws_vpc.backend.id
  target_type = "ip"
  protocol    = "HTTP"
  port        = var.backend_container_port

  health_check {
    enabled             = true
    path                = "/health"
    port                = "traffic-port"
    protocol            = "HTTP"
    matcher             = "200"
    interval            = 30
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }
}

resource "aws_lb_listener" "backend" {
  load_balancer_arn = aws_lb.backend.arn
  protocol          = "HTTP"
  port              = 80
  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.backend.arn
  }
}

resource "aws_apigatewayv2_vpc_link" "backend" {
  name               = "${var.project}-api-link"
  subnet_ids         = aws_subnet.backend[*].id
  security_group_ids = [aws_security_group.api_link.id]
}

# ECS service.load_balancer must reference this target group. ECS registers and
# deregisters task IPs; do not pin task IPs with aws_lb_target_group_attachment.
output "backend_target_group_arn" {
  value = aws_lb_target_group.backend.arn
}

output "backend_listener_arn" {
  value = aws_lb_listener.backend.arn
}

output "backend_alb_security_group_id" {
  value = aws_security_group.backend_alb.id
}

output "api_vpc_link_id" {
  value = aws_apigatewayv2_vpc_link.backend.id
}
