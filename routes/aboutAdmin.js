const router = require("express").Router();
const { randomBytes } = require("node:crypto");
const { pages, versions, latest, pageLocals, publishedContent } = require("./aboutContent");
const { contentPreviewLocals } = require("./publicRoutes");

router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!["Admin", "Editor", "Viewer"].includes(req.session?.staff?.role)) return res.sendStatus(403);
    next();
});

router.param("pageKey", (req, res, next, key) => {
    if (!Object.hasOwn(pages, key)) return res.sendStatus(404);
    next();
});
// Handles GET /preview through this router.
router.get("/preview", preview);
router.get(["/", "/:pageKey"], async (req, res) => {
    const key = req.params.pageKey ?? "about";
    const { fields, defaults, title, url } = pages[key];
    const editorUrl = key === "about" ? "/admin/content" : "/admin/content/" + key;
    let history;
    try {
        history = await versions(req.app.locals.db, key)
            .leftJoin("users", "author_id", "users.user_id")
            .select("about_content_versions.*", "users.first_name", "users.last_name")
            .orderBy("version_id", "desc");
    } catch (error) {
        if (["42P01", "42703"].includes(error.code)) return res.status(503).send("Run database/sql/add-about-content.sql and database/sql/extend-page-content.sql to enable the Content Manager.");
        throw error;
    }
    req.session.aboutToken ??= randomBytes(32).toString("hex");
    res.render("admin/content-manager", {
        title: "Edit " + title, pageTitle: title, editorUrl, liveUrl: url, pages, fields, history, current: history[0],
        content: { ...defaults, ...history[0]?.content },
        canEdit: req.session.staff.role !== "Viewer", token: req.session.aboutToken,
        saved: ["draft", "published", "restored"].includes(req.query.saved) ? req.query.saved : ""
    });
});
// Handles preview.
async function preview(req, res) {
    const key = req.params.pageKey ?? "about";
    const page = pages[key];
    const current = await latest(req.app.locals.db, key);
    const editorUrl = key === "about" ? "/admin/content" : "/admin/content/" + key;
    const draft = { ...page.defaults, ...current?.content };
    const db = req.app.locals.db;
    const content = key === "navigation" ? await publishedContent(db, "home") : draft;
    const chrome = key === "navigation" ? draft : await publishedContent(db, "navigation");
    res.render(page.view, { ...pageLocals, ...contentPreviewLocals[key], title: page.title, content, chrome, preview: true, editorUrl });
}
// Handles GET /:pageKey/preview through this router.
router.get("/:pageKey/preview", preview);

router.post(["/", "/:pageKey"], async (req, res) => {
    const key = req.params.pageKey ?? "about";
    const { fields, defaults } = pages[key];
    const editorUrl = key === "about" ? "/admin/content" : "/admin/content/" + key;
    if (req.session.staff.role === "Viewer" || !req.session.aboutToken ||
        req.body?.token !== req.session.aboutToken) return res.sendStatus(403);

    const { action, version, restore } = req.body;
    if (!["draft", "published", "restored"].includes(action)) return res.sendStatus(400);
    const content = {};
    if (action === "draft") {
        for (const [key, [label, , limit]] of Object.entries(fields)) {
            const value = req.body[key];
            if (typeof value !== "string" || !value.trim() || value.trim().length > limit) {
                return res.status(400).send(label + " is required and must fit within " + limit + " characters.");
            }
            content[key] = value.trim();
            if (key.endsWith("Percent") && (!/^\d{1,3}(?:\.\d{1,2})?$/.test(content[key]) || Number(content[key]) > 100)) {
                return res.status(400).send(label + " must be a number between 0 and 100.");
            }
        }
    }

    const saved = await req.app.locals.db.transaction(async trx => {
        await trx.raw("LOCK TABLE about_content_versions IN SHARE ROW EXCLUSIVE MODE");
        const current = await latest(trx, key);
        if (version !== String(current?.version_id ?? 0)) return false;
        let value = content;
        if (action === "published") {
            if (!current || current.action === "published") return false;
            value = current.content;
        }
        if (action === "restored") {
            if (restore === "original") {
                value = defaults;
            } else {
                if (typeof restore !== "string" || !/^\d{1,10}$/.test(restore) || Number(restore) > 2147483647) return false;
                const previous = await versions(trx, key).where("version_id", Number(restore)).first();
                if (!previous) return false;
                value = previous.content;
            }
        }
        await versions(trx, key).insert({ page_key: key, content: value, action, author_id: req.session.staff.id });
        return true;
    });
    if (!saved) return res.status(409).send("This page changed while you were editing. Return to the Content Manager and reload before trying again.");
    res.redirect(303, editorUrl + "?saved=" + action);
});

module.exports = router;
