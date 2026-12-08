resource "aws_dynamodb_table" "members"{
    name = "${var.project}-members"
}