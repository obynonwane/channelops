terraform {
  # >= 1.10 for S3-native state locking (use_lockfile), no DynamoDB table needed.
  required_version = ">= 1.10.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.60.0, < 7.0.0"
    }
  }

  # Own state, apart from the server stack in ../terraform. Bucket and region are not hardcoded: supply them with
  # `terraform init -backend-config=backend.hcl` (see backend.hcl.example).
  backend "s3" {}
}

provider "aws" {
  # Credentials come from your AWS CLI profile / SSO session / environment, never from this repo.
  profile = var.aws_profile == "" ? null : var.aws_profile
  region  = var.region

  default_tags {
    tags = {
      Project   = "channelops"
      ManagedBy = "terraform"
      Stack     = "ses"
    }
  }
}
