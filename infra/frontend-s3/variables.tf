variable "aws_region" {
  type    = string
  default = "ap-south-1"
}

variable "project_prefix" {
  type    = string
  default = "mohan-furnitures"
}

variable "bucket_suffix" {
  type        = string
  description = "Unique suffix to avoid S3 name collisions"
  default     = "mf-prod-2026"
}

variable "allow_public_website_read" {
  type        = bool
  description = "Set true for direct S3 website testing; switch to false when moving behind CloudFront OAC"
  default     = true
}
