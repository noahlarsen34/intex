const { createHash } = require("node:crypto");
const storage = require("./fieldMediaStorage");
const { servePhoto } = require("./fieldPhoto");

// Each slot keeps the public design's original image until a replacement is published.
const slots = {
    about: {
        hero: ["Waterfront hero", "/images/about-waterfront.jpg"],
        founders: ["Founders", "/images/about/founders-community.jpg"]
    },
    home: {
        hero: ["Village hero", "/images/home/HERO_stock-village.jpeg"],
        vision: ["Vision tab", "/images/home/vision-community.jpg"],
        missionLeft: ["Mission tab – left", "/images/home/mission-education-group.jpg"],
        missionRight: ["Mission tab – right", "/images/home/mission-family-footbridge.jpg"],
        values: ["Values tab", "/images/home/values-children-tree.jpg"],
        education: ["Education story", "/images/education.jpg"],
        water: ["Water story", "/images/water-tank.jpg"],
        business: ["Business story", "/images/business-class.jpg"],
        invitation: ["Invitation background", "/images/home/canoe.webp"],
        footer: ["Footer background", "/images/home/FOOTER-waterfront_home.jpeg"]
    },
    "work-index": {
        hero: ["Our Work hero", "/images/home/canoe.webp"],
        water: ["Water and shelter", "/images/water-tank.jpg"],
        education: ["Education", "/images/education.jpg"],
        business: ["Job creation", "/images/business-class.jpg"]
    },
    "businesses-index": { hero: ["Business directory hero", "/images/home/business.webp"] },
    "business-detail": {
        "cafe-and-shave-ice": ["Café and shave ice hero", "/images/business-class.jpg"],
        "farming-and-gardens": ["Farming and gardens hero", "/images/home/business.webp"]
    },
    impact: {
        hero: ["Accountability hero", "/images/home/well.webp"],
        education: ["Education example", "/images/education.jpg"],
        water: ["Water example", "/images/water-tank.jpg"],
        business: ["Business example", "/images/business-class.jpg"]
    },
    "impact-map": { hero: ["Map hero", "/images/home/well.webp"] },
    universities: { hero: ["University Projects hero", "/images/home/school.webp"] }
};

function photoUrls(page, content, preview = false) {
    const urls = {};
    for (const [slot, [, original]] of Object.entries(slots[page] || {})) {
        const digest = content.photos?.[slot];
        urls[slot] = /^[a-f0-9]{64}$/.test(digest)
            ? (preview ? "/admin/content/photos/" : "/site-photos/") + page + "/" + slot + "/" + digest
            : original;
    }
    return urls;
}

function storageKey(digest) {
    return "field-photos/site-content/" + digest + ".jpg";
}

async function storePhoto(data) {
    const digest = createHash("sha256").update(data).digest("hex");
    if (!await storage.put(storageKey(digest), data)) throw new Error("Content photo could not be stored.");
    return digest;
}

function photoHandler(loadContent) {
    return async (req, res) => {
        const { pageKey, slot, digest } = req.params;
        if (!Object.hasOwn(slots, pageKey) || !Object.hasOwn(slots[pageKey], slot) || !/^[a-f0-9]{64}$/.test(digest)) {
            return res.sendStatus(404);
        }
        const content = await loadContent(req.app.locals.db, pageKey);
        if (content?.photos?.[slot] !== digest) return res.sendStatus(404);
        return servePhoto(res, { storage_key: storageKey(digest) });
    };
}

module.exports = { slots, photoUrls, storePhoto, photoHandler };
