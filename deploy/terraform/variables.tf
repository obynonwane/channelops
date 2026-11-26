variable "aws_profile" {
  description = "Profile name in ~/.aws/config (or credentials) used to authenticate. null = use the default credential chain (env vars, SSO...)."
  type        = string
  default     = null
}

variable "region" {
  description = "AWS region. ap-south-1 = Mumbai, the cheapest region for t4g (about 0.0112 USD/hour for t4g.small vs 0.0168 in us-east-1, AWS price list of 2026-11-23, confirm in the AWS calculator). Enabled by default on every account."
  type        = string
  default     = "ap-south-1"
}

variable "name_prefix" {
  description = "Prefix for resource names."
  type        = string
  default     = "channelops"
}

variable "ssh_public_key" {
  description = "SSH public key (the text of your .pub file) installed for the ubuntu user. Ansible connects with the matching private key."
  type        = string
}

variable "admin_cidr_blocks" {
  description = "CIDR blocks allowed to SSH to the VM, e.g. [\"203.0.113.7/32\"]. No default on purpose: SSH is never open to the world."
  type        = list(string)

  validation {
    condition     = length(var.admin_cidr_blocks) > 0 && !contains(var.admin_cidr_blocks, "0.0.0.0/0")
    error_message = "Provide at least one admin CIDR and do not use 0.0.0.0/0."
  }
}

variable "availability_zone_index" {
  description = "Which availability zone (0-based) of the region to use. If the instance type is unavailable there, try another index."
  type        = number
  default     = 0
}

# --- Size and cost (NOT free: this is an ordinary paid EC2 instance) --------------------------------------
variable "instance_type" {
  description = <<-EOT
    Arm (Graviton) instance type. Measured memory of the running stack is about 0.6 GB for api+worker+web+admin (plus Redis, nginx and
    the OS, roughly 1.2 GB), so t4g.small (2 GB) is the cheapest comfortable choice; the Ansible common role also adds swap.
    Step up to t4g.medium (4 GB) if `docker stats` shows memory pressure or the kernel OOM-kills a container. t4g.micro (1 GB) is too tight.
    Check current prices for your region in the AWS pricing calculator.
  EOT
  type        = string
  default     = "t4g.small"

  validation {
    condition     = can(regex("^(t4g|m6g|m7g|c6g|c7g|r6g|r7g)\\.", var.instance_type))
    error_message = "Use an arm64 (Graviton) instance type: the images are multi-arch but this config looks up the arm64 Ubuntu AMI."
  }
}

variable "root_volume_size_gb" {
  description = "Root EBS volume (gp3, encrypted). Holds Docker images, logs, and the Redis volume. No database runs here."
  type        = number
  default     = 40

  validation {
    condition     = var.root_volume_size_gb >= 30 && var.root_volume_size_gb <= 500
    error_message = "root_volume_size_gb must be between 30 and 500."
  }
}

variable "ubuntu_version" {
  description = "Ubuntu LTS version for the AMI lookup (arm64, from Canonical's public SSM parameter)."
  type        = string
  default     = "24.04"
}

variable "use_elastic_ip" {
  description = "Attach an Elastic IP so the address survives stop/start (DNS points at it). AWS charges for every public IPv4 address, attached or not (about 0.005 USD per hour at the time of writing)."
  type        = bool
  default     = true
}

variable "termination_protection" {
  description = "Block accidental termination (API and console). Set false, apply, then destroy when you really want to remove the VM."
  type        = bool
  default     = true
}

# --- Budget alert (optional but recommended) ---------------------------------------------------------------
variable "budget_alert_email" {
  description = "Email for a monthly cost budget alert (80% actual, 100% forecast). Empty = no budget created."
  type        = string
  default     = ""
}

variable "monthly_budget_usd" {
  description = "Monthly budget in USD for the alert. Set it a little above the expected bill."
  type        = number
  default     = 50
}

variable "dns_domain" {
  description = "Domain the apps are served under. Used only to print the DNS records to create (Terraform does not manage DNS)."
  type        = string
  default     = "channelops.gatrevo.com"
}

variable "dns_zone" {
  description = "The registered domain at your DNS provider (Namecheap lists Host values relative to it). Used only for the printed table."
  type        = string
  default     = "gatrevo.com"
}
