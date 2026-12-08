terraform {
	required_version = ">= 1.15"

	required_providers {
		aws = {
			source = "hashicorp/aws"
			version = "~> 5.0"
		}
	}

	backend "s3" {
		bucket = "itcc-tfstate-may112"
		key = "final/terraform.tfstate"
		region = "us-east-1"
	}
}

provider "aws" {
	region = "us-east-1"

	default_tags = {
		tags = {
			course = "itcc"
			assignment = "final"
		}
	}
}

