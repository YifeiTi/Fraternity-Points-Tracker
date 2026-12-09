# New project network. These CIDRs are configurable; confirm they do not overlap
# any networks that will be peered before deployment. One shared NAT gateway is
# sufficient for the course environment; it is not resilient to an AZ outage.
variable "backend_vpc_cidr" {
  type        = string
  default     = "10.42.0.0/16"
  description = "Project VPC CIDR; two private /24 subnets are derived from a /16"
  validation {
    condition     = can(cidrnetmask(var.backend_vpc_cidr)) && can(regex("/16$", var.backend_vpc_cidr))
    error_message = "Provide an IPv4 /16 network."
  }
}

data "aws_availability_zones" "backend" {
  state = "available"
}

resource "aws_vpc" "backend" {
  cidr_block           = var.backend_vpc_cidr
  enable_dns_support   = true
  enable_dns_hostnames = true
  tags                 = { Name = "${var.project}-vpc" }
}

resource "aws_internet_gateway" "backend" {
  vpc_id = aws_vpc.backend.id
}

resource "aws_subnet" "nat" {
  vpc_id            = aws_vpc.backend.id
  cidr_block        = cidrsubnet(var.backend_vpc_cidr, 8, 100)
  availability_zone = data.aws_availability_zones.backend.names[0]
  tags              = { Name = "${var.project}-nat-public" }
}

resource "aws_route_table" "nat" {
  vpc_id = aws_vpc.backend.id
}

resource "aws_route" "public_internet" {
  route_table_id         = aws_route_table.nat.id
  destination_cidr_block = "0.0.0.0/0"
  gateway_id             = aws_internet_gateway.backend.id
}

resource "aws_route_table_association" "nat" {
  subnet_id      = aws_subnet.nat.id
  route_table_id = aws_route_table.nat.id
}

resource "aws_eip" "nat" {
  domain = "vpc"
}

resource "aws_nat_gateway" "backend" {
  allocation_id = aws_eip.nat.id
  subnet_id     = aws_subnet.nat.id
  depends_on    = [aws_route.public_internet, aws_route_table_association.nat]
}

resource "aws_subnet" "backend" {
  count                   = 2
  vpc_id                  = aws_vpc.backend.id
  cidr_block              = cidrsubnet(var.backend_vpc_cidr, 8, count.index + 1)
  availability_zone       = data.aws_availability_zones.backend.names[count.index]
  map_public_ip_on_launch = false
  tags                    = { Name = "${var.project}-private-${count.index + 1}" }
}

resource "aws_route_table" "backend" {
  vpc_id = aws_vpc.backend.id
  tags   = { Name = "${var.project}-private" }
}

resource "aws_route" "private_outbound" {
  route_table_id         = aws_route_table.backend.id
  destination_cidr_block = "0.0.0.0/0"
  nat_gateway_id         = aws_nat_gateway.backend.id
}

resource "aws_route_table_association" "backend" {
  count          = 2
  subnet_id      = aws_subnet.backend[count.index].id
  route_table_id = aws_route_table.backend.id
}

resource "aws_security_group" "ecs_task" {
  name_prefix = "fpt-task-"
  description = "ECS backend tasks; ingress is managed in alb.tf"
  vpc_id      = aws_vpc.backend.id
}

# HTTPS egress is needed for ECR image pulls, CloudWatch logs, and Cognito JWKS.
# The ECS owner still supplies task/execution IAM roles and service definitions.
resource "aws_vpc_security_group_egress_rule" "tasks_https" {
  security_group_id = aws_security_group.ecs_task.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
}

# This gateway endpoint allows member lookups without internet access.
resource "aws_vpc_endpoint" "dynamodb" {
  vpc_id            = aws_vpc.backend.id
  service_name      = "com.amazonaws.${data.aws_region.current.name}.dynamodb"
  vpc_endpoint_type = "Gateway"
  route_table_ids   = [aws_route_table.backend.id]
}

output "backend_vpc_id" {
  value = aws_vpc.backend.id
}

output "backend_private_subnet_ids" {
  value = aws_subnet.backend[*].id
}

output "ecs_task_security_group_id" {
  value = aws_security_group.ecs_task.id
}
