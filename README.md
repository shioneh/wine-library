# 🍷 Wine Library

A small personal wine catalog, built as a hands-on way to learn serverless AWS with Terraform.

- **Frontend:** React + TypeScript + Vite, run locally on your machine.
- **Backend:** one AWS Lambda function behind an API Gateway HTTP API.
- **Storage:** DynamoDB for wine details, S3 for photos.
- **Infrastructure:** all of it is created and destroyed by Terraform. You don't create anything by hand in the AWS Console.

```
Browser (http://localhost:5173, Vite dev server)
   │  GET /wines, POST /wines, POST /uploads
   ▼
API Gateway (HTTP API) ──► Lambda (Node.js 22) ──► DynamoDB table  (wine details)
                                     │
                                     └── signs short-lived S3 URLs
   │
   └── PUT photo directly ──────────────────────► S3 bucket       (wine photos)
```

## Contents

1. [Repository layout](#1-repository-layout)
2. [Costs and the Free Tier](#2-costs-and-the-free-tier)
3. [Install the prerequisites](#3-install-the-prerequisites)
4. [Configure AWS credentials and a region](#4-configure-aws-credentials-and-a-region)
5. [Deploy the backend with Terraform](#5-deploy-the-backend-with-terraform)
6. [What Terraform creates](#6-what-terraform-creates)
7. [Run the frontend](#7-run-the-frontend)
8. [How the frontend talks to AWS](#8-how-the-frontend-talks-to-aws)
9. [Add a wine and check where it's stored](#9-add-a-wine-and-check-where-its-stored)
10. [Run the backend tests](#10-run-the-backend-tests)
11. [Troubleshooting](#11-troubleshooting)
12. [Tear everything down](#12-tear-everything-down)
13. [What has been tested](#13-what-has-been-tested)

---

## 1. Repository layout

```
wine-library/
├── backend/                  Lambda code (plain JavaScript, no build step)
│   ├── src/index.mjs         The whole API: routing, validation, DynamoDB and S3 calls
│   ├── test/handler.test.mjs Unit tests (AWS calls are mocked)
│   └── package.json
├── frontend/                 React app
│   ├── src/App.tsx           The Catalog and Add Wine views
│   ├── src/api.ts            Calls to the backend API and the S3 upload
│   ├── src/styles.css
│   ├── .env.example          Template for frontend/.env.local
│   ├── vite.config.ts        Pins the dev server to port 5173
│   └── package.json
├── infra/                    Terraform
│   ├── main.tf               Every AWS resource
│   ├── variables.tf          Settings you can change (region, profile, CORS origin)
│   ├── outputs.tf            Values printed after deploy (API URL, bucket, table…)
│   └── terraform.tfvars.example
└── README.md
```

## 2. Costs and the Free Tier

This project creates only pay-per-use resources. Nothing costs money just for existing, except for a few cents of storage. For a single person using it occasionally, the expected cost is **$0 or close to it**. **That isn't guaranteed**, so read the following:

| Service | How it's billed | Typical Free Tier* |
|---|---|---|
| Lambda | Per request and per GB-second of compute | 1M requests and 400,000 GB-s per month (always free) |
| API Gateway HTTP API | Per request | 1M requests per month for the first 12 months only |
| DynamoDB (on-demand) | Per read/write request plus storage | 25 GB of storage. On-demand requests are billed at very low per-million rates |
| S3 | Storage, requests and data transfer out | 5 GB and 20k GET / 2k PUT per month for the first 12 months only |
| CloudWatch Logs | Log data ingested and stored | 5 GB per month. Logs are kept for 7 days |

\*AWS changes its Free Tier from time to time. Accounts created after mid-2025 get a credit-based Free Tier instead of the classic 12-month offers. Older accounts may have used up their 12 months. Check the [AWS Free Tier page](https://aws.amazon.com/free/) and your account's **Billing → Free Tier** page.

What this project does to keep costs down:

- No NAT gateways, load balancers, databases that run all the time, or VPCs.
- DynamoDB uses on-demand (`PAY_PER_REQUEST`) capacity, so there's no hourly charge.
- API Gateway is throttled to 10 requests/second (burst 20), which limits how much a leaked URL could cost.
- Photos are limited to 5 MB each (checked in the browser), and the S3 lifecycle rule cleans up failed uploads.
- `terraform destroy` removes everything, including the bucket and its photos.

**Recommended:** set up a budget alert in **Billing → Budgets**, for example $1/month with an email alert.

> ⚠️ **The API has no authentication.** This prototype deliberately leaves out login. Anyone who has the API URL can read and add wines. Don't share the URL, and destroy the stack when you're done.

## 3. Install the prerequisites

| Tool | Version | Check with |
|---|---|---|
| Node.js (includes npm) | 20 or newer (22 LTS recommended) | `node -v && npm -v` |
| AWS CLI | v2 | `aws --version` |
| Terraform | 1.5 or newer | `terraform -version` |

**Node.js:** install it from <https://nodejs.org/> (LTS), or through [nvm](https://github.com/nvm-sh/nvm):

```bash
nvm install 22 && nvm use 22
```

**AWS CLI v2:** see <https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html>. On Linux x86_64:

```bash
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o awscliv2.zip
unzip awscliv2.zip && sudo ./aws/install
```

On macOS, run `brew install awscli`.

**Terraform:** see <https://developer.hashicorp.com/terraform/install>. On macOS:

```bash
brew tap hashicorp/tap && brew install hashicorp/tap/terraform
```

On Linux, download the zip from that page and move the `terraform` binary into a folder on your `PATH`, such as `/usr/local/bin`.

## 4. Configure AWS credentials and a region

You need an AWS account and credentials for an IAM user or SSO role that can create IAM, Lambda, API Gateway, DynamoDB, S3 and CloudWatch Logs resources. For a personal learning account, a user with `AdministratorAccess` is the simplest option. Don't use the root user's keys.

**Option A: access keys** (IAM user → Security credentials → Create access key):

```bash
aws configure
# AWS Access Key ID:     <your key id>
# AWS Secret Access Key: <your secret>
# Default region name:   us-east-1
# Default output format: json
```

**Option B: IAM Identity Center (SSO):**

```bash
aws configure sso          # follow the prompts and give the profile a name, e.g. "learning"
aws sso login --profile learning
```

**If you use a named profile**, export it so that the AWS CLI and Terraform both use it:

```bash
export AWS_PROFILE=learning
```

**Check that it works:**

```bash
aws sts get-caller-identity
```

You should see your account ID and ARN. If you see an error, fix it before you go on.

**Choosing a region:** any region with Lambda, API Gateway, DynamoDB and S3 works, which covers all the common ones. The default is `us-east-1`. Use the same region for Terraform (step 5) and for the CLI commands in step 9.

## 5. Deploy the backend with Terraform

From the repository root:

```bash
# 1. Install the Lambda's dependencies. Terraform zips backend/ including node_modules,
#    so this MUST be done before every apply.
cd backend
npm install
cd ..

# 2. (Optional) Customize settings.
cd infra
cp terraform.tfvars.example terraform.tfvars
#    Edit terraform.tfvars to change aws_region, aws_profile or frontend_origin.
#    Skip this step to use the defaults: us-east-1, your default credentials, http://localhost:5173

# 3. Download the Terraform providers (only needed once).
terraform init

# 4. Preview what will be created, then create it.
terraform plan
terraform apply          # type "yes" when prompted
```

`apply` takes about a minute. When it finishes, Terraform prints its **outputs**:

| Output | Meaning |
|---|---|
| `api_url` | Base URL of your API, e.g. `https://abc123.execute-api.us-east-1.amazonaws.com`. The frontend needs this |
| `bucket_name` | S3 bucket for photos, e.g. `wine-library-images-1a2b3c4d` |
| `table_name` | DynamoDB table, `wine-library-wines` |
| `lambda_name` | Lambda function, `wine-library-api` |
| `log_group` | CloudWatch log group for the Lambda |

You can show them again at any time from `infra/` with `terraform output`. Use `terraform output -raw api_url` to get a single value.

**Quick smoke test** (still in `infra/`). It should print `[]` for an empty catalog:

```bash
curl "$(terraform output -raw api_url)/wines"
```

**Terraform variables** (in `infra/variables.tf`, set in `terraform.tfvars`):

| Variable | Default | Purpose |
|---|---|---|
| `aws_region` | `us-east-1` | Region to deploy into |
| `aws_profile` | `null` | AWS CLI profile. `null` means the standard chain is used (`AWS_PROFILE`, env vars, `[default]`) |
| `project_name` | `wine-library` | Prefix for every resource name |
| `frontend_origin` | `http://localhost:5173` | The only browser origin allowed by CORS on the API and the bucket |

**Changed the backend code?** Run `terraform apply` again from `infra/`. Terraform re-zips `backend/` and notices that the hash changed.

## 6. What Terraform creates

All of these are in `infra/main.tf`:

| Resource | Name | Role |
|---|---|---|
| `aws_s3_bucket` | `wine-library-images-<random>` | Stores photos under `images/<uuid>.<ext>`. The random suffix is there because bucket names are globally unique. `force_destroy = true` lets `terraform destroy` delete the bucket even when it isn't empty |
| `aws_s3_bucket_public_access_block` | — | Keeps the bucket fully private. Browsers only get to photos through short-lived signed URLs |
| `aws_s3_bucket_cors_configuration` | — | Allows browser `PUT` uploads, but only from `frontend_origin` |
| `aws_s3_bucket_lifecycle_configuration` | — | Cleans up multipart uploads that never finished, after 1 day |
| `aws_dynamodb_table` | `wine-library-wines` | One item per wine, with partition key `id`. On-demand billing |
| `aws_iam_role` + `aws_iam_role_policy` | `wine-library-api` | The Lambda's identity. Least privilege: it can write to its own log group, do `PutItem`/`Scan` on this one table, and `PutObject`/`GetObject` under `images/` in this one bucket. Nothing else |
| `aws_cloudwatch_log_group` | `/aws/lambda/wine-library-api` | The Lambda's logs, kept for 7 days |
| `aws_lambda_function` | `wine-library-api` | Runs `backend/src/index.mjs` on Node.js 22. Receives the table and bucket names as the environment variables `TABLE_NAME` and `BUCKET_NAME` |
| `aws_apigatewayv2_api` | `wine-library-api` | Public HTTPS endpoint, with CORS limited to `frontend_origin` |
| `aws_apigatewayv2_route` ×3 | `GET /wines`, `POST /wines`, `POST /uploads` | Each route forwards to the Lambda |
| `aws_apigatewayv2_integration` / `_stage` | `$default` | Connects the routes to the Lambda, auto-deploys and applies throttling |
| `aws_lambda_permission` | — | Allows API Gateway (and only this API) to invoke the Lambda |
| `random_id` | — | Generates the bucket name suffix |

`data.archive_file.backend` is not an AWS resource. It zips `backend/` (leaving out `test/`) into `infra/build/backend.zip` for upload.

**Terraform state:** Terraform records what it created in `infra/terraform.tfstate`, a local file that is git-ignored. **Don't delete it** while the resources exist, or Terraform loses track of them and you'll have to clean up by hand. Use remote state for anything real. Local state is fine for this prototype.

## 7. Run the frontend

The frontend reads the API URL from the environment variable **`VITE_API_URL`**. Vite loads it from `frontend/.env.local`, which is git-ignored.

```bash
# From infra/ (after terraform apply): write the API URL into the frontend's env file.
echo "VITE_API_URL=$(terraform output -raw api_url)" > ../frontend/.env.local

cd ../frontend
npm install
npm run dev
```

Open **<http://localhost:5173>**. Use `localhost`, not `127.0.0.1`: CORS only allows the exact origin `http://localhost:5173`.

Notes:

- The dev server always uses port 5173 (`strictPort` in `vite.config.ts`). If something else already uses that port, Vite exits with an error instead of quietly switching to another port that CORS would block.
- Vite reads `.env.local` **at startup**. If you change it, stop the dev server (Ctrl+C) and run `npm run dev` again.
- Want a different origin or port? Set `frontend_origin` in `terraform.tfvars`, run `terraform apply`, and change the port in `vite.config.ts` to match.
- `npm run build` type-checks and builds a static bundle into `frontend/dist/`. It isn't needed for local use.

## 8. How the frontend talks to AWS

| Endpoint | Request body | Response |
|---|---|---|
| `GET /wines` | — | `200` with an array of wines, newest first. Each wine with a photo includes an `imageUrl`: a signed S3 GET URL valid for 1 hour |
| `POST /wines` | `{ name, description?, winery?, region?, purchaseLocation?, purchaseUrl?, imageKey? }` | `201` with the saved wine, including the generated `id` and `createdAt`. `400` if `name` is missing or `purchaseUrl`/`imageKey` is invalid |
| `POST /uploads` | `{ contentType }`, which must be `image/jpeg`, `image/png`, `image/webp` or `image/gif` | `200` with `{ uploadUrl, imageKey }`. `uploadUrl` is a signed S3 PUT URL valid for 5 minutes |

**Saving a wine with a photo** (`frontend/src/api.ts` and `App.tsx`):

1. The browser calls `POST /uploads` with the photo's content type.
2. The Lambda creates a random key such as `images/3f2c….jpg`, signs a PUT URL for it with its own IAM permissions, and returns both.
3. The browser `PUT`s the photo **directly to S3** using that URL, so the image never passes through Lambda or API Gateway.
4. The browser calls `POST /wines` with the form fields and the `imageKey`. The Lambda adds an `id` (UUID) and a `createdAt` timestamp and writes the item to DynamoDB.

**Showing the catalog:** the browser calls `GET /wines`. The Lambda scans the table, sorts the wines and attaches a signed GET URL for each photo, which lets `<img>` tags display photos from the private bucket. Because those URLs expire after an hour, click **Refresh** if a page that has been open for a long time shows broken images.

## 9. Add a wine and check where it's stored

### In the app

1. Click **Add Wine**. Enter a name (the only required field), choose a photo (JPEG/PNG/WebP/GIF, 5 MB or less) and fill in any other fields you want.
2. Click **Save wine**. The button shows "Uploading photo…" and then "Saving…". It ends with a green "Saved …" message, or a red error.
3. Click **Catalog**. The new wine appears with its photo.
4. Reload the browser tab. The wine is still there because it's stored in AWS, not in the browser.

### Check DynamoDB and S3 with the AWS CLI

Run these from `infra/`. If you deployed to a region other than your CLI default, add `--region <region>` to each command.

```bash
# All wine items in DynamoDB
aws dynamodb scan --table-name "$(terraform output -raw table_name)"

# Just count them
aws dynamodb scan --table-name "$(terraform output -raw table_name)" --select COUNT

# Photos in S3
aws s3 ls "s3://$(terraform output -raw bucket_name)/images/"

# Download one photo to check it (replace the key with one from the listing / the item's imageKey)
aws s3 cp "s3://$(terraform output -raw bucket_name)/images/<uuid>.jpg" ./check.jpg
```

Each DynamoDB item is in DynamoDB's typed JSON format and looks like this:

```json
{ "id": {"S": "…uuid…"}, "createdAt": {"S": "2026-12-15T18:04:11.123Z"},
  "name": {"S": "Barolo"}, "imageKey": {"S": "images/…uuid….jpg"}, … }
```

The `imageKey` should match an object in the `aws s3 ls` output.

### Check in the AWS Console

Make sure the region selector in the top right matches your deploy region.

- **DynamoDB → Tables → `wine-library-wines` → Explore table items**
- **S3 → Buckets → `wine-library-images-…` → `images/`**
- **Lambda → `wine-library-api` → Monitor → View CloudWatch logs**: errors from the API show up here.
- **API Gateway → `wine-library-api` → Routes**: the three routes.

## 10. Run the backend tests

The tests run the real handler with the DynamoDB client mocked (using `aws-sdk-client-mock`) and with fake credentials for URL signing. They don't need an AWS account.

```bash
cd backend
npm install
npm test
```

## 11. Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| `aws sts get-caller-identity` fails / Terraform says `No valid credential sources found` | Credentials aren't configured or have expired. Re-run `aws configure`, or `aws sso login --profile <name>`, and `export AWS_PROFILE=<name>` |
| `terraform apply`: `AccessDenied` / `not authorized to perform iam:CreateRole` | Your IAM user/role lacks permissions. Use one that can manage IAM, Lambda, API Gateway, DynamoDB, S3 and CloudWatch Logs |
| `terraform apply`: `... with an explicit deny in a service control policy` | Your account belongs to an AWS Organization whose policy (SCP) overrides even admin permissions, and is often limited to certain regions. Check with `aws organizations describe-organization`. To find an allowed region, try `aws dynamodb list-tables --region <region>` for a few regions. Then `terraform destroy` any partial deploy, set `aws_region` in `terraform.tfvars` to an allowed region, and apply again |
| `terraform apply`: `BucketAlreadyExists` | Very unlikely because of the random suffix. Run `terraform apply` again, or change `project_name` |
| `terraform apply`: `ResourceAlreadyExistsException` for the log group, or `EntityAlreadyExists` for the role | Something left over from an earlier deploy whose state file was lost. Delete it in the Console, or change `project_name` |
| App shows "VITE_API_URL is not set" | Create `frontend/.env.local` (step 7) and restart `npm run dev` |
| App shows "Failed to fetch" or "NetworkError" | Usually CORS. Open the page at exactly `http://localhost:5173` (not `127.0.0.1`, not another port). Check that `VITE_API_URL` matches `terraform output -raw api_url`. Look at the browser DevTools Console and Network tabs for details |
| `{"message":"Internal Server Error"}` on every request, and the Lambda logs show `Cannot find package '@aws-sdk/...'` | `backend/node_modules` was missing when Terraform zipped the code. Run `cd backend && npm install`, then run `terraform apply` again |
| `{"error":"Internal server error"}` | The Lambda ran but an AWS call failed. Check the logs: `aws logs tail "$(terraform output -raw log_group)" --since 15m` (from `infra/`) |
| "Image upload to S3 failed (403)" | The presigned URL expired (5 minutes) or the content type changed. Try again. If it keeps happening, check the logs and that the bucket's CORS origin matches your page origin |
| Photos show as broken after the page has been open a while | Signed image URLs last 1 hour. Click **Refresh** |
| `{"message":"Too Many Requests"}` | The API Gateway throttle (10 req/s) was hit. Wait a moment |
| `Port 5173 is already in use` | Stop the other process using it, or change the port in both `vite.config.ts` and `frontend_origin` |
| `terraform destroy` fails on the bucket | The bucket has `force_destroy = true`, so this shouldn't happen. If it does, empty it with `aws s3 rm "s3://<bucket>" --recursive` and run destroy again |

## 12. Tear everything down

From `infra/`:

```bash
terraform destroy        # type "yes" when prompted
```

This deletes **every** resource from step 6, **including all photos and all wine data**. Download anything you want to keep first, for example with `aws s3 sync "s3://$(terraform output -raw bucket_name)" ./backup` and `aws dynamodb scan ... > wines.json`.

**About S3 cleanup:** AWS refuses to delete a bucket that still contains objects. The bucket is declared with `force_destroy = true`, so Terraform empties it first and you don't need to do it yourself. If you ever remove that setting, empty the bucket manually before `destroy`:

```bash
aws s3 rm "s3://$(terraform output -raw bucket_name)" --recursive
```

Check that nothing is left:

```bash
aws dynamodb list-tables                    # wine-library-wines should be gone
aws s3 ls | grep wine-library               # no bucket listed
aws lambda list-functions --query "Functions[].FunctionName" | grep wine-library   # nothing
```

Local files you can delete afterwards: `infra/terraform.tfstate*`, `infra/build/`, `infra/.terraform/` and `frontend/.env.local`.

## 13. What has been tested

**Tested by the author without an AWS account:**

- `backend`: `npm install` and `npm test` pass (5 tests). They cover creating wines, validation, listing and sorting, signed GET URLs, presigned upload URLs, bad JSON and unknown routes.
- The presigned upload URL contains no body checksum. The test fails without the `requestChecksumCalculation: "WHEN_REQUIRED"` setting in `backend/src/index.mjs`, which is what makes browser uploads work with current AWS SDK versions.
- `infra`: `terraform fmt -check`, `terraform init` and `terraform validate` succeed.
- Terraform's `archive_file` step produces the Lambda zip (about 6 MB). The handler loads and responds when the zip is unpacked and run with Node 22.
- `frontend`: `npm install`, `npm run build` (TypeScript type-check and Vite build) and `npm run dev` (serves the app on port 5173) all succeed.

**Tested against a real AWS account** (deployed to `ap-northeast-1`):

- `terraform apply` created all 17 resources.
- Using curl with `Origin: http://localhost:5173`:
  - CORS preflights on the API and the S3 bucket allow the origin. A different origin is refused.
  - `POST /uploads` → `PUT` to S3 (200) → `POST /wines` (201) → `GET /wines` returns the wine. Its signed `imageUrl` downloads the same bytes that were uploaded.
  - Validation returns 400 when a request has no name.
- The `aws dynamodb scan` and `aws s3 ls` commands in step 9 show the item and the photo.

**Not yet done by the author** (run these yourself):

- Clicking through the UI in a real browser. The same requests were sent with curl instead.
- `terraform destroy` of the full stack. Before the region change, destroy worked on the partial deploy.

If any of these fail, the troubleshooting table in section 11 covers the most likely causes.
