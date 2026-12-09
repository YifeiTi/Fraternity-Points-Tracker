data "aws_region" "current" {}

variable "cognito_domain_prefix" {
  type        = string
  description = "Unique Cognito hosted UI domain prefix in the selected region"
  validation {
    condition     = can(regex("^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$", var.cognito_domain_prefix))
    error_message = "Use 1-63 lowercase letters, digits, or internal hyphens."
  }
}

variable "cognito_callback_urls" {
  type        = list(string)
  description = "Exact frontend callback URLs; HTTPS except local development"
  validation {
    condition = length(var.cognito_callback_urls) > 0 && alltrue([
      for url in var.cognito_callback_urls :
      can(regex("^(https://[^/#]+|http://(localhost|127\\.0\\.0\\.1)(:[0-9]+)?)/[^#]*$", url))
    ])
    error_message = "Provide at least one HTTPS callback URL (or HTTP localhost/127.0.0.1 for development), without fragments."
  }
}

variable "cognito_logout_urls" {
  type        = list(string)
  description = "Exact frontend URLs permitted after sign-out"
  validation {
    condition = length(var.cognito_logout_urls) > 0 && alltrue([
      for url in var.cognito_logout_urls :
      can(regex("^(https://[^/#]+|http://(localhost|127\\.0\\.0\\.1)(:[0-9]+)?)/[^#]*$", url))
    ])
    error_message = "Provide at least one HTTPS logout URL (or HTTP loopback for development), without fragments."
  }
}

resource "aws_cognito_user_pool" "tracker" {
  name                     = "fraternity-points-tracker"
  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]
  mfa_configuration        = "OPTIONAL"
  username_configuration {
    case_sensitive = false
  }

  account_recovery_setting {
    recovery_mechanism {
      name     = "verified_email"
      priority = 1
    }
  }

  password_policy {
    minimum_length                   = 12
    require_lowercase                = true
    require_numbers                  = true
    require_symbols                  = true
    require_uppercase                = true
    temporary_password_validity_days = 7
  }

  admin_create_user_config {
    allow_admin_create_user_only = true
  }

  software_token_mfa_configuration {
    enabled = true
  }
}

resource "aws_cognito_user_pool_client" "browser" {
  name                                 = "fraternity-points-tracker-browser"
  user_pool_id                         = aws_cognito_user_pool.tracker.id
  generate_secret                      = false
  prevent_user_existence_errors        = "ENABLED"
  enable_token_revocation              = true
  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_flows                  = ["code"]
  allowed_oauth_scopes                 = ["openid", "email"]
  supported_identity_providers         = ["COGNITO"]
  callback_urls                        = var.cognito_callback_urls
  logout_urls                          = var.cognito_logout_urls
  read_attributes                      = ["email", "email_verified", "sub"]
  write_attributes                     = ["email"]
  explicit_auth_flows                  = ["ALLOW_USER_SRP_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"]
  access_token_validity                = 60
  id_token_validity                    = 60
  refresh_token_validity               = 7
  token_validity_units {
    access_token  = "minutes"
    id_token      = "minutes"
    refresh_token = "days"
  }
}

# Classic hosted UI is supported by the repository's pinned AWS v5 provider.
# Browser integration must use code + S256 PKCE and validate OAuth state.
resource "aws_cognito_user_pool_domain" "browser" {
  domain       = var.cognito_domain_prefix
  user_pool_id = aws_cognito_user_pool.tracker.id
}

resource "aws_cognito_user_group" "member" {
  name         = "Member"
  user_pool_id = aws_cognito_user_pool.tracker.id
}

resource "aws_cognito_user_group" "officer" {
  name         = "Officer"
  user_pool_id = aws_cognito_user_pool.tracker.id
}

output "cognito_user_pool_id" {
  value = aws_cognito_user_pool.tracker.id
}

output "cognito_app_client_id" {
  value = aws_cognito_user_pool_client.browser.id
}

output "cognito_issuer" {
  value = "https://cognito-idp.${data.aws_region.current.name}.amazonaws.com/${aws_cognito_user_pool.tracker.id}"
}

output "cognito_hosted_ui_url" {
  value = "https://${aws_cognito_user_pool_domain.browser.domain}.auth.${data.aws_region.current.name}.amazoncognito.com"
}

output "members_table_name" {
  value = aws_dynamodb_table.members.name
}

locals {
  member_lookup_iam_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["dynamodb:GetItem"]
      Resource = aws_dynamodb_table.members.arn
    }]
  })
}

output "member_lookup_iam_policy" {
  description = "Authentication policy attached to the ECS task role; no write permission is needed"
  value       = local.member_lookup_iam_policy
}
