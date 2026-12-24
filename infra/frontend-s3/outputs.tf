output "frontend_bucket_names" {
  description = "Names of the frontend S3 buckets"

  value = {
    for app, bucket in aws_s3_bucket.frontend :
    app => bucket.bucket
  }
}

output "frontend_website_endpoints" {
  description = "S3 static website endpoints"

  value = {
    for app, website in aws_s3_bucket_website_configuration.frontend :
    app => website.website_endpoint
  }
}
