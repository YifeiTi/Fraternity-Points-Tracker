resource "aws_ecr_repository" "events_point_tracker" {
  name         = "events_point_tracker"
  force_delete = true
}

output "ecr_repository" {
  description = "ECR Repo"
  value       = aws_ecr_repository.events_point_tracker.repository_url
}

output "frontend_bucket_name" {
  description = "s3 bucket"
  value       = aws_s3_bucket.frontend.id
}

output "cloudfront_domain_name" {
  description = "Cloudfront's public URL"
  value       = "https://${aws_cloudfront_distribution.frontend_distribution.domain_name}"
}

output "cloudfront_id" {
  description = "Cloudfront Distribution's Id"
  value       = aws_cloudfront_distribution.frontend_distribution.id
}

output "event_updates_topic_arn" {
  value = aws_sns_topic.event_updates.arn
}

output "waitlist_promotions_topic_arn" {
  value = aws_sns_topic.promotion_notification.arn
}
