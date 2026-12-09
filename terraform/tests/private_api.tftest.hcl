# Mocked plan only: no AWS account, remote state, or resource creation.
mock_provider "aws" {
  override_during = plan
  mock_data "aws_region" {
    defaults = { name = "us-east-1" }
  }
  mock_data "aws_availability_zones" {
    defaults = { names = ["us-east-1a", "us-east-1b"] }
  }
}

variables {
  ecs_cluster_name      = "test-cluster"
  ecs_service_name      = "test-service"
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
