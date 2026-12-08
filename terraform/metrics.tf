variable "ecs_cluster_name" {
  type        = string
  description = "ECS cluster name supplied by the ECS owner"
}

variable "ecs_service_name" {
  type        = string
  description = "ECS service name supplied by the ECS owner"
}

resource "aws_cloudwatch_log_group" "api_access" {
  name              = "/aws/apigateway/fraternity-points-tracker/access"
  retention_in_days = 14
}

resource "aws_cloudwatch_metric_alarm" "api_5xx" {
  alarm_name          = "fraternity-points-api-5xx"
  namespace           = "AWS/ApiGateway"
  metric_name         = "5xx"
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 2
  threshold           = 5
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  dimensions = {
    ApiId = aws_apigatewayv2_api.tracker.id
    Stage = aws_apigatewayv2_stage.default.name
  }
}

resource "aws_cloudwatch_dashboard" "tracker" {
  dashboard_name = "fraternity-points-tracker"
  dashboard_body = jsonencode({
    widgets = [
      {
        type = "metric", x = 0, y = 0, width = 12, height = 6
        properties = {
          title = "API requests and errors", view = "timeSeries", region = data.aws_region.current.name, stat = "Sum", period = 300
          metrics = [
            ["AWS/ApiGateway", "Count", "ApiId", aws_apigatewayv2_api.tracker.id, "Stage", aws_apigatewayv2_stage.default.name],
            [".", "4xx", ".", ".", ".", "."],
            [".", "5xx", ".", ".", ".", "."],
          ]
        }
      },
      {
        type = "metric", x = 12, y = 0, width = 12, height = 6
        properties = {
          title   = "API latency", view = "timeSeries", region = data.aws_region.current.name, stat = "p95", period = 300
          metrics = [["AWS/ApiGateway", "Latency", "ApiId", aws_apigatewayv2_api.tracker.id, "Stage", aws_apigatewayv2_stage.default.name]]
        }
      },
      {
        type = "metric", x = 0, y = 6, width = 24, height = 6
        properties = {
          title = "ECS service utilization", view = "timeSeries", region = data.aws_region.current.name, stat = "Average", period = 300
          metrics = [
            ["AWS/ECS", "CPUUtilization", "ClusterName", var.ecs_cluster_name, "ServiceName", var.ecs_service_name],
            [".", "MemoryUtilization", ".", ".", ".", "."],
          ]
        }
      },
    ]
  })
}
