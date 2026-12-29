output "events_topic_arn" {
  description = "Bounces and complaints. Goes in main.yml as ses_events_topic_arn."
  value       = aws_sns_topic.events.arn
}

output "inbound_topic_arn" {
  description = "Received mail. Subscribe it to the api (deploy/ses/README.md, section 7)."
  value       = aws_sns_topic.inbound.arn
}

output "ses_sns_topic_arns" {
  description = "Goes in main.yml as ses_sns_topic_arns: every topic the webhook accepts."
  value       = "${aws_sns_topic.events.arn},${aws_sns_topic.inbound.arn}"
}

output "inbound_bucket" {
  description = "Goes in main.yml as ses_inbound_bucket."
  value       = aws_s3_bucket.inbound.id
}
