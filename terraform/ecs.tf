variable "backend_image_tag" {
  type        = string
  description = "40-character Git commit SHA of an image already built and pushed to this project's ECR repository"
  validation {
    condition     = can(regex("^[0-9a-f]{40}$", var.backend_image_tag))
    error_message = "Use the full Git SHA tag from a successful backend image build; no image is assumed to exist."
  }
}

variable "backend_desired_count" {
  type        = number
  description = "Backend task count for the course environment"
  default     = 1
  validation {
    condition     = var.backend_desired_count >= 0 && var.backend_desired_count <= 2 && floor(var.backend_desired_count) == var.backend_desired_count
    error_message = "Use 0, 1, or 2 tasks for this course configuration."
  }
}

data "aws_caller_identity" "deployment" {}
data "aws_partition" "current" {}

locals {
  ecs_container_name = "backend"
  # ECS does not support restricting SourceArn to an individual cluster here.
  ecs_assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRole"
      Principal = { Service = "ecs-tasks.amazonaws.com" }
      Condition = {
        StringEquals = { "aws:SourceAccount" = data.aws_caller_identity.deployment.account_id }
        ArnLike      = { "aws:SourceArn" = "arn:${data.aws_partition.current.partition}:ecs:${data.aws_region.current.name}:${data.aws_caller_identity.deployment.account_id}:*" }
      }
    }]
  })
}

resource "aws_iam_role" "ecs_execution" {
  name_prefix        = "fpt-execution-"
  assume_role_policy = local.ecs_assume_role_policy
}

resource "aws_iam_role_policy" "ecs_execution" {
  name = "pull-backend-image-and-write-logs"
  role = aws_iam_role.ecs_execution.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["ecr:GetAuthorizationToken"]
        Resource = "*" # This ECR operation does not support resource-level scope.
      },
      {
        Effect   = "Allow"
        Action   = ["ecr:BatchCheckLayerAvailability", "ecr:GetDownloadUrlForLayer", "ecr:BatchGetImage"]
        Resource = aws_ecr_repository.events_point_tracker.arn
      },
      {
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.ecs.arn}:*"
      },
    ]
  })
}

resource "aws_iam_role" "ecs_task" {
  name_prefix        = "fpt-task-"
  assume_role_policy = local.ecs_assume_role_policy
}

# This application currently only implements member lookup. Add scoped business
# permissions when Yifei's actual persistence calls are implemented and reviewed.
resource "aws_iam_role_policy" "ecs_members" {
  name   = "read-member-for-authentication"
  role   = aws_iam_role.ecs_task.id
  policy = local.member_lookup_iam_policy
}

resource "aws_iam_role_policy" "ecs_data_access" {
  name = "data-access"
  role = aws_iam_role.ecs_task.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        #no need for querying in these two
        Action   = ["dynamodb:GetItem", "dynamodb:Scan", "dynamodb:PutItem", "dynamodb:UpdateItem"]
        Resource = [aws_dynamodb_table.members.arn, aws_dynamodb_table.events.arn]
      },

      {
        Effect = "Allow"
        Action = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:Query"]
        #Need to include the indexes too, reads as arn/index/whatever-names
        Resource = [
          aws_dynamodb_table.attendance.arn,
          "${aws_dynamodb_table.attendance.arn}/index/*",
        ],
      },
      {
        Effect   = "Allow"
        Action   = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem", "dynamodb:Query"]
        Resource = [aws_dynamodb_table.registration.arn, "${aws_dynamodb_table.registration.arn}/index/*"]
      },

      #give ecr the ability to control subscriptions
      {
        Effect = "Allow"
        Action = ["sns:Subscribe"]
        Resource = [
          aws_sns_topic.event_updates.arn,
          aws_sns_topic.promotion_notification.arn,
        ]
      },
      {
        Effect   = "Allow"
        Action   = ["sns:Publish"]
        Resource = [aws_sns_topic.promotion_notification.arn]
      }
    ]
    }
  )
}

resource "aws_cloudwatch_log_group" "ecs" {
  name              = "/ecs/${var.project}/backend"
  retention_in_days = 14
}

resource "aws_ecs_cluster" "backend" {
  name = "${var.project}-cluster"
}

resource "aws_ecs_task_definition" "backend" {
  family                   = "${var.project}-backend"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = "256"
  memory                   = "512"
  execution_role_arn       = aws_iam_role.ecs_execution.arn
  task_role_arn            = aws_iam_role.ecs_task.arn

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  container_definitions = jsonencode([{
    name                   = local.ecs_container_name
    image                  = "${aws_ecr_repository.events_point_tracker.repository_url}:${var.backend_image_tag}"
    essential              = true
    user                   = "10001:10001"
    readonlyRootFilesystem = true
    stopTimeout            = 60
    # Gateway already provides sanitized access logs; avoid raw path/query logs.
    command = [
      "python", "-m", "uvicorn", "backend.main:app",
      "--host", "0.0.0.0", "--port", tostring(var.backend_container_port), "--no-access-log",
    ]
    portMappings = [{
      containerPort = var.backend_container_port
      hostPort      = var.backend_container_port
      protocol      = "tcp"
    }]
    environment = [
      { name = "AWS_REGION", value = data.aws_region.current.name },
      { name = "COGNITO_USER_POOL_ID", value = aws_cognito_user_pool.tracker.id },
      { name = "COGNITO_APP_CLIENT_ID", value = aws_cognito_user_pool_client.browser.id },
      { name = "MEMBERS_TABLE_NAME", value = aws_dynamodb_table.members.name },
      { name = "CORS_ORIGINS", value = jsonencode(var.frontend_origins) },
      #Not needed right now because we don't have enough time for semester leaderboards, keeping for future tho
      { name = "SEMESTER_TIMEZONE", value = "America/New_York" },

      #Yifei changes: added the values for my table names to env
      { name = "EVENTS_TABLE_NAME", value = aws_dynamodb_table.events.name },
      { name = "ATTENDANCE_TABLE_NAME", value = aws_dynamodb_table.attendance.name },
      { name = "REGISTRATIONS_TABLE_NAME", value = aws_dynamodb_table.registration.name },
      { name = "EVENT_UPDATES_TOPIC_ARN", value = aws_sns_topic.event_updates.arn },
      { name = "PROMOTIONS_TOPIC_ARN", value = aws_sns_topic.promotion_notification.arn },
    ]
    healthCheck = {
      command = [
        "CMD-SHELL",
        "python -c \"import urllib.request; urllib.request.urlopen('http://127.0.0.1:${var.backend_container_port}/health', timeout=3)\"",
      ]
      interval    = 30
      timeout     = 5
      retries     = 3
      startPeriod = 30
    }
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group         = aws_cloudwatch_log_group.ecs.name
        awslogs-region        = data.aws_region.current.name
        awslogs-stream-prefix = "backend"
      }
    }
  }])
}

resource "aws_ecs_service" "backend" {
  name                               = "${var.project}-backend"
  cluster                            = aws_ecs_cluster.backend.id
  task_definition                    = aws_ecs_task_definition.backend.arn
  desired_count                      = var.backend_desired_count
  launch_type                        = "FARGATE"
  platform_version                   = "1.4.0"
  health_check_grace_period_seconds  = 60
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200
  wait_for_steady_state              = true

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  network_configuration {
    subnets          = aws_subnet.backend[*].id
    security_groups  = [aws_security_group.ecs_task.id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.backend.arn
    container_name   = local.ecs_container_name
    container_port   = var.backend_container_port
  }

  depends_on = [
    aws_lb_listener.backend,
    aws_iam_role_policy.ecs_execution,
    aws_iam_role_policy.ecs_members,
    aws_route.private_outbound,
    aws_route_table_association.backend,
    aws_vpc_security_group_ingress_rule.tasks_from_alb,
    aws_vpc_security_group_egress_rule.alb_to_tasks,
    aws_vpc_security_group_egress_rule.tasks_https,

    aws_iam_role_policy.ecs_data_access,
  ]
}

output "ecs_cluster_name" {
  value = aws_ecs_cluster.backend.name
}

output "ecs_service_name" {
  value = aws_ecs_service.backend.name
}
