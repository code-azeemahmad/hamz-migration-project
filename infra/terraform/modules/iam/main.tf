# Runtime identity of the EC2 application host (least privilege). Not the owner's
# federated FullAccess role: the host holds only what the four containers and the
# deploy script need. Images come from private GHCR, so there are no ECR permissions;
# the short-lived GHCR pull token is a SecureString under /hamz/prod/ghcr/ (written by the
# deploy job, deleted after it; never in Terraform state), read through AppParameters below.
data "aws_iam_policy_document" "ec2_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "app_host" {
  name               = "${var.name}-app-host"
  assume_role_policy = data.aws_iam_policy_document.ec2_trust.json
}

resource "aws_iam_role_policy_attachment" "app_host_ssm" {
  role       = aws_iam_role.app_host.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_role_policy_attachment" "app_host_cwagent" {
  role       = aws_iam_role.app_host.name
  policy_arn = "arn:aws:iam::aws:policy/CloudWatchAgentServerPolicy"
}

data "aws_iam_policy_document" "app_host" {
  statement {
    sid     = "DocumentObjects"
    actions = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:GetObjectTagging", "s3:PutObjectTagging"]
    resources = [
      "${var.documents_bucket_arn}/quarantine/*",
      "${var.documents_bucket_arn}/clean/*",
      "${var.documents_bucket_arn}/rejected/*",
    ]
  }
  statement {
    sid       = "DocumentBucketList"
    actions   = ["s3:ListBucket"]
    resources = [var.documents_bucket_arn]
  }
  statement {
    sid       = "DataKey"
    actions   = ["kms:Encrypt", "kms:Decrypt", "kms:GenerateDataKey", "kms:ReEncrypt*", "kms:DescribeKey"]
    resources = [var.kms_key_arn]
  }
  statement {
    sid       = "AppParameters"
    actions   = ["ssm:GetParametersByPath", "ssm:GetParameters", "ssm:GetParameter"]
    resources = ["arn:aws:ssm:${var.region}:${var.account_id}:parameter/hamz/prod/*"]
  }
  # SES authorises a send against the sender identity, the configuration set and, while the
  # account is in the SES sandbox, the verified recipient identity as well. Any identity in
  # this account is allowed, but only From an address on the sending domain.
  statement {
    sid     = "SendEmail"
    actions = ["ses:SendEmail"]
    resources = concat(
      var.ses_resource_arns,
      ["arn:aws:ses:${var.region}:${var.account_id}:identity/*"],
    )
    condition {
      test     = "StringLike"
      variable = "ses:FromAddress"
      values   = ["*@${var.ses_sender_domain}"]
    }
  }
  statement {
    sid       = "SesHealth"
    actions   = ["ses:GetAccount"]
    resources = ["*"]
  }
  statement {
    sid       = "AppLogs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents", "logs:DescribeLogStreams"]
    resources = ["${var.log_group_arn}:*"]
  }
  # Caddy obtains the origin certificate with ACME DNS-01 in this zone only.
  statement {
    sid       = "AcmeDns"
    actions   = ["route53:ChangeResourceRecordSets", "route53:ListResourceRecordSets"]
    resources = [var.route53_zone_arn]
  }
  statement {
    sid       = "AcmeDnsRead"
    actions   = ["route53:GetChange", "route53:ListHostedZonesByName", "route53:ListHostedZones"]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "app_host" {
  name   = "app"
  role   = aws_iam_role.app_host.id
  policy = data.aws_iam_policy_document.app_host.json
}

resource "aws_iam_instance_profile" "app_host" {
  name = "${var.name}-app-host"
  role = aws_iam_role.app_host.name
}
