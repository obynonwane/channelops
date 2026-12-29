variable "region" {
  description = "The SES region. Sending identities and the receipt rule live here, and the policy files in ../ses assume us-east-1."
  type        = string
  default     = "us-east-1"
}

variable "aws_profile" {
  description = "AWS CLI profile to use. Empty = the default credential chain."
  type        = string
  default     = ""
}

variable "rule_set_name" {
  description = "Name of the SES receipt rule set. An account has one active rule set per region; applying makes this one the active one."
  type        = string
  default     = "channelops"
}
