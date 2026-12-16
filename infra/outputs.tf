output "api_url" {
  description = "Base URL of the HTTP API. Put this in frontend/.env.local as VITE_API_URL."
  value       = aws_apigatewayv2_stage.default.invoke_url
}

output "bucket_name" {
  description = "S3 bucket holding wine images."
  value       = aws_s3_bucket.images.bucket
}

output "table_name" {
  description = "DynamoDB table holding wine metadata."
  value       = aws_dynamodb_table.wines.name
}

output "lambda_name" {
  description = "Lambda function serving the API."
  value       = aws_lambda_function.api.function_name
}

output "log_group" {
  description = "CloudWatch log group for the Lambda."
  value       = aws_cloudwatch_log_group.api.name
}
