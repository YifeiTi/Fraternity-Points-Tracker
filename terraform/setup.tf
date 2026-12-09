resource "aws_ecr_repository" "events_point_tracker" {
  name = "events_point_tracker"
}

output "ecr_repository" {
  description = "ECR Repo"
  value       = aws_ecr_repository.events_point_tracker.repository_url
}
