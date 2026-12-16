import { randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
// Without this, newer SDKs add a checksum of the (empty) body to presigned PUT URLs and browser uploads fail.
const s3 = new S3Client({ requestChecksumCalculation: "WHEN_REQUIRED" });

const IMAGE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
const TEXT_FIELDS = ["name", "description", "winery", "region", "purchaseLocation", "purchaseUrl", "imageKey"];
const MAX_FIELD_LENGTH = 2000;

const json = (statusCode, body) => ({
  statusCode,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export async function handler(event) {
  let body;
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body, "base64").toString() : event.body;
    body = raw ? JSON.parse(raw) : {};
  } catch {
    return json(400, { error: "Request body must be valid JSON" });
  }

  try {
    switch (event.routeKey) {
      case "GET /wines": return json(200, await listWines());
      case "POST /wines": return await createWine(body);
      case "POST /uploads": return await createUpload(body);
      default: return json(404, { error: "Not found" });
    }
  } catch (err) {
    console.error(err);
    return json(500, { error: "Internal server error" });
  }
}

async function listWines() {
  const wines = [];
  let ExclusiveStartKey;
  do {
    const page = await db.send(new ScanCommand({ TableName: process.env.TABLE_NAME, ExclusiveStartKey }));
    wines.push(...page.Items);
    ExclusiveStartKey = page.LastEvaluatedKey;
  } while (ExclusiveStartKey);

  wines.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return Promise.all(wines.map(async (wine) => ({
    ...wine,
    imageUrl: wine.imageKey
      ? await getSignedUrl(s3, new GetObjectCommand({ Bucket: process.env.BUCKET_NAME, Key: wine.imageKey }), { expiresIn: 3600 })
      : undefined,
  })));
}

async function createWine(input) {
  const wine = { id: randomUUID(), createdAt: new Date().toISOString() };
  for (const field of TEXT_FIELDS) {
    const value = typeof input[field] === "string" ? input[field].trim().slice(0, MAX_FIELD_LENGTH) : "";
    if (value) wine[field] = value;
  }

  if (!wine.name) return json(400, { error: "name is required" });
  if (wine.purchaseUrl && !/^https?:\/\//i.test(wine.purchaseUrl)) {
    return json(400, { error: "purchaseUrl must start with http:// or https://" });
  }
  if (wine.imageKey && !/^images\/[\w-]+\.\w+$/.test(wine.imageKey)) {
    return json(400, { error: "imageKey is invalid" });
  }

  await db.send(new PutCommand({ TableName: process.env.TABLE_NAME, Item: wine }));
  return json(201, wine);
}

async function createUpload({ contentType }) {
  const extension = IMAGE_TYPES[contentType];
  if (!extension) return json(400, { error: `contentType must be one of: ${Object.keys(IMAGE_TYPES).join(", ")}` });

  const imageKey = `images/${randomUUID()}.${extension}`;
  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({ Bucket: process.env.BUCKET_NAME, Key: imageKey, ContentType: contentType }),
    { expiresIn: 300 },
  );
  return json(200, { uploadUrl, imageKey });
}
