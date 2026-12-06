# GitHub Actions deploys with short-lived OIDC credentials (no stored AWS keys).
# Images are built and published to private GHCR by .github/workflows/release.yml with
# the workflow's GITHUB_TOKEN, so this role has NO registry permissions. It can only:
#   - send a Run Command to the single production host (deploy/deploy.sh), and
#   - read that command's result.
# Trust is limited to jobs of this repository bound to the protected GitHub
# environment 'production' (required reviewers).
#
# Image pulls: the deploy job hands the host its own short-lived GITHUB_TOKEN
# (packages: read, valid only while the job runs) through the SecureString
# /hamz/prod/ghcr/READ_TOKEN, encrypted with the application KMS key, and deletes it when
# the job ends. No long-lived personal access token exists (B8). This adds no reach: the role
# can already run commands on the host.
#
# Residual risk (documented in docs/11): AWS-RunShellScript runs as root on the host,
# so whoever can pass the 'production' environment gate can run any command there. The
# environment's required-reviewer rule is the control.

data "aws_caller_identity" "current" {}

resource "aws_iam_openid_connect_provider" "github" {
  count          = var.create_oidc_provider ? 1 : 0
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

data "aws_iam_openid_connect_provider" "github" {
  count = var.create_oidc_provider ? 0 : 1
  url   = "https://token.actions.githubusercontent.com"
}

locals {
  oidc_provider_arn = var.create_oidc_provider ? aws_iam_openid_connect_provider.github[0].arn : data.aws_iam_openid_connect_provider.github[0].arn
}

data "aws_iam_policy_document" "github_trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [local.oidc_provider_arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["${var.github_oidc_subject_prefix}:environment:production"]
    }
  }
}

resource "aws_iam_role" "github_deploy" {
  name                 = "${var.name}-github-deploy"
  assume_role_policy   = data.aws_iam_policy_document.github_trust.json
  max_session_duration = 3600
}

data "aws_iam_policy_document" "github_deploy" {
  statement {
    sid     = "RunDeployOnHost"
    actions = ["ssm:SendCommand"]
    resources = [
      var.instance_arn,
      "arn:aws:ssm:${var.region}::document/AWS-RunShellScript",
    ]
  }
  statement {
    sid       = "HandOverPullToken"
    actions   = ["ssm:PutParameter", "ssm:DeleteParameter"]
    resources = ["arn:aws:ssm:${var.region}:${data.aws_caller_identity.current.account_id}:parameter/hamz/prod/ghcr/*"]
  }
  statement {
    sid       = "EncryptPullToken"
    actions   = ["kms:Encrypt", "kms:GenerateDataKey"]
    resources = [var.kms_key_arn]
    condition {
      test     = "StringEquals"
      variable = "kms:ViaService"
      values   = ["ssm.${var.region}.amazonaws.com"]
    }
  }
  statement {
    # These actions do not support resource-level permissions.
    sid       = "ReadDeployResult"
    actions   = ["ssm:GetCommandInvocation", "ssm:ListCommandInvocations"]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "github_deploy" {
  name   = "deploy"
  role   = aws_iam_role.github_deploy.id
  policy = data.aws_iam_policy_document.github_deploy.json
}
