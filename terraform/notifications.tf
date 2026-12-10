
#apparently this map is supposed to map each cognito sub to the right email
variable "member_emails" {
  type    = map(string)
  default = {}
}

#The idea is that the announcements go through topics that then go through subscriptions which basically are just endpoints to peoples' emails.

resource "aws_sns_topic" "event_updates" {
  name = "brotherhood-tracker-event-updates"
}

resource "aws_sns_topic" "promotion_notification" {
  name = "brotherhood-tracker-waitlist-promotions"
}

#for_each for a for loop through the emails and creates a subscription for every member
#each.key is one key from map aka the sub from cognito, and each.value is the map value from earlier, the emails
resource "aws_sns_topic_subscription" "event_updates" {
  for_each  = var.member_emails
  topic_arn = aws_sns_topic.event_updates.arn
  protocol  = "email"
  endpoint  = each.value
}

resource "aws_sns_topic_subscription" "promotion_notification" {
  for_each      = var.member_emails
  topic_arn     = aws_sns_topic.promotion_notification.arn
  protocol      = "email"
  endpoint      = each.value
  filter_policy = jsonencode({ member_id = [each.key] })
}