locals {
  apps = toset(["storefront", "admin"])
}

resource "aws_s3_bucket" "frontend" {
  for_each = local.apps
  bucket   = "${var.project_prefix}-${each.key}-${var.bucket_suffix}"

  tags = {
    Project   = "MohanFurnitures"
    Component = "frontend-${each.key}"
    ManagedBy = "Terraform"
  }
}

resource "aws_s3_bucket_ownership_controls" "frontend" {
  for_each = aws_s3_bucket.frontend
  bucket   = each.value.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_public_access_block" "frontend" {
  for_each = aws_s3_bucket.frontend
  bucket   = each.value.id

  block_public_acls       = true
  ignore_public_acls      = true
  block_public_policy     = !var.allow_public_website_read
  restrict_public_buckets = !var.allow_public_website_read
}

resource "aws_s3_bucket_website_configuration" "frontend" {
  for_each = aws_s3_bucket.frontend
  bucket   = each.value.id

  index_document {
    suffix = "index.html"
  }

  error_document {
    key = "index.html"
  }
}

locals {
  cloudfront_distribution_arns = {
    storefront = aws_cloudfront_distribution.storefront.arn
    admin      = aws_cloudfront_distribution.admin.arn
  }
}

data "aws_iam_policy_document" "oac_read" {
  for_each = aws_s3_bucket.frontend

  statement {
    sid    = "AllowCloudFrontServicePrincipalReadOnly"
    effect = "Allow"

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    actions   = ["s3:GetObject"]
    resources = ["${each.value.arn}/*"]

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [local.cloudfront_distribution_arns[each.key]]
    }
  }
}

resource "aws_s3_bucket_policy" "frontend" {
  for_each = aws_s3_bucket.frontend

  bucket     = each.value.id
  policy     = data.aws_iam_policy_document.oac_read[each.key].json
  depends_on = [aws_s3_bucket_public_access_block.frontend]
}

