data "aws_region" "current" {}

resource "aws_cognito_user_pool" "tracker" {
  name                     = "fraternity-points-tracker"
  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]
  mfa_configuration        = "OPTIONAL"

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
  name                          = "fraternity-points-tracker-browser"
  user_pool_id                  = aws_cognito_user_pool.tracker.id
  generate_secret               = false
  prevent_user_existence_errors = "ENABLED"
  explicit_auth_flows           = ["ALLOW_USER_SRP_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"]
  access_token_validity         = 60
  id_token_validity             = 60
  refresh_token_validity        = 7
  token_validity_units {
    access_token  = "minutes"
    id_token      = "minutes"
    refresh_token = "days"
  }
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
