# Use the key ARN (not the alias) for S3_KMS_KEY_ID: the bucket policy compares key ARNs.
output "kms_key_arn" {
  value = aws_kms_key.main.arn
}

output "documents_bucket_id" {
  value = aws_s3_bucket.documents.id
}

output "documents_bucket_arn" {
  value = aws_s3_bucket.documents.arn
}
