const fs = require("node:fs");
const path = require("node:path");
const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require("@aws-sdk/client-s3");

const localDirectory = path.resolve(
  process.env.FIELD_PHOTO_LOCAL_DIR || path.join(__dirname, "..", "var", "field-media")
);
const mode = process.env.FIELD_PHOTO_STORAGE || (process.env.NODE_ENV === "production" ? "s3" : "local");
const prefix = "field-photos/";
let s3Client;

function canonicalKey(key) {
  const match = /^(?:field-photos\/)?(\d+)\.jpg$/.exec(String(key || ""));
  if (!match) throw new Error("Invalid field photo storage key.");
  return mode === "s3" ? `${prefix}${match[1]}.jpg` : `${match[1]}.jpg`;
}

function keyFor(mediaId, existingKey = null) {
  return canonicalKey(existingKey || `${mediaId}.jpg`);
}

function localPath(key) {
  const resolved = path.resolve(localDirectory, path.basename(canonicalKey(key)));
  if (!resolved.startsWith(`${localDirectory}${path.sep}`)) throw new Error("Invalid field photo storage key.");
  return resolved;
}

function getS3() {
  const bucket = process.env.S3_BUCKET_NAME;
  const region = process.env.S3_REGION;
  if (!bucket || !region) throw new Error("S3_BUCKET_NAME and S3_REGION must be configured for field photo storage.");
  if (!s3Client) s3Client = new S3Client({ region });
  return { bucket, client: s3Client };
}

async function put(key, data) {
  const storageKey = canonicalKey(key);
  if (mode === "local") {
    await fs.promises.mkdir(localDirectory, { recursive: true });
    await fs.promises.writeFile(localPath(storageKey), data, { flag: "w" });
    return;
  }
  if (mode !== "s3") throw new Error("FIELD_PHOTO_STORAGE must be either local or s3.");
  const { bucket, client } = getS3();
  await client.send(new PutObjectCommand({
    Bucket: bucket,
    Key: storageKey,
    Body: data,
    ContentType: "image/jpeg"
  }));
}

async function createReadStream(key) {
  const storageKey = canonicalKey(key);
  if (mode === "local") return fs.createReadStream(localPath(storageKey));
  if (mode !== "s3") throw new Error("FIELD_PHOTO_STORAGE must be either local or s3.");
  const { bucket, client } = getS3();
  const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: storageKey }));
  if (!result.Body) throw new Error("The field photo object has no response body.");
  return result.Body;
}

async function remove(key) {
  const storageKey = canonicalKey(key);
  if (mode === "local") {
    await fs.promises.rm(localPath(storageKey), { force: true });
    return;
  }
  if (mode !== "s3") throw new Error("FIELD_PHOTO_STORAGE must be either local or s3.");
  const { bucket, client } = getS3();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: storageKey }));
}

module.exports = { mode, keyFor, put, createReadStream, remove };
