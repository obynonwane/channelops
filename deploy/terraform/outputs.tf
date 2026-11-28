locals {
  public_ip = var.use_elastic_ip ? aws_eip.app[0].public_ip : aws_instance.app.public_ip
}

output "public_ip" {
  description = "Public IP of the VM. Point the DNS A records (web, admin, api, and redis if enabled) at this address."
  value       = local.public_ip
}

output "ssh_user" {
  value = "ubuntu"
}

output "ami_used" {
  description = "Ubuntu AMI the VM was created from."
  value       = aws_instance.app.ami
}

output "ansible_inventory_line" {
  description = "Paste into ansible/inventory/hosts.ini."
  value       = "channelops-app ansible_host=${local.public_ip} ansible_user=ubuntu"
}

output "dns_records" {
  description = "A records to create at your DNS provider (Namecheap: Advanced DNS). Terraform does not create these."
  value = join("\n", concat(
    ["", "Type  Host (Namecheap)                 Full name                          Value"],
    [for h in ["app", "admin", "api"] : format("A     %-30s     %-33s  %s",
    trimsuffix("${h}.${var.dns_domain}", ".${var.dns_zone}"), "${h}.${var.dns_domain}", local.public_ip)],
    ["(redis.${var.dns_domain} only if you enable the Redis UI; grafana.${var.dns_domain} only if you enable monitoring)", ""]
  ))
}
