variable "aws_region" {
  description = "AWS region to deploy into."
  type        = string
  default     = "us-east-1"
}

variable "aws_profile" {
  description = "Named AWS CLI profile to use. Leave null to use the default credential chain (AWS_PROFILE, env vars, or [default])."
  type        = string
  default     = null
}

variable "project_name" {
  description = "Prefix for resource names."
  type        = string
  default     = "wine-library"
}

variable "frontend_origin" {
  description = "Origin allowed by CORS (the local Vite dev server)."
  type        = string
  default     = "http://localhost:5173"
}
