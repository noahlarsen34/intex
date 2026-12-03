const fs = require("node:fs");
const path = require("node:path");

const localDirectory = path.resolve(
  process.env.FIELD_PHOTO_LOCAL_DIR || path.join(__dirname, "..", "var", "field-media")
);
const mode = process.env.FIELD_PHOTO_STORAGE || (process.env.NODE_ENV === "production" ? "s3" : "local");

function localPath(key) {
  if (!/^\d+\.jpg$/.test(key)) throw new Error("Invalid field photo storage key.");
  const resolved = path.resolve(localDirectory, key);
  if (!resolved.startsWith(`${localDirectory}${path.sep}`)) throw new Error("Invalid field photo storage key.");
  return resolved;
}

async function put(key, data) {
  if (mode !== "local") {
    throw new Error("S3 photo storage is not connected yet. Set FIELD_PHOTO_STORAGE=local for local testing.");
  }
  await fs.promises.mkdir(localDirectory, { recursive: true });
  await fs.promises.writeFile(localPath(key), data, { flag: "w" });
}

function createReadStream(key) {
  if (mode !== "local") {
    throw new Error("S3 photo storage is not connected yet.");
  }
  return fs.createReadStream(localPath(key));
}

async function remove(key) {
  if (mode !== "local") return;
  await fs.promises.rm(localPath(key), { force: true });
}

module.exports = { mode, put, createReadStream, remove };
