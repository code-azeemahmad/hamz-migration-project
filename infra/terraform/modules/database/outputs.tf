output "address" {
  value = aws_db_instance.main.address
}

output "identifier" {
  value = aws_db_instance.main.identifier
}

# Master credentials live in Secrets Manager (break-glass only; the app never uses them).
output "master_user_secret_arn" {
  value = aws_db_instance.main.master_user_secret[0].secret_arn
}
