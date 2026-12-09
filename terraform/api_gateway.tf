# Supplied by the ECS/network owner: an ALB/NLB listener ARN or Cloud Map service ARN
# plus an existing VPC link in the same account and region.
variable "api_private_integration_uri" {
  type        = string
  description = "Private HTTP API integration URI (listener or Cloud Map service ARN)"
}

variable "api_vpc_link_id" {
  type        = string
  description = "Existing API Gateway VPC link ID for the ECS private integration"
}

variable "frontend_origins" {
  type        = list(string)
  description = "Exact browser origins allowed to call the API"
  default     = []
}

resource "aws_apigatewayv2_api" "tracker" {
  name          = "fraternity-points-tracker"
  protocol_type = "HTTP"

  cors_configuration {
    allow_origins = var.frontend_origins
    allow_methods = ["GET", "POST", "OPTIONS"]
    allow_headers = ["authorization", "content-type"]
    max_age       = 300
  }
}

resource "aws_apigatewayv2_authorizer" "cognito" {
  api_id           = aws_apigatewayv2_api.tracker.id
  authorizer_type  = "JWT"
  identity_sources = ["$request.header.Authorization"]
  name             = "cognito-access-token"

  jwt_configuration {
    audience = [aws_cognito_user_pool_client.browser.id]
    issuer   = "https://cognito-idp.${data.aws_region.current.name}.amazonaws.com/${aws_cognito_user_pool.tracker.id}"
  }
}

resource "aws_apigatewayv2_integration" "ecs" {
  api_id                 = aws_apigatewayv2_api.tracker.id
  integration_type       = "HTTP_PROXY"
  integration_method     = "ANY"
  connection_type        = "VPC_LINK"
  connection_id          = var.api_vpc_link_id
  integration_uri        = var.api_private_integration_uri
  payload_format_version = "1.0"

  request_parameters = {
    "overwrite:path" = "$request.path"
  }
}

locals {
  protected_routes = toset([
    "GET /events", "POST /events", "GET /events/{event_id}",
    "GET /events/{event_id}/attendance", "POST /events/{event_id}/attendance",
    "GET /members",
    "GET /members/me/points", "GET /members/me/history",
    "GET /members/{member_id}/points", "GET /members/{member_id}/history",
    "POST /members/{member_id}/points", "POST /members",
    "POST /members/{member_id}/inactivate", "GET /leaderboard",
  ])
}

resource "aws_apigatewayv2_route" "protected" {
  for_each           = local.protected_routes
  api_id             = aws_apigatewayv2_api.tracker.id
  route_key          = each.value
  target             = "integrations/${aws_apigatewayv2_integration.ecs.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.cognito.id
}

resource "aws_apigatewayv2_route" "health" {
  api_id    = aws_apigatewayv2_api.tracker.id
  route_key = "GET /health"
  target    = "integrations/${aws_apigatewayv2_integration.ecs.id}"
}

resource "aws_apigatewayv2_stage" "default" {
  api_id      = aws_apigatewayv2_api.tracker.id
  name        = "$default"
  auto_deploy = true

  default_route_settings {
    throttling_burst_limit   = 100
    throttling_rate_limit    = 50
    detailed_metrics_enabled = true
  }

  access_log_settings {
    destination_arn = aws_cloudwatch_log_group.api_access.arn
    format          = jsonencode({ requestId = "$context.requestId", routeKey = "$context.routeKey", status = "$context.status", responseLatency = "$context.responseLatency", integrationStatus = "$context.integrationStatus" })
  }
}

output "api_endpoint" {
  value = aws_apigatewayv2_api.tracker.api_endpoint
}
