variable "region" {
  description = "The SES region. Sending identities and the receipt rule live here, and SES must offer receiving in it. The policy files in ../ses take it from this variable."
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

variable "manage_rule_set" {
  description = "Create the receipt rule set and rule and make it active. Set false when the account already has an active rule set: Terraform then creates only the topics and the bucket, and the rule is added to the existing set by hand (deploy/ses/README.md, section 5)."
  type        = bool
  default     = true
}
