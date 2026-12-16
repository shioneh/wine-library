import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mockClient } from "aws-sdk-client-mock";
import { DynamoDBDocumentClient, PutCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";

Object.assign(process.env, {
  TABLE_NAME: "wines-test",
  BUCKET_NAME: "bucket-test",
  AWS_REGION: "us-east-1",
  AWS_ACCESS_KEY_ID: "test",
  AWS_SECRET_ACCESS_KEY: "test",
});

const dbMock = mockClient(DynamoDBDocumentClient);
const { handler } = await import("../src/index.mjs");

const call = async (routeKey, body) => {
  const res = await handler({ routeKey, body: body && JSON.stringify(body) });
  return { status: res.statusCode, body: JSON.parse(res.body) };
};

beforeEach(() => dbMock.reset());

test("POST /wines stores a wine with id and timestamp", async () => {
  dbMock.on(PutCommand).resolves({});
  const res = await call("POST /wines", { name: "  Barolo ", region: "Piedmont", winery: "", imageKey: "images/abc-123.jpg" });

  assert.equal(res.status, 201);
  assert.equal(res.body.name, "Barolo");
  assert.equal(res.body.winery, undefined);
  assert.match(res.body.id, /^[0-9a-f-]{36}$/);
  assert.ok(Date.parse(res.body.createdAt));
  const item = dbMock.commandCalls(PutCommand)[0].args[0].input;
  assert.equal(item.TableName, "wines-test");
  assert.deepEqual(item.Item, res.body);
});

test("POST /wines validates input", async () => {
  assert.equal((await call("POST /wines", { description: "no name" })).status, 400);
  assert.equal((await call("POST /wines", { name: "x", purchaseUrl: "javascript:alert(1)" })).status, 400);
  assert.equal((await call("POST /wines", { name: "x", imageKey: "../secret" })).status, 400);
  assert.equal(dbMock.commandCalls(PutCommand).length, 0);
});

test("GET /wines returns newest first with signed image URLs", async () => {
  dbMock.on(ScanCommand).resolves({
    Items: [
      { id: "1", name: "Old", createdAt: "2026-01-01T00:00:00.000Z" },
      { id: "2", name: "New", createdAt: "2026-02-01T00:00:00.000Z", imageKey: "images/a.jpg" },
    ],
  });
  const res = await call("GET /wines");

  assert.equal(res.status, 200);
  assert.deepEqual(res.body.map((w) => w.name), ["New", "Old"]);
  assert.match(res.body[0].imageUrl, /^https:\/\/bucket-test\.s3\.us-east-1\.amazonaws\.com\/images\/a\.jpg\?.*X-Amz-Signature=/);
  assert.equal(res.body[1].imageUrl, undefined);
});

test("POST /uploads returns a presigned PUT URL for images only", async () => {
  const res = await call("POST /uploads", { contentType: "image/png" });
  assert.equal(res.status, 200);
  assert.match(res.body.imageKey, /^images\/[0-9a-f-]{36}\.png$/);
  assert.ok(res.body.uploadUrl.includes(res.body.imageKey));
  assert.ok(!res.body.uploadUrl.includes("x-amz-checksum"), "presigned URL must not pin a body checksum");

  assert.equal((await call("POST /uploads", { contentType: "text/html" })).status, 400);
});

test("bad JSON and unknown routes are rejected", async () => {
  assert.equal((await handler({ routeKey: "POST /wines", body: "{nope" })).statusCode, 400);
  assert.equal((await call("DELETE /wines")).status, 404);
});
