# Mocked plan only: no AWS account, remote state, or resource creation.
mock_provider "aws" {
  override_during = plan
  mock_data "aws_region" {
    defaults = { name = "us-east-1" }
  }
  mock_data "aws_availability_zones" {
    defaults = { names = ["us-east-1a", "us-east-1b"] }
  }
  mock_data "aws_caller_identity" {
    defaults = { account_id = "000000000000" }
  }
  mock_data "aws_partition" {
    defaults = { partition = "aws" }
  }
}

variables {
  backend_image_tag     = "0000000000000000000000000000000000000000"
  cognito_domain_prefix = "fpt-offline-test"
  cognito_callback_urls = ["http://localhost:5173/"]
  cognito_logout_urls   = ["http://localhost:5173/"]
}

override_resource {
  target          = aws_lb_listener.backend
  override_during = plan
  values = {
    arn = "arn:aws:elasticloadbalancing:us-east-1:000000000000:listener/app/offline-test/mock/listener"
  }
}

override_resource {
  target          = aws_apigatewayv2_vpc_link.backend
  override_during = plan
  values = {
    id = "offline-test-link"
  }
}

override_resource {
  target          = aws_lb_target_group.backend
  override_during = plan
  values = {
    arn = "arn:aws:elasticloadbalancing:us-east-1:000000000000:targetgroup/offline-test/mock"
  }
}

run "private_gateway_contract" {
  command = plan

  assert {
    condition     = aws_lb.backend.internal && aws_lb_target_group.backend.target_type == "ip"
    error_message = "ECS ingress must use an internal ALB with IP targets."
  }
  assert {
    condition     = alltrue([for subnet in aws_subnet.backend : !subnet.map_public_ip_on_launch])
    error_message = "Backend subnets must not assign public IPs."
  }
  assert {
    condition     = aws_apigatewayv2_integration.ecs.integration_uri == aws_lb_listener.backend.arn && aws_apigatewayv2_integration.ecs.connection_id == aws_apigatewayv2_vpc_link.backend.id
    error_message = "The API must use this module's private ALB and VPC link."
  }
  assert {
    condition     = aws_lb_target_group.backend.health_check[0].path == "/health"
    error_message = "ALB health checks must use the public backend health endpoint."
  }
  assert {
    condition     = !aws_cognito_user_pool_client.browser.generate_secret && aws_cognito_user_pool_client.browser.enable_token_revocation && aws_cognito_user_pool.tracker.admin_create_user_config[0].allow_admin_create_user_only
    error_message = "The public client must have no secret, support revocation, and prevent public account creation."
  }
  assert {
    condition     = toset(aws_cognito_user_pool_client.browser.allowed_oauth_flows) == toset(["code"])
    error_message = "Browser OAuth must only allow authorization code flow."
  }
  assert {
    condition     = !contains(local.protected_routes, "POST /events/{event_id}/check-in") && contains(local.protected_routes, "POST /events/{event_id}/attendance")
    error_message = "Gateway routes must use the current officer attendance contract."
  }
  assert {
    condition     = !aws_ecs_service.backend.network_configuration[0].assign_public_ip && aws_ecs_task_definition.backend.network_mode == "awsvpc" && contains(aws_ecs_task_definition.backend.requires_compatibilities, "FARGATE")
    error_message = "The service must run private Fargate tasks with awsvpc networking."
  }
  assert {
    condition     = one(aws_ecs_service.backend.load_balancer).target_group_arn == aws_lb_target_group.backend.arn && one(aws_ecs_service.backend.load_balancer).container_port == var.backend_container_port && one(aws_ecs_service.backend.load_balancer).container_name == local.ecs_container_name
    error_message = "ECS must attach this ALB target group using the same backend container and port."
  }
  assert {
    condition     = aws_ecs_service.backend.deployment_circuit_breaker[0].enable && aws_ecs_service.backend.deployment_circuit_breaker[0].rollback && aws_cloudwatch_log_group.ecs.retention_in_days == 14
    error_message = "The service must enable failed-deployment rollback and retain logs for 14 days."
  }
}

run "reject_public_http_callback" {
  command = plan
  variables {
    cognito_callback_urls = ["http://example.com/callback"]
  }
  expect_failures = [var.cognito_callback_urls]
}

run "reject_invalid_backend_port" {
  command = plan
  variables {
    backend_container_port = 0
  }
  expect_failures = [var.backend_container_port]
}

run "reject_unpinned_image" {
  command = plan
  variables {
    backend_image_tag = "latest"
  }
  expect_failures = [var.backend_image_tag]
}
