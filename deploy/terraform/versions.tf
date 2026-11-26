terraform {
  # >= 1.10 for S3-native state locking (use_lockfile), no DynamoDB table needed.
  required_version = ">= 1.10.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.60.0, < 7.0.0"
    }
  }

  # State lives in a private, versioned S3 bucket. Bucket/region are not hardcoded: supply them with
  # `terraform init -backend-config=backend.hcl` (see backend.hcl.example and README "Terraform state bucket (once)").
  backend "s3" {}
}

provider "aws" {
  # Credentials come from your AWS CLI profile / SSO session / environment, never from this repo.
  profile = var.aws_profile
  region  = var.region

  default_tags {
    tags = {
      Project   = "channelops"
      ManagedBy = "terraform"
    }
  }
}
