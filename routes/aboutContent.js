const fields = {
    heading: ["Page heading", "About Solomon Rise & Care", 120],
    mission: ["Mission", "Solomon Rise & Care Association is a nonprofit charitable association that helps families access education, meet basic needs, and build a livelihood in the Solomon Islands.", 1500],
    history: ["History", "A couple serving a mission in the Solomon Islands founded SRCA in 2025. Today, a local team based in Honiara carries out its work, with about 115 employees.", 1500],
    education: ["Education", "We help children stay in school by supporting families with school fees.", 1000],
    needs: ["Basic human needs", "We improve access to clean water and sanitation and help families repair or build safe shelter.", 1000],
    jobs: ["Job creation", "We start small businesses and hire community members so they can gain experience holding a job before running a business of their own.", 1000],
    invitation: ["Get involved", "Interested in supporting a project or partnering with SRCA?", 500],
    eyebrow: ["About location and founding", "Solomon Islands · Founded in 2025", 160],
    pillarsHeading: ["Pillars section heading", "What we do", 160],
    educationHeading: ["Education card heading", "Education", 160],
    needsHeading: ["Basic human needs card heading", "Basic human needs", 160],
    jobsHeading: ["Job creation card heading", "Job creation", 160],
    snapshotHeading: ["At a glance heading", "SRCA at a glance", 160],
    snapshotSource: ["At a glance reporting note", "Figures reported by SRCA in November 2026.", 160],
    waterLabel: ["First metric label", "Water and sanitation stations built", 160],
    waterValue: ["First metric value", "105", 24],
    educationLabel: ["Second metric label", "Children supported with school fees", 160],
    educationValue: ["Second metric value", "977", 24],
    microloanLabel: ["Third metric label", "Microloans provided to start small businesses", 160],
    microloanValue: ["Third metric value", "600+", 24],
    invitationHeading: ["Get involved heading", "Get involved", 160],
    contactLabel: ["Contact button label", "Contact SRCA", 160],
    photoAlt: ["Photo description", "A home under construction in the Solomon Islands", 160]
};

function definePage(title, url, view, fields) {
    const defaults = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value[1]]));
    return { title, url, view, fields, defaults };
}

const pages = {
    navigation: definePage("Shared navigation and footer", "/", "public/home", {
        brand: ["Site name", "Solomon Rise & Care", 80],
        mark: ["Brand initials", "SR&C", 12],
        about: ["About link", "About", 40],
        work: ["Our Work link", "Our Work", 40],
        map: ["Impact Map link", "Impact Map", 40],
        businesses: ["Businesses link", "Businesses", 40],
        universities: ["Universities link", "Universities", 40],
        involvement: ["Get involved button", "Get involved", 40],
        menu: ["Mobile menu button", "Menu", 40],
        contact: ["Footer contact link", "Contact", 40],
        impact: ["Footer accountability link", "Impact & Accountability", 60],
        privacy: ["Footer privacy link", "Privacy Policy", 40],
        legalName: ["Full organization name", "Solomon Rise & Care Association", 100],
        location: ["About footer location", "Honiara, Solomon Islands", 100],
        association: ["About footer brand subtitle", "Association", 40],
        footerMark: ["About footer initials", "SR", 12]
    }),
    about: definePage("About", "/about", "public/about", fields),
    "home": definePage("Home", "/", "public/home", {
        skipToContent: ["Skip to content","Skip to content",160],
        solomonRiseCare: ["Solomon Rise & Care","Solomon Rise & Care",160],
        heroHeading: ["Rising Together, Caring Forever","Rising Together, Caring Forever",160],
        ourVisionMission: ["Our vision & mission","Our vision & mission",160],
        missionHeading: ["Uplift families in the Solomon Islands by bridging the gap between …","Uplift families in the Solomon Islands by bridging the gap between need and opportunity, with dignity, faith and self-reliance.",1500],
        heroIntro: ["Solomon Rise and Care exists to serve vulnerable families and commu…","Solomon Rise and Care exists to serve vulnerable families and communities through:",160],
        educationalSupport: ["Educational support","Educational support",160],
        fromNurseryToForm7: ["from nursery to Form 7, ensuring every child has the chance to lear…","from nursery to Form 7, ensuring every child has the chance to learn and grow.",160],
        housingRepairAndImprovement: ["Housing repair and improvement","Housing repair and improvement",160],
        transformingSheltersIntoSafeAnd: [", transforming shelters into safe and dignified homes.",", transforming shelters into safe and dignified homes.",160],
        cleanWaterInitiatives: ["Clean water initiatives","Clean water initiatives",160],
        providingTanksSinksAndSanitation: [", providing tanks, sinks, and sanitation facilities for healthier l…",", providing tanks, sinks, and sanitation facilities for healthier living.",160],
        humanitarianAid: ["Humanitarian aid","Humanitarian aid",160],
        extendingAssistanceInPartnershipWith: [", extending assistance in partnership with The Church of Jesus Chri…",", extending assistance in partnership with The Church of Jesus Christ of Latter-day Saints and charitable donors.",1500],
        mission: ["Our mission is guided by gospel principles, humility, and a commitm…","Our mission is guided by gospel principles, humility, and a commitment to sustainable change, one family at a time.",1500],
        ourStoryAndLeadership: ["Our story and leadership →","Our story and leadership →",160],
        ourImpactSoFar: ["Our impact","Our impact",160],
        metric105: ["Metric value (105 by default)","105",160],
        washStationsBuiltWaterToilets: ["WASH stations built: water, toilets, showers and sinks for 450+ people","WASH stations built: water, toilets, showers and sinks for 450+ people",160],
        metric977: ["Metric value (977 by default)","977",160],
        childrenKeptInSchoolThrough: ["Children kept in school through school fees","Children kept in school through school fees",160],
        metric65: ["Food support count","65",24],
        widowsAndSingleMothersReceiving: ["Widows and single mothers receiving food support","Widows and single mothers receiving food support",160],
        metric600: ["Microloan count","600+",24],
        microloansProvidedToStartSmall: ["Microloans provided to start small businesses","Microloans provided to start small businesses",160],
        seeEveryProject: ["See every project →","See every project →",160],
        threePillars: ["Success Stories","Success Stories",160],
        whatWeBuildTogether: ["What we build together","What we build together",160],
        storyViewAllProjects: ["View all projects","View all projects",160],
        storyEducationCategory: ["Education","Education",160],
        storyNeedsCategory: ["Essential needs","Essential needs",160],
        storyBusinessCategory: ["Local livelihoods","Local livelihoods",160],
        cleanWaterShelter: ["Clean water & shelter","Clean water & shelter",160],
        needs: ["Supporting essential needs and community wellbeing.","Supporting essential needs and community wellbeing.",160],
        exploreThisFocusArea: ["Explore this focus area →","Explore this focus area →",160],
        education: ["Education","Education",160],
        education2: ["Supporting learning and opportunity for communities.","Supporting learning and opportunity for communities.",160],
        jobCreation: ["Job creation","Job creation",160],
        livelihoods: ["Encouraging local enterprise and economic opportunity.","Encouraging local enterprise and economic opportunity.",160],
        workingTogetherForCommunityWellbeing: ["Find your place in the story","Find your place in the story",160],
        seeOurWork: ["See our work","See our work",160],
        findYourPlaceInThe: ["Three Pillars","Three Pillars",160],
        getInvolved: ["Get involved","Get involved",160],
        findWaysToSupportCommunity: ["Find ways to support community-led work.","Find ways to support community-led work.",160],
        waysToParticipate: ["Ways to participate →","Ways to participate →",160],
        universities: ["Universities","Universities",160],
        learnAboutUniversityProjectsAnd: ["Learn about university projects and collaboration.","Learn about university projects and collaboration.",160],
        exploreProjects: ["Explore University Projects","Explore University Projects",160],
        localBusinesses: ["Local businesses","Local businesses",160],
        meetTheBusinessesConnectedWith: ["Meet the businesses connected with SRCA’s work.","Meet the businesses connected with SRCA’s work.",160],
        exploreBusinesses: ["Explore Businesses","Explore Businesses",160],
        stayConnected: ["Stay connected","Stay connected",160],
        reachOutToTheSolomon: ["Reach out to the Solomon Rise & Care Association team.","Reach out to the Solomon Rise & Care Association team.",160],
        contactUs: ["Contact us →","Contact us →",160],
        transparency: ["Transparency","Transparency",160],
        whereEveryDollarGoes: ["Where every dollar goes","Where every dollar goes",160],
        wePublishHowFundsAre: ["We publish how funds are used so you can give with confidence.","We publish how funds are used so you can give with confidence.",160],
        readOurAccountabilityInformation: ["Read our accountability information →","Read our accountability information →",160],
        programsInTheField: ["Programs in the field","Programs in the field",160],
        operations: ["Operations","Operations",160],
        fundraising: ["Fundraising","Fundraising",160],
        programsPercent: ["Programs allocation (0–100)", "82", 6],
        operationsPercent: ["Operations allocation (0–100)", "11", 6],
        fundraisingPercent: ["Fundraising allocation (0–100)", "7", 6],
        supportingLastingCommunityWellbeingAnd: ["Supporting lasting community wellbeing and opportunity across the S…","Supporting lasting community wellbeing and opportunity across the Solomon Islands.",160],
        contact: ["Contact","Contact",160],
        infoSolomonriseOrg: ["info@solomonrise.org","info@solomonrise.org",160],
        sendUsAMessage: ["Send us a message →","Send us a message →",160],
        about: ["About","About",160],
        ourWork: ["Our Work","Our Work",160],
        impactMap: ["Impact Map","Impact Map",160],
        businesses: ["Businesses","Businesses",160],
        getInvolved2: ["Get Involved","Get Involved",160],
        universityProjects: ["University Projects","University Projects",160],
        accountability: ["Accountability","Accountability",160],
        privacyPolicy: ["Privacy Policy","Privacy Policy",160],
        staffSignIn: ["Staff sign in","Staff sign in",160],
        fieldApp: ["Field app","Field app",160],
        solomonRiseCareAssociation: ["Solomon Rise & Care Association","Solomon Rise & Care Association",160]
    }),
    "work-index": definePage("Our Work", "/our-work", "public/work-index", {
        heading: ["Page heading", "Our Work", 120],
        intro: ["Introduction", "Explore SRCA's work across three focus areas.", 1500]
    }),
    "businesses-index": definePage("Our Businesses", "/our-businesses", "public/businesses-index", {
        heading: ["Page heading", "Work that builds skills and self-reliance", 120],
        intro: ["Introduction", "SR&C’s job-creation pillar develops local businesses that provide meaningful work and practical experience. Employees can build skills to become self-reliant and, if they choose, start businesses of their own.", 1500],
        businessProfilePlaceholder: ["[Business profile placeholder]","[Business profile placeholder]",160]
    }),
    "get-involved": definePage("Get Involved", "/get-involved", "public/get-involved", {
        heading: ["Page heading", "Get Involved", 120],
        donors: ["Donor section heading", "Donors", 120],
        universities: ["University section heading", "Universities", 120],
        businesses: ["Business section heading", "Businesses", 120],
        contactSrcaAboutGiving: ["Contact SRCA about giving","Contact SRCA about giving",160],
        discussAUniversityPartnership: ["Discuss a university partnership","Discuss a university partnership",160],
        discussABusinessPartnership: ["Discuss a business partnership","Discuss a business partnership",160]
    }),
    "impact": definePage("Impact & Accountability", "/impact", "public/accountability", {
        backToHome: ["← Back to home","← Back to home",160],
        impactAccountability: ["Impact & accountability","Impact & accountability",160],
        clearWorkAccountableResults: ["Clear work. Accountable results.","Clear work. Accountable results.",160],
        publicProjectInformationIsPublished: ["Public project information is published from field reports after ad…","Public project information is published from field reports after administrative review and approval.",1500],
        publicUpdatesAreReviewedBefore: ["Public updates are reviewed before publication","Public updates are reviewed before publication",160],
        childrenKeptInSchool: ["Children kept in school","Children kept in school",160],
        metric977: ["Metric value (977 by default)","977",160],
        reportedIn2026: ["Reported in 2026","Reported in 2026",160],
        washStationsBuilt: ["WASH stations built","WASH stations built",160],
        metric105: ["Metric value (105 by default)","105",160],
        metric450PeopleServed: ["Metric value (450+ people served by default)","450+ people served",160],
        localEmployees: ["Local employees","Local employees",160],
        metric110: ["Metric value (110 by default)","110",160],
        yearsOfService: ["Years of service","Years of service",160],
        notYetPublished: ["Not yet published","Not yet published",160],
        exploreTheWork: ["Explore the work","Explore the work",160],
        impactAcrossTheSolomonIslands: ["Impact across the Solomon Islands","Impact across the Solomon Islands",160],
        selectAnIllustrativeMarkerTo: ["Select an illustrative marker to preview the project details that a…","Select an illustrative marker to preview the project details that approved field updates will show.",1500],
        projectUpdatesOriginateFromField: ["Project updates originate from field staff submissions and are publ…","Project updates originate from field staff submissions and are published only after administrative approval. Map locations and sample project details below are illustrative placeholders.",1500],
        solomonIslands: ["SOLOMON ISLANDS","SOLOMON ISLANDS",160],
        southPacific: ["South Pacific","South Pacific",160],
        honiara: ["Honiara","Honiara",160],
        malaita: ["Malaita","Malaita",160],
        makira: ["Makira","Makira",160],
        illustrativeProjectLocation: ["Illustrative project location","Illustrative project location",160],
        locationsShownForPreviewOnly: ["Locations shown for preview only","Locations shown for preview only",160],
        selectedProject: ["Selected project","Selected project",160],
        chooseAMapMarker: ["Choose a map marker","Choose a map marker",160],
        projectNameLocationImageStatus: ["Project name, location, image, status, last updated date, and impac…","Project name, location, image, status, last updated date, and impact measures will appear here.",1500],
        selectHoniaraMalaitaOrMakira: ["Select Honiara, Malaita, or Makira to explore sample details.","Select Honiara, Malaita, or Makira to explore sample details.",160],
        fromTheField: ["From the field","From the field",160],
        featuredProjectsStories: ["Featured projects & stories","Featured projects & stories",160],
        exploreAllFocusAreas: ["Explore all focus areas","Explore all focus areas",160],
        theseCardsUseIllustrativeProject: ["These cards use illustrative project examples and existing site ima…","These cards use illustrative project examples and existing site imagery. Replace them with approved project records and consented photos before publication.",1500],
        educationIllustrative: ["Education · illustrative","Education · illustrative",160],
        schoolFeesAndLearningEssentials: ["School fees and learning essentials","School fees and learning essentials",160],
        educationSupportHelpsChildrenStay: ["Education support helps children stay in school with fees, uniforms…","Education support helps children stay in school with fees, uniforms, books, and supplies.",160],
        childrenKeptInSchoolThis: ["children kept in school this year","children kept in school this year",160],
        honiaraAndSurroundingCommunitiesSample: ["Honiara and surrounding communities · sample location","Honiara and surrounding communities · sample location",160],
        viewOnTheMap: ["View on the map","View on the map",160],
        cleanWaterIllustrative: ["Clean water · illustrative","Clean water · illustrative",160],
        waterAndSanitationAtHome: ["Water and sanitation at home","Water and sanitation at home",160],
        householdWashStationsCombineWater: ["Household WASH stations combine water storage, a toilet, shower, an…","Household WASH stations combine water storage, a toilet, shower, and sink.",160],
        stationsServing450People: ["stations serving 450+ people","stations serving 450+ people",160],
        malaitaProvinceSampleLocation: ["Malaita Province · sample location","Malaita Province · sample location",160],
        localLivelihoodsIllustrative: ["Local livelihoods · illustrative","Local livelihoods · illustrative",160],
        aJobFirstPathTo: ["A job-first path to opportunity","A job-first path to opportunity",160],
        afterLearningFromMicroloanPrograms: ["After learning from microloan programs, SR&C is emphasizing employm…","After learning from microloan programs, SR&C is emphasizing employment before business ownership.",1500],
        localEmployees2: ["local employees","local employees",160],
        honiaraSampleLocation: ["Honiara · sample location","Honiara · sample location",160],
        howSupportCreatesImpact: ["How support creates impact","How support creates impact",160],
        fromPartnershipToPublicUpdate: ["From partnership to public update.","From partnership to public update.",160],
        eachPublicResultShouldHave: ["Each public result should have a clear path back to the work and th…","Each public result should have a clear path back to the work and the people who reported it.",1500],
        supportersPartners: ["Supporters & partners","Supporters & partners",160],
        projectPlanning: ["Project planning","Project planning",160],
        resourceDistribution: ["Resource distribution","Resource distribution",160],
        fieldImplementation: ["Field implementation","Field implementation",160],
        fieldReportsSubmitted: ["Field reports submitted","Field reports submitted",160],
        administrativeVerification: ["Administrative verification","Administrative verification",160],
        publicImpactUpdates: ["Public impact updates","Public impact updates",160],
        transparencyDashboard: ["Transparency dashboard","Transparency dashboard",160],
        whatIsVerifiedAndVisible: ["What is verified and visible.","What is verified and visible.",160],
        programResultsBelowAreSourced: ["Program results below are sourced from SR&C program data shared in …","Program results below are sourced from SR&C program data shared in November 2026. Project workflow counters await approved records.",1500],
        activeProjects: ["Active projects","Active projects",160],
        notPublished: ["Not published","Not published",160],
        awaitingApprovedProjectRegister: ["Awaiting approved project register","Awaiting approved project register",160],
        completedProjects: ["Completed projects","Completed projects",160],
        communitiesServed: ["Communities served","Communities served",160],
        metric450: ["Metric value (450+ by default)","450+",160],
        peopleServedByWashStations: ["People served by WASH stations","People served by WASH stations",160],
        recentUpdatesPublished: ["Recent updates published","Recent updates published",160],
        updateLogNotYetAvailable: ["Update log not yet available","Update log not yet available",160],
        verifiedFieldReports: ["Verified field reports","Verified field reports",160],
        reportCountNotYetAvailable: ["Report count not yet available","Report count not yet available",160],
        leadershipGovernance: ["Leadership & governance","Leadership & governance",160],
        responsibleStewardshipGroundedLocally: ["Responsible stewardship, grounded locally.","Responsible stewardship, grounded locally.",160],
        srCDescribesALocal: ["SR&C describes a local team based in Honiara, with community needs …","SR&C describes a local team based in Honiara, with community needs identified through local Church leaders, Relief Society sisters, and ministering visits.",1500],
        publicDocumentsNotYetProvided: ["Public documents not yet provided","Public documents not yet provided",160],
        oversightInformation: ["Oversight information","Oversight information",160],
        leadershipNamesBoardStructureAudits: ["Leadership names, board structure, audits, and approved governance …","Leadership names, board structure, audits, and approved governance policies will be added here when available for publication.",1500],
        requestDocumentation: ["Request documentation","Request documentation",160],
        impactFiguresSourceSrC: ["Impact figures source: SR&C program data, November 2026. Sample pro…","Impact figures source: SR&C program data, November 2026. Sample project locations and details are illustrative pending approved, location-specific field reports.",1500],
        needMoreDetail: ["Need more detail?","Need more detail?",160],
        requestReportsOrDocumentation: ["Request reports or documentation.","Request reports or documentation.",160],
        tellUsWhatInformationWould: ["Tell us what information would help your research, partnership, or …","Tell us what information would help your research, partnership, or review. Submitting opens a prepared email in your mail app.",1500],
        name: ["Name","Name",160],
        email: ["Email","Email",160],
        organization: ["Organization","Organization",160],
        informationRequested: ["Information requested","Information requested",160],
        chooseADocumentType: ["Choose a document type","Choose a document type",160],
        annualReports: ["Annual reports","Annual reports",160],
        financialSummaries: ["Financial summaries","Financial summaries",160],
        governancePolicies: ["Governance policies","Governance policies",160],
        impactReports: ["Impact reports","Impact reports",160],
        projectInformation: ["Project information","Project information",160],
        other: ["Other","Other",160],
        message: ["Message","Message",160],
        prepareRequestEmail: ["Prepare request email","Prepare request email",160],
        srCWillNotReceive: ["SR&C will not receive this form until you send the email from your …","SR&C will not receive this form until you send the email from your mail app.",160]
    }),
    "impact-map": definePage("Impact Map", "/impact-map", "public/impact-map", {
        impactMap: ["Impact Map","Impact Map",160],
        interactiveMapContainerForThe: ["[Interactive map container for the Solomon Islands.]","[Interactive map container for the Solomon Islands.]",160],
        approvedFieldProjectsAndBusinesses: ["Approved field projects and businesses","Approved field projects and businesses",160],
        approvedListingWithGpsCoordinates: ["[Approved listing with GPS coordinates and photos.]","[Approved listing with GPS coordinates and photos.]",160]
    }),
    "universities": definePage("University Projects", "/university-projects", "public/university-projects", {
        universityProjects: ["University Projects","University Projects",160],
        openProblemBriefsForUniversity: ["[Open problem briefs for university student teams.]","[Open problem briefs for university student teams.]",160],
        applyOrAskAboutA: ["Apply or ask about a project","Apply or ask about a project",160]
    }),
    "contact": definePage("Contact", "/contact", "public/contact", {
        contactSrC: ["Contact SR&C","Contact SR&C",160],
        namedContactPeopleContactPerson: ["Named contact people: [Contact person and details.]","Named contact people: [Contact person and details.]",160],
        inquiryType: ["Inquiry type","Inquiry type",160],
        chooseOne: ["Choose one","Choose one",160],
        name: ["Name","Name",160],
        email: ["Email","Email",160],
        phone: ["Phone","Phone",160],
        organization: ["Organization","Organization",160],
        countryState: ["Country / State","Country / State",160],
        pillarsOfInterest: ["Pillars of interest","Pillars of interest",160],
        education: ["Education","Education",160],
        basicHumanNeeds: ["Basic Human Needs","Basic Human Needs",160],
        jobCreation: ["Job Creation","Job Creation",160],
        supportTypes: ["Support types","Support types",160],
        givingRange: ["Giving range","Giving range",160],
        universityProgram: ["University program","University program",160],
        message: ["Message","Message",160],
        signMeUpForUpdates: ["Sign me up for updates","Sign me up for updates",160],
        srCMayContactMe: ["SR&C may contact me","SR&C may contact me",160],
        sendInquiry: ["Send inquiry","Send inquiry",160]
    }),
    "privacy": definePage("Privacy Policy", "/privacy", "public/privacy", {
        privacyPolicy: ["Privacy Policy","Privacy Policy",160],
        srCSPublishedPrivacy: ["[SR&C's published privacy policy will appear here.]","[SR&C's published privacy policy will appear here.]",160]
    }),
    "work-pillar": definePage("Focus area page copy", "/our-work/education", "public/work-pillar", {
        pillarGoalsGoalsForThis: ["Pillar goals: [Goals for this focus area.]","Pillar goals: [Goals for this focus area.]",160],
        projects: ["Projects","Projects",160],
        projectDescriptions: ["[Project descriptions.]","[Project descriptions.]",160],
        photos: ["Photos","Photos",160],
        projectPhotos: ["[Project photos.]","[Project photos.]",160],
        successStories: ["Success stories","Success stories",160],
        communityStories: ["[Community stories.]","[Community stories.]",160],
        results: ["Results","Results",160],
        calculatedResults: ["[Calculated results.]","[Calculated results.]",160]
    }),
    "business-detail": definePage("Business profile page copy", "/our-businesses/sample-business", "public/business-detail", {
        businessDescriptionDescription: ["Business description: [Description.]","Business description: [Description.]",160],
        localEmployeesNumber: ["Local employees: [Number]","Local employees: [Number]",160],
        startedDate: ["Started: [Date]","Started: [Date]",160],
        progressTowardSelfSustainingProgress: ["Progress toward self-sustaining: [Progress update]","Progress toward self-sustaining: [Progress update]",160]
    }),
};

const versions = (db, key) => db("about_content_versions").where("page_key", key);
const latest = (db, key) => versions(db, key).orderBy("version_id", "desc").first();
const pillars = ["education", "basic-human-needs", "job-creation"];
const inquiryTypes = ["donor", "funder", "university", "business", "volunteer", "other"];
const pageLocals = { pillars, inquiryTypes, selectedType: "" };

async function publishedContent(db, key) {
        const page = pages[key];
        let published;
        if (db) {
            try {
                published = await versions(db, key).where("action", "published").orderBy("version_id", "desc").first();
            } catch (error) {
                if (error.code === "42703" && key === "about") {
                    published = await db("about_content_versions").where("action", "published").orderBy("version_id", "desc").first();
                } else if (!["42P01", "42703", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "28P01"].includes(error.code) &&
                    !/client password must be a string/i.test(error.message || "")) {
                    throw error;
                }
            }
        }
        return { ...page.defaults, ...published?.content };
}

function renderPublic(key, locals = {}) {
    return async (req, res) => {
        const db = req.app.locals.db;
        const [content, chrome] = await Promise.all([publishedContent(db, key), publishedContent(db, "navigation")]);
        const page = pages[key];
        res.render(page.view, { ...pageLocals, title: page.title, ...locals, content, chrome, preview: false });
    };
}

module.exports = { pages, versions, latest, renderPublic, pageLocals, publishedContent };
