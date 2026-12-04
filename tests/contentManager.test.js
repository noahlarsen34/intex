const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ejs = require("ejs");
const { pages, versionContent, pageLocals } = require("../routes/aboutContent");
const { slots, photoUrls } = require("../routes/contentPhotos");
const businessProfiles = require("../routes/businessProfiles");

const digest = "a".repeat(64);
function render(key, content, options = {}) {
    const page = pages[key];
    return ejs.renderFile(path.join(__dirname, "../views", page.view + ".ejs"), {
        ...pageLocals, title: page.title, chrome: pages.navigation.defaults, content,
        photos: photoUrls(key, content, options.preview), preview: false,
        businesses: [], projectBriefs: [], editorUrl: "/admin/content/" + key,
        ...options
    });
}

test("old untouched defaults take the redesigned wording and custom copy survives", () => {
    const page = pages["get-involved"];
    assert.equal(versionContent(page, { heading: "Get Involved" }).heading, page.defaults.heading);
    assert.equal(versionContent(page, { heading: "Partner with us" }).heading, "Partner with us");
    assert.equal(versionContent(page, { heading: "Get Involved", layoutVersion: 2 }).heading, "Get Involved");
});

test("each business profile renders its own editable details and progress", async () => {
    const page = pages["business-detail"];
    const content = versionContent(page, {
        "cafe-and-shave-ice-description": "Edited <café> details",
        "cafe-and-shave-ice-progress": "First update\r\n\r\nSecond update"
    });
    for (const preview of [false, true]) {
        const cafe = await render("business-detail", content, {
            business: businessProfiles["cafe-and-shave-ice"], preview
        });
        assert.match(cafe, /Building work experience and opportunity\.<\/h2>\s*<p>Edited &lt;café&gt; details<\/p>/);
        assert.match(cafe, /<li>First update<\/li><li>Second update<\/li>/);

        const farm = businessProfiles["farming-and-gardens"];
        const farming = await render("business-detail", content, { business: farm, preview });
        assert.ok(farming.includes(ejs.escapeXML(farm.description)));
        assert.doesNotMatch(farming, /Edited &lt;café&gt; details/);
    }
});

test("edited inquiry labels stay separate from submitted field names and values", async () => {
    const html = await render("contact", { ...pages.contact.defaults, education: "School support", sendInquiry: "<Send>" },
        { showForm: true, selectedType: "donor" });
    assert.match(html, /name="pillars_of_interest" value="education"><span>School support/);
    assert.match(html, /&lt;Send&gt;/);
    assert.match(html, /action="\/contact" method="post"/);
});

for (const [key, definitions] of Object.entries(slots)) {
    test(key + " uses the original photo slots and resolves replacements in drafts and live pages", async () => {
        for (const [slot, [, original]] of Object.entries(definitions)) {
            assert.ok(fs.existsSync(path.join(__dirname, "../public", original)), original);
            const options = { business: { slug: slot, heroImage: original, progress: [] } };
            assert.ok((await render(key, pages[key].defaults, options)).includes(original));
            const content = { ...pages[key].defaults, photos: { [slot]: digest } };
            for (const preview of [false, true]) {
                const html = await render(key, content, { ...options, preview });
                const prefix = preview ? "/admin/content/photos/" : "/site-photos/";
                assert.ok(html.includes(prefix + key + "/" + slot + "/" + digest));
            }
        }
    });
}
