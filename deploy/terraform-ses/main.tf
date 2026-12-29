data "aws_caller_identity" "current" {}

locals {
  account_id  = data.aws_caller_identity.current.account_id
  bucket_name = "channelops-ses-inbound-${local.account_id}"

  # The policies are written once, in ../ses, and the placeholders in them are filled here.
  topic_policy_template  = file("${path.module}/../ses/topic-policy.json")
  bucket_policy_template = file("${path.module}/../ses/bucket-policy.json")
}

# --- Topics ----------------------------------------------------------------------------------------------
# One carries bounces and complaints, the other announces received mail. Both deliver to the api (subscribed by hand after
# the release, see deploy/ses/README.md).
resource "aws_sns_topic" "events" {
  name = "channelops-ses-events"

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_sns_topic" "inbound" {
  name = "channelops-ses-inbound"

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_sns_topic_policy" "events" {
  arn = aws_sns_topic.events.arn
  policy = replace(
    replace(
      replace(local.topic_policy_template, "THIS_TOPIC_ARN", aws_sns_topic.events.arn),
      "ACCOUNT_ID", local.account_id,
    ),
    "REGION", var.region,
  )
}

resource "aws_sns_topic_policy" "inbound" {
  arn = aws_sns_topic.inbound.arn
  policy = replace(
    replace(
      replace(local.topic_policy_template, "THIS_TOPIC_ARN", aws_sns_topic.inbound.arn),
      "ACCOUNT_ID", local.account_id,
    ),
    "REGION", var.region,
  )
}

# --- Bucket for received mail ----------------------------------------------------------------------------
# Private and encrypted. It is only a landing place: the api reads each message, keeps what it keeps, and the copy expires.
resource "aws_s3_bucket" "inbound" {
  bucket = local.bucket_name

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_s3_bucket_public_access_block" "inbound" {
  bucket                  = aws_s3_bucket.inbound.id
  block_public_acls       = true
  ignore_public_acls      = true
  block_public_policy     = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "inbound" {
  bucket = aws_s3_bucket.inbound.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "inbound" {
  bucket = aws_s3_bucket.inbound.id

  rule {
    id     = "expire-received-mail"
    status = "Enabled"

    filter {
      prefix = "inbound/"
    }

    expiration {
      days = 2
    }

    abort_incomplete_multipart_upload {
      days_after_initiation = 1
    }
  }
}

resource "aws_s3_bucket_policy" "inbound" {
  bucket = aws_s3_bucket.inbound.id
  policy = replace(
    replace(
      replace(local.bucket_policy_template, "BUCKET_NAME", aws_s3_bucket.inbound.id),
      "ACCOUNT_ID", local.account_id,
    ),
    "REGION", var.region,
  )

  # S3 rejects a policy change made while the public-access settings are still being applied.
  depends_on = [aws_s3_bucket_public_access_block.inbound]
}

# --- Receipt rule ----------------------------------------------------------------------------------------
# Tells SES what to do with mail for a reply domain: scan it, store it in the bucket under inbound/, and announce it on the
# inbound topic. The inbound/ prefix is fixed in the code. The rule has no recipient list, so it applies to any domain whose MX
# record points at SES in this account.
resource "aws_ses_receipt_rule_set" "main" {
  count         = var.manage_rule_set ? 1 : 0
  rule_set_name = var.rule_set_name

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_ses_receipt_rule" "replies" {
  count         = var.manage_rule_set ? 1 : 0
  name          = "channelops-replies"
  rule_set_name = aws_ses_receipt_rule_set.main[0].rule_set_name
  enabled       = true
  scan_enabled  = true
  tls_policy    = "Optional"

  s3_action {
    position          = 1
    bucket_name       = aws_s3_bucket.inbound.id
    object_key_prefix = "inbound/"
    topic_arn         = aws_sns_topic.inbound.arn
  }

  # SES checks that it may write to the bucket and publish to the topic when the rule is saved.
  depends_on = [
    aws_s3_bucket_policy.inbound,
    aws_sns_topic_policy.inbound,
  ]
}

# An account has one active rule set per region: this replaces any other that is active. Check with
# `aws ses describe-active-receipt-rule-set` before the first apply (deploy/ses/README.md).
resource "aws_ses_active_receipt_rule_set" "main" {
  count         = var.manage_rule_set ? 1 : 0
  rule_set_name = aws_ses_receipt_rule_set.main[0].rule_set_name

  depends_on = [aws_ses_receipt_rule.replies]
}
