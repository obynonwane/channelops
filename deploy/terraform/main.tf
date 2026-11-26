data "aws_availability_zones" "available" {
  state = "available"
}

# Latest Canonical Ubuntu LTS image for arm64, from Canonical's public SSM parameter.
data "aws_ssm_parameter" "ubuntu_arm" {
  name = "/aws/service/canonical/ubuntu/server/${var.ubuntu_version}/stable/current/arm64/hvm/ebs-gp3/ami-id"
}

locals {
  az = data.aws_availability_zones.available.names[var.availability_zone_index]
}

# --- Network ---------------------------------------------------------------------------------------------
resource "aws_vpc" "main" {
  cidr_block           = "10.20.0.0/16"
  enable_dns_support   = true
  enable_dns_hostnames = true
  tags                 = { Name = "${var.name_prefix}-vpc" }
}

resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id
  tags   = { Name = "${var.name_prefix}-igw" }
}

resource "aws_subnet" "public" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "10.20.1.0/24"
  availability_zone       = local.az
  map_public_ip_on_launch = !var.use_elastic_ip
  tags                    = { Name = "${var.name_prefix}-public" }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id
  tags   = { Name = "${var.name_prefix}-public-rt" }

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }
}

resource "aws_route_table_association" "public" {
  subnet_id      = aws_subnet.public.id
  route_table_id = aws_route_table.public.id
}

# --- Restricted access -----------------------------------------------------------------------------------
# Inbound: SSH only from admin_cidr_blocks; HTTP/HTTPS from anywhere (nginx). App ports (3000-3002, 5540) are
# never opened: the containers listen on 127.0.0.1 only. Outbound: everything (Supabase, GHCR, APIs).
resource "aws_security_group" "web" {
  name        = "${var.name_prefix}-web"
  description = "ChannelOps: SSH from admin, HTTP/HTTPS from anywhere"
  vpc_id      = aws_vpc.main.id
  tags        = { Name = "${var.name_prefix}-web-sg" }
}

resource "aws_vpc_security_group_ingress_rule" "ssh" {
  for_each          = toset(var.admin_cidr_blocks)
  security_group_id = aws_security_group.web.id
  cidr_ipv4         = each.value
  ip_protocol       = "tcp"
  from_port         = 22
  to_port           = 22
  description       = "SSH from admin"
}

resource "aws_vpc_security_group_ingress_rule" "http" {
  security_group_id = aws_security_group.web.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = 80
  to_port           = 80
  description       = "HTTP (redirects to HTTPS, ACME challenges)"
}

resource "aws_vpc_security_group_ingress_rule" "https" {
  security_group_id = aws_security_group.web.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
  description       = "HTTPS"
}

resource "aws_vpc_security_group_egress_rule" "all" {
  security_group_id = aws_security_group.web.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
  description       = "All outbound"
}

# --- Compute ---------------------------------------------------------------------------------------------
resource "aws_key_pair" "admin" {
  key_name   = "${var.name_prefix}-admin"
  public_key = var.ssh_public_key
}

resource "aws_instance" "app" {
  ami                    = nonsensitive(data.aws_ssm_parameter.ubuntu_arm.value)
  instance_type          = var.instance_type
  subnet_id              = aws_subnet.public.id
  vpc_security_group_ids = [aws_security_group.web.id]
  key_name               = aws_key_pair.admin.key_name

  associate_public_ip_address = !var.use_elastic_ip
  disable_api_termination     = var.termination_protection

  # T4g instances default to "unlimited" credits, which bills extra when CPU stays high. "standard" throttles instead.
  credit_specification {
    cpu_credits = "standard"
  }

  # IMDSv2 only, and hop limit 1 so containers cannot reach the instance metadata service.
  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }

  root_block_device {
    volume_type           = "gp3"
    volume_size           = var.root_volume_size_gb
    encrypted             = true
    delete_on_termination = true
    tags                  = { Name = "${var.name_prefix}-root" }
  }

  tags = { Name = "${var.name_prefix}-app" }

  lifecycle {
    # ami: a newer Ubuntu image appearing must not trigger an instance replacement.
    # associate_public_ip_address: only meaningful at launch. Once the Elastic IP is attached AWS
    #   reports the instance as having a public address, which would otherwise show as drift and force a
    #   replacement (a new server and a new IP) on the next apply.
    ignore_changes = [ami, associate_public_ip_address]
  }
}

resource "aws_eip" "app" {
  count      = var.use_elastic_ip ? 1 : 0
  domain     = "vpc"
  instance   = aws_instance.app.id
  depends_on = [aws_internet_gateway.main]
  tags       = { Name = "${var.name_prefix}-eip" }
}

# --- Cost guard (optional) -------------------------------------------------------------------------------
resource "aws_budgets_budget" "monthly" {
  count        = var.budget_alert_email == "" ? 0 : 1
  name         = "${var.name_prefix}-monthly"
  budget_type  = "COST"
  limit_amount = tostring(var.monthly_budget_usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.budget_alert_email]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.budget_alert_email]
  }
}
