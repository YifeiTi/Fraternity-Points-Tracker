# this is because Lambda runs code from a zip file
data "archive_file" "announce_event" {
  type        = "zip"
  source_file = "${path.module}/../lambda/announce_event.py"
  output_path = "${path.module}/build/announce_event.zip"
}

# The Lambda's own role becuse it's not part of ECS
resource "aws_iam_role" "announce_event" {
  name_prefix = "fpt-announce-"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRole"
      Principal = { Service = "lambda.amazonaws.com" } # only Lambda can use this role
    }]
  })
}

# What the Lambda is allowed to do.
resource "aws_iam_role_policy" "announce_event" {
  name = "read-event-stream-and-announce"
  role = aws_iam_role.announce_event.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["dynamodb:DescribeStream", "dynamodb:GetRecords", "dynamodb:GetShardIterator"]
        Resource = aws_dynamodb_table.events.stream_arn
      },
      {
        Effect   = "Allow"
        Action   = ["dynamodb:ListStreams"]
        Resource = "*"
      },
      {
        Effect   = "Allow"
        Action   = ["sns:Publish"]
        Resource = aws_sns_topic.event_updates.arn
      },
      {
        # write its logs
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.announce_event.arn}:*"
      },
    ]
  })
}

# Where the Lambda's logs go. Made here so old logs get deleted after 14 days.
# The name has to be /aws/lambda/"function_name".
resource "aws_cloudwatch_log_group" "announce_event" {
  name              = "/aws/lambda/${var.project}-announce-event"
  retention_in_days = 14
}

#actual lambda function
resource "aws_lambda_function" "announce_event" {
  function_name    = "${var.project}-announce-event"
  role             = aws_iam_role.announce_event.arn
  runtime          = "python3.12"
  handler          = "announce_event.handler" # file name, then function name
  filename         = data.archive_file.announce_event.output_path
  source_code_hash = data.archive_file.announce_event.output_base64sha256 # update the Lambda when the code changes
  timeout          = 10                                                   # seconds

  environment {
    variables = {
      EVENT_UPDATES_TOPIC_ARN = aws_sns_topic.event_updates.arn
    }
  }

  depends_on = [
    aws_iam_role_policy.announce_event,
    aws_cloudwatch_log_group.announce_event,
  ]
}

#Aws will watch for changes in the events table and if there is stuff in the stream, it will call lambda
resource "aws_lambda_event_source_mapping" "events_stream" {
  event_source_arn       = aws_dynamodb_table.events.stream_arn
  function_name          = aws_lambda_function.announce_event.arn
  starting_position      = "LATEST" # ignore anything that happened before this was set up
  batch_size             = 1        # one change per run
  maximum_retry_attempts = 3        # if it fails, try 3 more times, then move on

  # Only run for new events, not for seat count updates.
  filter_criteria {
    filter {
      pattern = jsonencode({ eventName = ["INSERT"] })
    }
  }
}
