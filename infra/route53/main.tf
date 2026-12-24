resource "aws_route53_zone" "primary" {
  name = "mohanfurnitures.in"
}
<<<<<<< HEAD

data "aws_cloudfront_distribution" "storefront" {
  id = "E3FAC4VJ7U61F9"
}

resource "aws_route53_record" "apex_a" {
  zone_id = aws_route53_zone.primary.zone_id
  name    = "mohanfurnitures.in"
  type    = "A"

  alias {
    name                   = data.aws_cloudfront_distribution.storefront.domain_name
    zone_id                = data.aws_cloudfront_distribution.storefront.hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "apex_aaaa" {
  zone_id = aws_route53_zone.primary.zone_id
  name    = "mohanfurnitures.in"
  type    = "AAAA"

  alias {
    name                   = data.aws_cloudfront_distribution.storefront.domain_name
    zone_id                = data.aws_cloudfront_distribution.storefront.hosted_zone_id
    evaluate_target_health = false
  }
}
=======
>>>>>>> origin/main
