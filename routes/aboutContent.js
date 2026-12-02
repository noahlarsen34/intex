const fields = {
    heading: ["Page heading", "About Solomon Rise & Care", 120],
    mission: ["Mission", "Solomon Rise & Care Association is a nonprofit charitable association that helps families access education, meet basic needs, and build a livelihood in the Solomon Islands.", 1500],
    history: ["History", "A couple serving a mission in the Solomon Islands founded SRCA in 2025. Today, a local team based in Honiara carries out its work, with about 115 employees.", 1500],
    education: ["Education", "We help children stay in school by supporting families with school fees.", 1000],
    needs: ["Basic human needs", "We improve access to clean water and sanitation and help families repair or build safe shelter.", 1000],
    jobs: ["Job creation", "We start small businesses and hire community members so they can gain experience holding a job before running a business of their own.", 1000],
    invitation: ["Get involved", "Interested in supporting a project or partnering with SRCA?", 500]
};

function definePage(title, url, view, fields) {
    const defaults = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value[1]]));
    return { title, url, view, fields, defaults };
}

const pages = {
    about: definePage("About", "/about", "public/about", fields),
    "home": definePage("Home", "/", "index", {
        heroHeading: ["Hero heading", "Stronger communities begin with local opportunity.", 120],
        heroIntro: ["Hero introduction", "We work alongside Solomon Islanders to expand access to education, meet essential needs, and create pathways to sustainable work.", 1500],
        missionHeading: ["Mission heading", "Practical support. Lasting independence.", 120],
        mission: ["Mission introduction", "Solomon Rise & Care Association is a locally focused nonprofit established in 2025. We connect people, resources, and partnerships around the priorities communities identify for themselves.", 1500],
        pillarsIntro: ["Pillars introduction", "Each area strengthens the others, helping families build stability today and opportunity for the future.", 1500],
        education: ["Education", "Supporting learning environments, supplies, and opportunities that help young people grow.", 1500],
        needs: ["Essential needs", "Improving access to safe water, sanitation, and shelter through practical community projects.", 1500],
        livelihoods: ["Local livelihoods", "Building skills, small businesses, and dignified employment rooted in local communities.", 1500],
        impact: ["Impact explanation", "Field teams record project activity, photos, and community outcomes. Every public result is reviewed before it is shared.", 1500],
        partnership: ["Partnership invitation", "We welcome conversations with donors, universities, businesses, and community partners who value respectful, measurable collaboration.", 1500]
    }),
    "work-index": definePage("Our Work", "/our-work", "public/work-index", {
        heading: ["Page heading", "Our Work", 120],
        intro: ["Introduction", "Explore SRCA's work across three focus areas.", 1500]
    }),
    "businesses-index": definePage("Our Businesses", "/our-businesses", "public/businesses-index", {
        heading: ["Page heading", "Our Businesses", 120],
        intro: ["Introduction", "Explore community businesses supported by SRCA.", 1500]
    }),
    "get-involved": definePage("Get Involved", "/get-involved", "public/get-involved", {
        heading: ["Page heading", "Get Involved", 120],
        donors: ["Donor section heading", "Donors", 120],
        universities: ["University section heading", "Universities", 120],
        businesses: ["Business section heading", "Businesses", 120]
    })
};

const versions = (db, key) => db("about_content_versions").where("page_key", key);
const latest = (db, key) => versions(db, key).orderBy("version_id", "desc").first();

function renderPublic(key, locals = {}) {
    return async (req, res) => {
        const page = pages[key];
        let published;
        const db = req.app.locals.db;
        if (db) {
            try {
                published = await versions(db, key).where("action", "published").orderBy("version_id", "desc").first();
            } catch (error) {
                if (error.code === "42703" && key === "about") {
                    published = await db("about_content_versions").where("action", "published").orderBy("version_id", "desc").first();
                } else if (!["42P01", "42703", "ECONNREFUSED"].includes(error.code)) {
                    throw error;
                }
            }
        }
        res.render(page.view, { ...locals, title: page.title, content: { ...page.defaults, ...published?.content }, preview: false });
    };
}

module.exports = { pages, versions, latest, renderPublic };
