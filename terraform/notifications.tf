
#apparently this map is supposed to map each cognito sub to the right email
variable "member_emails" {
  type    = map(string)
  default = {}
}

#The idea is that the announcements go through topics that then go through subscriptions which basically are just endpoints to peoples' emails.

resource "aws_sns_topic" "event_updates" {
  name = "brotherhood-tracker-event-updates"
}

resource "aws_sns_topic_subscription" "alerts_test_email" {
  topic_arn = aws_sns_topic.event_updates.arn
  protocol  = "email"
  endpoint  = "may112@pitt.edu"
}