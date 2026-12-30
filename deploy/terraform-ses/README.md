# SES stack: apply and destroy by hand

Creates the two SNS topics, the inbound mail bucket and the receipt rule. The scripts `apply.sh` and `destroy.sh` in this
folder do the same with checks and a confirmation. Background and next steps: [../ses/README.md](../ses/README.md).

All commands run from this folder, signed in to AWS (`aws sso login` or your profile).

## Apply

1. See whether a receipt rule set is already active:

   ```bash
   aws ses describe-active-receipt-rule-set --region us-east-1 --query Metadata.Name --output text
   ```

   `None` or `channelops`: go on. Another name: put `manage_rule_set = false` in `terraform.tfvars` (step 2).

2. Set up the two local files (both git-ignored):

   ```bash
   cp backend.hcl.example backend.hcl            # your state bucket; the key stays channelops/ses/terraform.tfstate
   cp terraform.tfvars.example terraform.tfvars  # optional: every value is a default
   ```

3. Plan, read it, apply:

   ```bash
   terraform init -backend-config=backend.hcl
   terraform plan      # expect 12 to add, 0 to change, 0 to destroy (9 with manage_rule_set = false)
   terraform apply
   ```

4. Read the values for `deploy/ansible/group_vars/all/main.yml`:

   ```bash
   terraform output
   ```

## Destroy

The topics, bucket and rule set have `prevent_destroy` in `main.tf`, so `terraform destroy` refuses until you remove it.

1. Empty the bucket (Terraform cannot delete one that holds mail; this deletes that mail):

   ```bash
   aws s3 rm "s3://$(terraform output -raw inbound_bucket)" --recursive --region us-east-1
   ```

2. Delete the four `prevent_destroy = true` lines in `main.tf`.
3. Plan and destroy:

   ```bash
   terraform plan -destroy    # read it: only deletes
   terraform destroy
   ```

4. Put the four lines back (`git checkout main.tf`).
5. Remove `ses_sns_topic_arns`, `ses_events_topic_arn` and `ses_inbound_bucket` from `group_vars/all/main.yml`, and redeploy. If SES was the
   active email provider, make Resend active again in the admin app first.
