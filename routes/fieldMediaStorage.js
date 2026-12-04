const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require("@aws-sdk/client-s3");

const localDirectory = path.resolve(
  process.env.FIELD_PHOTO_LOCAL_DIR || path.join(__dirname, "..", "var", "field-media")
);
const mode = process.env.FIELD_PHOTO_STORAGE || (process.env.NODE_ENV === "production" ? "s3" : "local");
const prefix = "field-photos/";
let s3Client;
// Normalizes a photo key for the configured storage backend.
function canonicalKey(key) {
  const value = String(key || "");
  if (/^field-photos\/site-content\/[a-f0-9]{64}\.jpg$/.test(value)) return value;
  const projectMatch = /^project-photos\/(\d+)\.jpg$/.exec(value);
  if (projectMatch) return mode === "s3" ? value : `project-photos/${projectMatch[1]}.jpg`;
  const match = /^(?:field-photos\/)?(\d+)\.jpg$/.exec(value);
  if (!match) throw new Error("Invalid field photo storage key.");
  return mode === "s3" ? `${prefix}${match[1]}.jpg` : `${match[1]}.jpg`;
}
// Resolves a field photo's storage key, preserving an existing key when available.
function keyFor(mediaId, existingKey = null) {
  return canonicalKey(existingKey || `${mediaId}.jpg`);
}
// Builds the storage key for an approved project photo.
function projectKeyFor(photoId) {
  if (!Number.isSafeInteger(Number(photoId)) || Number(photoId) < 1) throw new Error("Invalid project photo ID.");
  return mode === "s3" ? `project-photos/${Number(photoId)}.jpg` : `project-photos/${Number(photoId)}.jpg`;
}
// Resolves a validated photo key to a path inside the local media directory.
function localPath(key) {
  const resolved = path.resolve(localDirectory, canonicalKey(key));
  if (!resolved.startsWith(`${localDirectory}${path.sep}`)) throw new Error("Invalid field photo storage key.");
  return resolved;
}
// Creates the shared S3 client and returns it with the configured bucket.
function getS3() {
  const bucket = process.env.S3_BUCKET_NAME;
  const region = process.env.S3_REGION;
  if (!bucket || !region) throw new Error("S3_BUCKET_NAME and S3_REGION must be configured for field photo storage.");
  if (!s3Client) s3Client = new S3Client({ region });
  return { bucket, client: s3Client };
}
// Stores a photo locally or in S3, avoiding duplicate content.
async function put(key, data) {
  const storageKey = canonicalKey(key);
  if (mode === "local") {
    await fs.promises.mkdir(path.dirname(localPath(storageKey)), { recursive: true });
    const destination = localPath(storageKey);
    const temporary = `${destination}.${randomUUID()}.tmp`;
    try {
      await fs.promises.writeFile(temporary, data, { flag: "wx" });
      await fs.promises.link(temporary, destination);
      return true;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      return (await fs.promises.readFile(destination)).equals(data);
    } finally {
      await fs.promises.rm(temporary, { force: true });
    }
  }
  if (mode !== "s3") throw new Error("FIELD_PHOTO_STORAGE must be either local or s3.");
  const { bucket, client } = getS3();
  try {
    await client.send(new PutObjectCommand({
      Bucket: bucket, Key: storageKey, Body: data, ContentType: "image/jpeg", IfNoneMatch: "*"
    }), { abortSignal: AbortSignal.timeout(10000) });
    return true;
  } catch (error) {
    if (error.$metadata?.httpStatusCode !== 412) throw error;
    const previous = await client.send(new GetObjectCommand({ Bucket: bucket, Key: storageKey }),
      { abortSignal: AbortSignal.timeout(10000) });
    if (previous.ContentLength !== data.length) {
      previous.Body?.destroy();
      return false;
    }
    return Buffer.from(await previous.Body.transformToByteArray()).equals(data);
  }
}
// Creates read stream.
async function createReadStream(key) {
  const storageKey = canonicalKey(key);
  if (mode === "local") return fs.createReadStream(localPath(storageKey));
  if (mode !== "s3") throw new Error("FIELD_PHOTO_STORAGE must be either local or s3.");
  const { bucket, client } = getS3();
  const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: storageKey }),
    { abortSignal: AbortSignal.timeout(10000) });
  if (!result.Body) throw new Error("The field photo object has no response body.");
  return result.Body;
}
// Deletes a photo from the configured local or S3 storage.
async function remove(key) {
  const storageKey = canonicalKey(key);
  if (mode === "local") {
    await fs.promises.rm(localPath(storageKey), { force: true });
    return;
  }
  if (mode !== "s3") throw new Error("FIELD_PHOTO_STORAGE must be either local or s3.");
  const { bucket, client } = getS3();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: storageKey }),
    { abortSignal: AbortSignal.timeout(10000) });
}

module.exports = { mode, keyFor, projectKeyFor, put, createReadStream, remove };
