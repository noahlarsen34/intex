const { photoUrls } = require("./contentPhotos");
const businessProfiles = require("./businessProfiles");

const businessCopyFields = Object.fromEntries(Object.values(businessProfiles).flatMap(profile => [
    [profile.slug + "-summary", [profile.name + " — introduction", profile.summary, 1500]],
    [profile.slug + "-description", [profile.name + " — details paragraph", profile.description, 1500]],
    [profile.slug + "-progress", [profile.name + " — progress (one item per line)", profile.progress.join("\n"), 1500]],
    [profile.slug + "-gallery", [profile.name + " — gallery introduction", profile.imageLabel, 1500]]
]));

const fields = {
    foundersAlt: ["Founders photo description", "Corey and Janis Lindley with community members beside a donated water tank", 240],
    heading: ["Page heading", "About Solomon Rise & Care", 120],
    mission: ["Mission", "Solomon Rise & Care Association serves vulnerable families and communities through education, safe housing, clean water, and humanitarian aid. During emergencies, it works with local Church leaders and charitable donors to identify urgent needs. Its work is guided by humility and a commitment to sustainable change, one family at a time.", 1500],
    visionHeading: ["Vision heading", "Our vision", 120],
    vision: ["Vision", "To uplift families in the Solomon Islands by bridging the gap between need and opportunity, empowering lives of dignity, faith, and self-reliance.", 500],
    valuesHeading: ["Core values heading", "The values behind the work", 160],
    valueFaith: ["Core value: faith in action", "Service grounded in gospel principles.", 300],
    valueCompassion: ["Core value: compassion", "Listen with empathy and act with respect.", 300],
    valueIntegrity: ["Core value: integrity", "Honesty and accountability guide decisions.", 300],
    valueSelfReliance: ["Core value: self-reliance", "Build capacity for families to sustain their own progress.", 300],
    valueFamily: ["Core value: family-centered support", "Strong families are the foundation of strong communities.", 300],
    beneficiariesHeading: ["Partners heading", "Partners and community guidance", 160, "Who we serve and how support is guided"],
    localNeedsAndDecisions: ["Local needs and decisions", "SR&C describes its work as guided by local relationships and charitable support. Needs are identified through local Church leaders, Relief Society sisters, and ministering assignments, with decisions guided by a committee in consultation with donors and partners.", 1500, "Needs are identified through local Church leaders, Relief Society sisters, and ministering assignments. A committee guides decisions in consultation with donors and partners."],
    history: ["History", "Corey and Janis Lindley spent 18 months serving a mission in the Solomon Islands for The Church of Jesus Christ of Latter-day Saints. Living there helped them see interconnected humanitarian needs and the importance of responding with local knowledge and care.", 1500, "A couple serving a mission in the Solomon Islands founded SR&C in 2025. Today, a local team based in Honiara carries out its work, with about 115 employees."],
    registrationReference: ["Registration reference", "CT 134 of 2026", 300, "Company profile reference: CT 134 of 2026 under the Charitable Trust Act."],
    education: ["Education", "Tuition support helps children from nursery through Form 7 stay in school. Uniforms, books, and other essentials are directed to families in genuine need. The program also includes student mentoring and access to higher or vocational training where possible.", 1000],
    needs: ["Basic human needs", "We provide water tanks and washing sinks, promote hygiene and sanitation, and help vulnerable families repair or reinforce homes against natural disasters.", 1000],
    jobs: ["Job creation", "We start small businesses and engage active Church members in project work, building livelihood and practical job skills before members choose whether to start a business of their own.", 1000],
    invitation: ["Get involved", "Interested in supporting a project or partnering with SR&C?", 500],
    eyebrow: ["About location and founding", "Solomon Islands · Founded in 2025", 160],
    pillarsHeading: ["Pillars section heading", "What we do", 160],
    educationHeading: ["Education card heading", "Education", 160],
    needsHeading: ["Basic human needs card heading", "Basic human needs", 160],
    jobsHeading: ["Job creation card heading", "Job creation", 160],
    invitationHeading: ["Get involved heading", "Get involved", 160],
    contactLabel: ["Contact button label", "Contact SR&C", 160],
    waterfrontPhotoAlt: ["Hero photo description", "A coastal village viewed from across the water in the Solomon Islands", 160],
    storyHeading: ["Story heading", "Built from service, shaped with local communities", 160],
    founding: ["Founding", "With support from Solomon Islander citizens, they founded Solomon Rise & Care Association in 2025. The Lindley family continues to fund the work, while a local team in Honiara helps deliver programs and identify needs with community leaders.", 1500],
    leadershipHeading: ["Leadership heading", "Meet the founders", 160],
    leadershipIntro: ["Leadership intro", "SR&C was founded by Corey and Janis Lindley alongside Solomon Islander citizens.", 1500],
    founderNames: ["Founder names", "Corey and Janis Lindley", 160],
    coreyBiography: ["Corey biography", "Corey has held senior finance and executive roles at Nu Skin Enterprises, where he served as chief financial officer, and doTERRA International, where he served as chief financial officer and chief executive officer.", 1500],
    janisBiography: ["Janis biography", "Janis has founded and supported charitable work, including Bridle Up Hope Mapleton, an equine-assisted nonprofit that combines connection with horses and personal development principles for girls and women.", 1500],
    foundersSummary: ["Founders summary", "Together, the Lindleys bring charitable support and a long-term commitment to dignity and self-reliance for families in the Solomon Islands.", 1500]
};
// Handles define page.
function definePage(title, url, view, fields) {
    const defaults = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value[1]]));
    return { title, url, view, fields, defaults };
}

const pages = {
    navigation: definePage("Shared navigation and footer", "/", "public/home", {
        brand: ["Site name", "Solomon Rise & Care", 80],
        about: ["About", "About us", 160, "About"],
        work: ["Our Work link", "Our Work", 40],
        map: ["Map", "Impact Map", 160],
        businesses: ["Businesses", "Businesses Created", 160, "Businesses"],
        universities: ["Universities", "University Projects", 160, "Universities"],
        involvement: ["Involvement", "Get Involved", 160, "Get involved"],
        menu: ["Mobile menu button", "Menu", 40],
        contact: ["Contact","Contact",160],
        impact: ["Impact", "Accountability", 160],
        legalName: ["Full organization name", "Solomon Rise & Care Association", 100],
        story: ["Story", "Our Story", 160],
        projects: ["Projects", "Projects", 160]
    }),
    about: definePage("About", "/about", "public/about", fields),
    "home": definePage("Home", "/", "public/home", {
        heroAlt: ["Hero photo description", "A waterfront village with homes, a wooden pier, and lagoon water", 240],
        visionAlt: ["Vision photo description", "Community members and children gathered outside a village home", 240],
        missionLeftAlt: ["Mission left photo description", "School children and community members gathered outside a school", 240],
        missionRightAlt: ["Mission right photo description", "A mother carrying her child across a village footbridge", 240],
        valuesAlt: ["Values photo description", "Children climbing a tree together in a village", 240],
        educationAlt: ["Education photo description", "Students and visitors gathered in a Solomon Islands classroom", 240],
        waterAlt: ["Water photo description", "A water tank project in the Solomon Islands", 240],
        businessAlt: ["Business photo description", "Adults taking part in a small business class", 240],
        invitationAlt: ["Invitation photo description", "A canoe on the water in the Solomon Islands", 240],
        skipToContent: ["Skip to content","Skip to content",160],
        solomonRiseCare: ["Solomon Rise & Care","Solomon Rise & Care",160],
        heroHeading: ["Rising Together, Caring Forever","Rising Together, Caring Forever",160],
        missionHeading: ["Vision statement", "Uplift families in the Solomon Islands by bridging the gap between need and opportunity, with dignity, faith and self-reliance.", 1500],
        heroIntro: ["Mission tab introduction", "Solomon Rise and Care exists to serve vulnerable families and communities through:", 1500],
        educationalSupport: ["Educational support","Educational support",160],
        fromNurseryToForm7: ["Education description", "from nursery to Form 7, ensuring every child has the chance to learn and grow.", 160],
        housingRepairAndImprovement: ["Housing repair and improvement","Housing repair and improvement",160],
        transformingSheltersIntoSafeAnd: ["Housing description", "transforming shelters into safe and dignified homes.", 160, ", transforming shelters into safe and dignified homes."],
        cleanWaterInitiatives: ["Clean water initiatives","Clean water initiatives",160],
        providingTanksSinksAndSanitation: ["Water initiative description", "providing tanks, sinks, and sanitation facilities for healthier living.", 160, ", providing tanks, sinks, and sanitation facilities for healthier living."],
        humanitarianAid: ["Humanitarian aid","Humanitarian aid",160],
        extendingAssistanceInPartnershipWith: ["Humanitarian aid description", "extending assistance in partnership with The Church of Jesus Christ of Latter-day Saints and charitable donors.", 1500, ", extending assistance in partnership with The Church of Jesus Christ of Latter-day Saints and charitable donors."],
        mission: ["Mission", "Our mission is guided by gospel principles, humility, and a commitment to sustainable change, one family at a time.", 1500],
        faithValue: ["Values tab: Faith in Action", "Every effort is rooted in gospel-centered service.", 500, "Every effort is rooted in gospel-centred service."],
        compassionValue: ["Values tab: Compassion", "We listen with empathy and act with respect.", 500],
        integrityValue: ["Values tab: Integrity", "Honesty and accountability guide all decisions.", 500],
        selfRelianceValue: ["Values tab: Self-Reliance", "We build capacity for families to sustain their own progress.", 500],
        familyValue: ["Values tab: Family-Centred Support", "Strong families are the foundation of strong communities.", 500],
        ourImpactSoFar: ["Our impact so far", "Our impact", 160],
        metric105: ["Metric value (105 by default)","105",160],
        washStationsBuiltWaterToilets: ["WASH stations built: water, toilets, showers and sinks for 450+ people","WASH stations built: water, toilets, showers and sinks for 450+ people",160],
        metric977: ["Metric value (977 by default)","977",160],
        childrenKeptInSchoolThrough: ["Children kept in school through school fees","Children kept in school through school fees",160],
        metric65: ["Food support count","65",24],
        widowsAndSingleMothersReceiving: ["Widows and single mothers receiving food support","Widows and single mothers receiving food support",160],
        metric600: ["Microloan count","600+",24],
        microloansProvidedToStartSmall: ["Microloans provided to start small businesses","Microloans provided to start small businesses",160],
        seeEveryProject: ["See every project →","See every project →",160],
        threePillars: ["Success stories label", "Success Stories", 160],
        whatWeBuildTogether: ["What we build together","What we build together",160],
        storyViewAllProjects: ["View all projects","View all projects",160],
        storyEducationCategory: ["Education","Education",160],
        storyNeedsCategory: ["Essential needs","Essential needs",160],
        storyBusinessCategory: ["Local livelihoods","Local livelihoods",160],
        cleanWaterShelter: ["Clean water & shelter","Clean water & shelter",160],
        needs: ["Supporting essential needs and community wellbeing.","Supporting essential needs and community wellbeing.",160],
        education: ["Education","Education",160],
        education2: ["Supporting learning and opportunity for communities.","Supporting learning and opportunity for communities.",160],
        jobCreation: ["Job creation","Job creation",160],
        livelihoods: ["Encouraging local enterprise and economic opportunity.","Encouraging local enterprise and economic opportunity.",160],
        workingTogetherForCommunityWellbeing: ["Invitation heading", "Find your place in the story", 160],
        findYourPlaceInThe: ["Pillars heading", "Three Pillars", 160],
        exploreProjects: ["Explore University Projects","Explore University Projects",160],
        localBusinesses: ["Local businesses","Local businesses",160],
        meetTheBusinessesConnectedWith: ["Meet the businesses connected with SR&C’s work.","Meet the businesses connected with SR&C’s work.",160],
        exploreBusinesses: ["Explore Businesses","Explore Businesses",160],
        contactUs: ["Contact us", "Contact Us", 160, "Contact us →"],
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
        organizationEmail: ["Organization email","solomonriseandcare@gmail.com",160],
        officePhoneOne: ["Office phone 1","+677 715 0132",40],
        officePhoneTwo: ["Office phone 2","+677 756 6868",40],
        sendUsAMessage: ["Send us a message →","Send us a message →",160],
        universityProjects: ["University Projects","University Projects",160],
        privacyPolicy: ["Privacy Policy","Privacy Policy",160],
        staffSignIn: ["Staff sign in","Staff sign in",160],
        fieldApp: ["Field app","Field app",160],
        solomonRiseCareAssociation: ["Solomon Rise & Care Association","Solomon Rise & Care Association",160],
        educationStoryTitle: ["Education story title", "A welcoming place to learn and grow", 160],
        educationStorySummary: ["Education story summary", "Classrooms grow stronger when families, educators, and partners support local students together.", 1500],
        waterStoryTitle: ["Water story title", "Clean water within closer reach", 160],
        waterStorySummary: ["Water story summary", "Community water projects bring clean, dependable water closer to home.", 1500],
        businessStoryTitle: ["Business story title", "Skills that help local ideas grow", 160],
        businessStorySummary: ["Business story summary", "Practical training helps people build skills, grow local ideas, and create livelihood opportunities.", 1500]
    }),
    "work-index": definePage("Our Work", "/our-work", "public/work-index", {
        noProjectsMessage: ["No Projects Message", "No projects to show here yet.", 1500],
        waterAlt: ["Water photo description", "A water tank at a community installation", 240],
        educationAlt: ["Education photo description", "Students and adults gathered in a classroom", 240],
        businessAlt: ["Business photo description", "Participants gathered for a small business class", 240],
        heading: ["Page heading", "Our Work", 120],
        intro: ["Introduction", "Explore SR&C's work across three focus areas.", 1500],
        eyebrow: ["Intro label", "Solomon Islands", 80],
        needsHeading: ["Water and shelter heading", "Clean water & shelter", 120],
        needsIntro: ["Water and shelter overview", "SR&C helps families meet basic needs with clean water, sanitation, and safer homes.", 1500],
        needsDetail: ["Water and shelter details", "Water tanks, sinks, toilets, and showers improve daily access to water and sanitation. Home repairs help families make their existing shelters safer.", 1500],
        educationHeading: ["Education heading", "Education", 120],
        educationIntro: ["Education overview", "School fees and supplies can make the difference between staying in class and leaving school early.", 1500],
        educationDetail: ["Education details", "SR&C supports learners from nursery through Form 7. Help with fees, uniforms, books, and supplies gives families more room to keep their children in school.", 1500],
        jobsHeading: ["Job creation heading", "Job creation", 120],
        jobsIntro: ["Job creation overview", "SR&C starts small businesses that hire community members and help them build practical experience.", 1500],
        jobsDetail: ["Job creation details", "Employees build skills through day-to-day work. That experience can help them earn a living and, if they choose, start businesses of their own.", 1500],
        businessesLink: ["Business profiles link", "Explore local businesses", 80],
        contactHeading: ["Closing heading", "Get involved", 120],
        contactText: ["Closing message", "Find out how to support a project or partner with SR&C.", 500],
        contactLink: ["Contact button", "Contact SR&C", 80]
    }),
    "businesses-index": definePage("Our Businesses", "/our-businesses", "public/businesses-index", {
        directoryIntro: ["Directory Intro", "Two pilot concepts are being planned. Project-level hiring and operating results will be added as they are confirmed.", 1500],
        collaborationIntro: ["Collaboration Intro", "The HER Project concept with World Vision is a possible partnership, separate from SR&C’s two pilot businesses. It is not confirmed as an active project.", 1500],
        heroAlt: ["Hero photo description", "A market vendor with fresh produce", 240],
        heading: ["Page heading", "Work that builds skills and self-reliance", 120],
        intro: ["Introduction", "SR&C’s job-creation pillar develops local businesses that provide meaningful work and practical experience. Employees can build skills to become self-reliant and, if they choose, start businesses of their own.", 1500],
        businessProfilePlaceholder: ["Project photo placeholder", "Project photos coming soon", 160, "[Business profile placeholder]"],
        purposeHeading: ["Purpose heading", "Work that opens a next step.", 160],
        purposeIntro: ["Purpose intro", "Each pilot is designed to create jobs and hands-on learning before business ownership, so members can build experience and choose their own path forward.", 1500],
        directoryHeading: ["Directory heading", "Businesses in development", 160]
    }),
    "get-involved": definePage("Get Involved", "/get-involved", "public/get-involved", {
        heading: ["Heading", "Start a conversation with SR&C.", 160, "Get Involved"],
        donors: ["Donors", "Donors & funders", 160, "Donors"],
        universities: ["Universities","Universities",160],
        businesses: ["Businesses","Businesses",160],
        contactSrcaAboutGiving: ["Donor inquiry link", "Donor Inquiry", 160, "Contact SR&C about giving"],
        discussAUniversityPartnership: ["Discuss auniversity partnership", "University Inquiry", 160, "Discuss a university partnership"],
        discussABusinessPartnership: ["Discuss abusiness partnership", "Business Inquiry", 160, "Discuss a business partnership"],
        eyebrow: ["Eyebrow", "Get involved", 160],
        intro: ["Intro", "We welcome thoughtful partnerships that support education, essential needs, and local livelihoods across the Solomon Islands.", 1500],
        optionsLabel: ["Options label", "Ways to connect", 160],
        optionsHeading: ["Options heading", "Tell us what brings you here.", 160],
        optionsIntro: ["Options intro", "Choose a starting point and we will direct your inquiry to the right conversation.", 1500],
        donorsIntro: ["Donors intro", "Discuss supporting current work and building long-term community impact.", 1500],
        universitiesIntro: ["Universities intro", "Explore student projects, research, and practical collaboration with SR&C.", 1500],
        businessesIntro: ["Businesses intro", "Connect on local enterprise, employment, and business partnerships.", 1500],
        contactEyebrow: ["Contact eyebrow", "Not sure where to begin?", 160],
        contactHeading: ["Contact heading", "Share your idea with us.", 160],
        contactLink: ["Contact link", "Make a general inquiry", 160]
    }),
    "impact": definePage("Accountability", "/accountability", "public/accountability", {
        dashboardIntro: ["Dashboard Intro", "Totals below use approved field reports for projects that an administrator has published. People served is a reported total across entries and may include repeat counts.", 1500],
        educationAlt: ["Education photo description", "Students gathered in a classroom", 240],
        waterAlt: ["Water photo description", "A household water tank installation", 240],
        businessAlt: ["Business photo description", "Community members participating in a business class", 240],
        impactAccountability: ["Hero label", "Accountability", 160, "Impact & accountability"],
        clearWorkAccountableResults: ["Clear work. Accountable results.","Clear work. Accountable results.",160],
        publicProjectInformationIsPublished: ["Hero introduction", "See how project reports are submitted and reviewed, what information is currently available, and how to request supporting documents.", 1500, "Public project information is published from field reports after administrative review and approval."],
        metric977: ["Metric value (977 by default)","977",160],
        metric105: ["Metric value (105 by default)","105",160],
        metric110: ["Metric value (110 by default)","110",160],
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
        transparencyDashboard: ["Transparency dashboard","Transparency dashboard",160],
        whatIsVerifiedAndVisible: ["What is verified and visible.","What is verified and visible.",160],
        leadershipGovernance: ["Leadership & governance","Leadership & governance",160],
        responsibleStewardshipGroundedLocally: ["Responsible stewardship, grounded locally.","Responsible stewardship, grounded locally.",160],
        srCDescribesALocal: ["Local needs assessment and decision process","The company profile says needs are identified through local Church leaders, Relief Society sisters, and ministering assignments. A committee guides decisions in consultation with donors and partners.",1500],
        publicDocumentsNotYetProvided: ["Public documents not yet provided","Public documents not yet provided",160],
        financialOversightHeading: ["Financial oversight heading","Financial reporting & oversight",160],
        financialOversightSummary: ["Financial oversight summary","SR&C's company profile reports cash-based accounting, monthly reports to donors and authorities, and review and approval of all expenditures. It identifies charitable contributions as the primary funding source, with other donors and potential Church grants also noted.",1500],
        leadershipNamesBoardStructureAudits: ["Public documentation status","Annual reports, audits, leadership records, and approved governance policies have not been provided here for public download.",1500],
        requestDocumentation: ["Request documentation","Request documentation",160],
        impactFiguresSourceSrC: ["Impact figures source: SR&C program data, November 2026. Sample pro…","Impact figures source: SR&C program data, November 2026. Sample project locations and details are illustrative pending approved, location-specific field reports.",1500],
        needMoreDetail: ["Need more detail?","Need more detail?",160],
        requestReportsOrDocumentation: ["Request reports or documentation.","Request reports or documentation.",160],
        tellUsWhatInformationWould: ["Document request introduction", "Request legal, financial, governance, impact, or project documents. Your request will be sent to our team for review.", 1500, "Tell us what information would help your research, partnership, or review. Submitting opens a prepared email in your mail app."],
        name: ["Name","Name",160],
        email: ["Email","Email",160],
        organization: ["Organization","Organization",160],
        informationRequested: ["Information requested","Information requested",160],
        chooseADocumentType: ["Choose a document type","Choose a document type",160],
        annualReports: ["Document option: Annual reports", "Annual reports", 160],
        financialSummaries: ["Document option: Financial summaries", "Financial summaries", 160],
        auditRecords: ["Document option: Audit records", "Audit records", 160],
        registrationDocuments: ["Document option: Charitable registration documents", "Charitable registration documents", 160],
        governingDocuments: ["Document option: Constitution and governing documents", "Constitution and governing documents", 160],
        governancePolicies: ["Document option: Governance policies", "Governance policies", 160],
        impactReports: ["Document option: Impact reports", "Impact reports", 160],
        projectInformation: ["Document option: Project information", "Project information", 160],
        other: ["Other","Other",160],
        message: ["Message","Message",160],
        prepareRequestEmail: ["Submit request button", "Submit request", 160, "Prepare request email"],
        srCWillNotReceive: ["Request privacy note", "Your contact details and request will be available to authorized staff.", 160, "SR&C will not receive this form until you send the email from your mail app."]
    }),
    "impact-map": definePage("Impact Map", "/projects-map", "public/impact-map", {
        impactMap: ["Impact Map","Impact Map",160],
        interactiveMapContainerForThe: ["Impact map introduction","Explore approved project locations across the Solomon Islands. Select a marker or project to view published details.",500],
        approvedFieldProjectsAndBusinesses: ["Impact map heading","Explore published projects and businesses",160],
        approvedListingWithGpsCoordinates: ["Map review note","Project locations and details are shown after publication and administrative review.",500]
    }),
    "universities": definePage("University Projects", "/university-projects", "public/university-projects", {
        applyStepBody: ["Apply Step Body", "Choose an open challenge. Include your faculty sponsor, team capabilities, proposed scope, deliverables, timeline, and estimated budget in your inquiry.", 1500],
        reviewStepBody: ["Review Step Body", "Reviewers assess community alignment and benefit, feasibility, team capacity, clear deliverables, and value for the proposed budget. Selected teams agree on scope and milestones before work begins.", 1500],
        reportStepBody: ["Report Step Body", "Teams submit progress and spending updates at each agreed milestone. SR&C reviews the report and deliverables before deciding whether to release the next approved funding installment.", 1500],
        collaborationBody: ["Collaboration Body", "Use the inquiry form to introduce your team, faculty sponsor, proposed scope, deliverables, and timeline. SR&C will follow up to discuss fit and possible next steps. Any partnership or funding arrangements are discussed directly with SR&C; this website does not process grants or payments.", 1500],
        partnershipBody: ["Partnership Body", "Have a faculty-led idea or student club project in grant writing, GIS mapping, marketing, or another area? Tell us what your team could contribute.", 1500],
        heroAlt: ["Hero photo description", "A teacher and students in a classroom", 240],
        heroIntro: ["Hero introduction", "SR&C’s team in the Solomon Islands has identified practical challenges it needs more time or specialist support to tackle. A class or student team can help.", 1500],
        universityProjects: ["University Projects","University Projects",160],
        openProblemBriefsForUniversity: ["Briefs heading", "Open problem briefs", 160, "[Open problem briefs for university student teams.]"],
        applyOrAskAboutA: ["Brief application link", "Apply for This Brief", 160, "Apply or ask about a project"],
        stepsHeading: ["Steps heading", "How to join us", 160, "From brief to accountable impact"],
        collaborationHeading: ["Collaboration heading", "Discussing a collaboration", 160],
        partnershipHeading: ["Partnership heading", "Propose a university partnership", 160]
    }),
    "contact": definePage("Inquiry form", "/get-involved?type=donor&step=form", "public/contact", {
        chooserIntro: ["Chooser Intro", "Choose the option that best describes you. We’ll use it to show the most relevant inquiry form.", 1500],
        chooserInstructions: ["Chooser Instructions", "Select your inquiry type to continue to the matching form.", 1500],
        detailsInstructions: ["Details Instructions", "Fields marked with an asterisk are required.", 1500],
        interestInstructions: ["Interest Instructions", "Select all areas you’d like to discuss.", 1500],
        supportInstructions: ["Support Instructions", "Select all types of support you’re interested in.", 1500],
        inquiryType: ["Inquiry type", "I am a...", 160, "Inquiry type"],
        chooseOne: ["Choose one", "Choose your inquiry type", 160, "Choose one"],
        name: ["Name", "First name", 160, "Name"],
        email: ["Email","Email",160],
        phone: ["Phone","Phone",160],
        organization: ["Organization","Organization",160],
        countryState: ["Country label", "Country", 160, "Country / State"],
        pillarsOfInterest: ["Pillars of interest","Pillars of interest",160],
        education: ["Education","Education",160],
        basicHumanNeeds: ["Basic human needs", "Basic human needs", 160, "Basic Human Needs"],
        jobCreation: ["Job creation", "Job creation", 160, "Job Creation"],
        supportTypes: ["Support types", "Type of support", 160, "Support types"],
        givingRange: ["Giving range","Giving range",160],
        universityProgram: ["University program", "Program", 160, "University program"],
        message: ["Message","Message",160],
        signMeUpForUpdates: ["Sign me up for updates", "Send me occasional updates about SR&C’s work.", 160, "Sign me up for updates"],
        srCMayContactMe: ["Contact permission", "SR&C may contact me about this inquiry.", 160, "SR&C may contact me"],
        sendInquiry: ["Send inquiry", "Submit inquiry", 160, "Send inquiry"],
        lastName: ["Last name", "Last name", 160],
        region: ["Region", "State / province / region", 160],
        intro: ["Intro", "This form is tailored to your selected inquiry type. Required fields are marked with an asterisk.", 1500],
        detailsHeading: ["Details heading", "Tell us what you have in mind.", 160]
    }),
    "privacy": definePage("Privacy Policy", "/privacy", "public/privacy", {
        consentNotice: ["Consent Notice", "By using the website, you acknowledge the practices described in this policy. Where we ask for consent, such as for optional updates or photographs, we will use the information as described here and in the consent request.", 1500],
        interpretationBody: ["Interpretation Body", "Words with an initial capital letter have the meanings below. These meanings apply whether the words appear in singular or plural form.", 1500],
        definitionsIntro: ["Definitions Intro", "For the purposes of this Privacy Policy:", 1500],
        inquiryUse: ["Inquiry Use", "We use inquiry information to respond, assess and route requests, maintain our relationship records, and send updates only when you opt in. Selected inquiry form choices may be reviewed with automated assistance to suggest a category, priority, spam status, or staff assignment. Staff review the inquiry and can correct those suggestions; automated suggestions do not replace human review.", 1500],
        fieldReportUse: ["Field Report Use", "We use field reports and photographs to document and review project activity, prepare internal summaries and reports, and support the work described on this site. We use account and technical information to operate, secure, and maintain the website.", 1500],
        serviceProviderUse: ["Service Provider Use", "We use service providers to host the application and database, store submitted photographs, deliver email, and provide map or automated inquiry-classification features. Information is shared with them only as needed to provide those services. For example, selected form choices may be sent to Google’s Gemini service for classification when that feature is configured. Contact details and free-text messages are omitted from this request. Pages that display Google Maps may cause your browser to connect to Google. These providers may process information under their own terms and privacy policies.", 1500],
        informationSharing: ["Information Sharing", "We do not sell personal information. We may disclose information when required by law, to protect people or the service, or as part of a reorganization or transfer of operations. Information may also be shared with SR&C staff and authorized reviewers who need it for the purposes described above.", 1500],
        retentionBody: ["Retention Body", "We keep information for as long as needed to respond to inquiries, document and review our work, meet legal or operational requirements, and maintain security. Retention periods can vary by record type. We use access controls and other safeguards appropriate to the information, but no website or storage system can be guaranteed completely secure.", 1500],
        cookiesBody: ["Cookies Body", "The staff area uses a session cookie for authentication. The field reporting tool uses browser storage to keep drafts available on the device, including while offline. Clearing browser data or removing a draft may delete locally saved content before it is submitted. Embedded third-party features, such as maps, may use their own technologies subject to the provider’s policies.", 1500],
        childrenBody: ["Children Body", "This site is intended for organizational, project, and professional use and is not designed to collect information directly from children. Please do not submit children’s personal information or photographs unless you are authorized to do so and have obtained any required permissions.", 1500],
        privacyPolicy: ["Privacy policy", "SR&C Privacy Policy", 160, "Privacy Policy"],
        srCSPublishedPrivacy: ["Policy introduction", "This Privacy Policy describes how SR&C collects, uses, and shares information when you use this website, submit an inquiry, or use the staff field reporting tools. It also explains the choices available to you regarding your information.", 1500, "[SR&C's published privacy policy will appear here.]"]
    }),
    "business-detail": definePage("Business profile page copy", "/our-businesses/cafe-and-shave-ice", "public/business-detail", {
        ...businessCopyFields,
        figuresNote: ["Figures note", "Project-specific figures will be published when they are confirmed.", 500],
        backLink: ["Back link", "All businesses and pilots", 160],
        detailsHeading: ["Details heading", "Building work experience and opportunity.", 160],
        progressHeading: ["Progress heading", "Progress so far", 160],
        galleryHeading: ["Gallery heading", "The work as it develops", 160]
    }),
};
// Handles versions.
const versions = (db, key) => db("about_content_versions").where("page_key", key);
// Handles latest.
const latest = (db, key) => versions(db, key).orderBy("version_id", "desc").first();
const pillars = ["education", "basic-human-needs", "job-creation"];
const inquiryTypes = ["donor", "funder", "university", "business", "volunteer", "other"];
const pageLocals = {
    galleryImages: [],
    pillars,
    inquiryTypes,
    selectedType: "",
    showForm: false,
    sourcePage: "/contact",
    submitted: false,
    formError: "",
    footerContent: pages.home.defaults,
    universityHeroIntro: pages.universities.defaults.heroIntro,
};

// Historical versions include the old form's defaults along with staff edits.
// When the redesign changed a default, keep custom copy and use the current
// wording for the original default saved by the previous editor.
function versionContent(page, saved = {}) {
    const content = { ...page.defaults, ...saved };
    for (const [key, [, current, , former]] of Object.entries(page.fields)) {
        if (!saved.layoutVersion && former !== undefined && saved[key] === former) content[key] = current;
    }
    return content;
}

async function publishedContent(db, key) {
        const page = pages[key];
        let published;
        if (db) {
            try {
                published = await versions(db, key).where("action", "published").orderBy("version_id", "desc").first();
            } catch (error) {
                if (error.code === "42703" && key === "about") {
                    published = await db("about_content_versions").where("action", "published").orderBy("version_id", "desc").first();
                } else if (!["42P01", "42703", "ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "EAI_AGAIN", "ETIMEDOUT", "28P01"].includes(error.code) &&
                    !/client password must be a string/i.test(error.message || "")) {
                    throw error;
                }
            }
        }
        const content = versionContent(page, published?.content);
        return Object.fromEntries(Object.entries(content).map(([field, value]) => [
            field, typeof value === "string" ? value.replaceAll("SRCA", "SR&C") : value
        ]));
}
// Renders public.
function renderPublic(key, locals = {}) {
    return async (req, res) => {
        const db = req.app.locals.db;
        const draft = res.locals.contentPreview;
        const load = pageKey => draft?.key === pageKey ? draft.content : publishedContent(db, pageKey);
        const [content, chrome, footer] = await Promise.all([
            load(key), load("navigation"), key === "home" ? null : load("home")
        ]);
        const page = pages[key];
        res.render(page.view, {
            ...pageLocals, title: page.title, ...locals, content, chrome, footerContent: footer || content,
            photos: photoUrls(key, content, draft?.key === key),
            preview: Boolean(draft), editorUrl: draft?.editorUrl,
            currentPath: draft ? page.url.split("?")[0] : req.path
        });
    };
}

module.exports = { versionContent, pages, versions, latest, renderPublic, pageLocals, publishedContent };
