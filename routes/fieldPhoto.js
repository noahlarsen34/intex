const jpeg = require("jpeg-js");
const storage = require("./fieldMediaStorage");

const publicConsentScope = "Public story and photo";
// Determines whether valid jpeg.
function isValidJpeg(data) {
  if (!Buffer.isBuffer(data) || data.length < 4 || data.length > 850 * 1024 ||
    data[0] !== 0xff || data[1] !== 0xd8 || data.at(-2) !== 0xff || data.at(-1) !== 0xd9) return false;
  try {
    const { width, height } = jpeg.decode(data, {
      tolerantDecoding: false, maxResolutionInMP: 2.56, maxMemoryUsageInMB: 48, formatAsRGBA: false
    });
    return width > 0 && height > 0 && width <= 1600 && height <= 1600;
  } catch {
    return false;
  }
}
// Handles serve photo.
async function servePhoto(res, row, { allowExternal = false } = {}) {
  if (!row) return res.sendStatus(404);
  res.set({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  if (row.storage_key) {
    const stream = await storage.createReadStream(row.storage_key);
    res.type("image/jpeg");
    stream.on("error", error => {
      if (!res.headersSent) res.sendStatus(404);
      else res.destroy(error);
    });
    res.on("close", () => stream.destroy());
    return stream.pipe(res);
  }

  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+=*)$/.exec(row.file_url || "");
  if (match) {
    const image = Buffer.from(match[2], "base64");
    if (image.length > 900 * 1024) return res.sendStatus(413);
    return res.type(match[1]).send(image);
  }
  if (allowExternal) {
    try {
      const url = new URL(row.file_url);
      if (["http:", "https:"].includes(url.protocol)) return res.redirect(302, url.href);
    } catch { /* No usable legacy URL. */ }
  }
  return res.sendStatus(404);
}

module.exports = { isValidJpeg, publicConsentScope, servePhoto };
