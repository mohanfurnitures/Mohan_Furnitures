provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"
}

locals {
  acm_cert_arn = "arn:aws:acm:us-east-1:292151339539:certificate/03f30c17-559a-4d64-8b7d-6b5ef3f296db"
}

resource "aws_cloudfront_origin_access_control" "mf_oac" {
  name                              = "mohan-furnitures-s3-oac"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_distribution" "storefront" {
  provider            = aws.us_east_1
  enabled             = true
  default_root_object = "index.html"
  aliases             = ["mohanfurnitures.in", "www.mohanfurnitures.in"]

  origin {
    domain_name              = aws_s3_bucket.frontend["storefront"].bucket_regional_domain_name
    origin_id                = "storefront-s3"
    origin_access_control_id = aws_cloudfront_origin_access_control.mf_oac.id
  }

  default_cache_behavior {
    target_origin_id       = "storefront-s3"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true

    forwarded_values {
      query_string = false
      cookies { forward = "none" }
    }
  }

  custom_error_response {
    error_code            = 403
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 0
  }

  custom_error_response {
    error_code            = 404
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 0
  }

  restrictions {
    geo_restriction { restriction_type = "none" }
  }

  viewer_certificate {
    acm_certificate_arn      = local.acm_cert_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }
}

resource "aws_cloudfront_distribution" "admin" {
  provider            = aws.us_east_1
  enabled             = true
  default_root_object = "index.html"
  aliases             = ["admin.mohanfurnitures.in"]

  origin {
    domain_name              = aws_s3_bucket.frontend["admin"].bucket_regional_domain_name
    origin_id                = "admin-s3"
    origin_access_control_id = aws_cloudfront_origin_access_control.mf_oac.id
  }

  default_cache_behavior {
    target_origin_id       = "admin-s3"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true

    forwarded_values {
      query_string = false
      cookies { forward = "none" }
    }
  }

  custom_error_response {
    error_code            = 403
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 0
  }

  custom_error_response {
    error_code            = 404
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 0
  }

  restrictions {
    geo_restriction { restriction_type = "none" }
  }

  viewer_certificate {
    acm_certificate_arn      = local.acm_cert_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }
}

output "storefront_distribution_id" {
  value = aws_cloudfront_distribution.storefront.id
}

output "storefront_domain_name" {
  value = aws_cloudfront_distribution.storefront.domain_name
}

output "admin_distribution_id" {
  value = aws_cloudfront_distribution.admin.id
}

output "admin_domain_name" {
  value = aws_cloudfront_distribution.admin.domain_name
}
