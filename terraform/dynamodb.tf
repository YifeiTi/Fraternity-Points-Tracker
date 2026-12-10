resource "aws_dynamodb_table" "members" {
  name         = "${var.project}-members"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "member_id"

  attribute {
    name = "member_id"
    type = "S"
  }
}

resource "aws_dynamodb_table" "events" {
  name         = "${var.project}-events"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "event_id"

  #streaming allows me to create events without waiting for SNS to send a publish
  #basially just logs every change made to the table for 24 hours. the NEW_IMAGE just means that every entry includes the item entirely
  stream_enabled   = true
  stream_view_type = "NEW_IMAGE"

  attribute {
    name = "event_id"
    type = "S"
  }
}

resource "aws_dynamodb_table" "registration" {
  name         = "${var.project}-registrations"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "event_id"
  range_key    = "member_id"

  attribute {
    name = "event_id"
    type = "S"
  }

  attribute {
    name = "member_id"
    type = "S"
  }

  attribute {
    name = "waitlisted_at"
    type = "S"
  }

  global_secondary_index {
    name            = "waitlist-index"
    hash_key        = "event_id"
    range_key       = "waitlisted_at"
    projection_type = "ALL"
  }
}

resource "aws_dynamodb_table" "attendance" {
  name         = "${var.project}-attendance"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "event_id"
  range_key    = "member_id"

  attribute {
    name = "event_id"
    type = "S"
  }

  attribute {
    name = "member_id"
    type = "S"
  }

  attribute {
    name = "recorded_at"
    type = "S"
  }

  global_secondary_index {
    name            = "member-first"
    hash_key        = "member_id"
    range_key       = "recorded_at"
    projection_type = "ALL"
  }
}

