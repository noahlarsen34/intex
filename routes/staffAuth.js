const { createHash, randomBytes } = require("node:crypto");
const { CognitoJwtVerifier } = require("aws-jwt-verify");

const workspaces = new Map([
    ["Admin", "/admin"], ["Editor", "/admin"], ["Viewer", "/admin"],
    ["Field Worker", "/field"]
]);
// Checks whether both workspaces.
const hasBothWorkspaces = user => user.role_name === "Admin" && user.additional_field_access;

const LOGIN_WINDOW_MS = 10 * 60 * 1000;
// Reads config.
function readConfig() {
    const poolId = process.env.COGNITO_USER_POOL_ID;
    const clientId = process.env.COGNITO_CLIENT_ID;
    const clientSecret = process.env.COGNITO_CLIENT_SECRET;
    const domain = process.env.COGNITO_DOMAIN;
    const redirectUri = process.env.COGNITO_REDIRECT_URI;
    const logoutUri = process.env.COGNITO_LOGOUT_URI;
    if (![poolId, clientId, clientSecret, domain, redirectUri, logoutUri].some(Boolean)) return null;

    const region = poolId?.match(/^([a-z0-9-]+)_\w+$/)?.[1];
    const origin = new URL(domain);
    if (!region || !/^[a-z0-9]+$/i.test(clientId || "") || !clientSecret ||
        origin.protocol !== "https:" || origin.href !== origin.origin + "/" ||
        !origin.hostname.endsWith(`.auth.${region}.amazoncognito.com`) || origin.port) {
        throw new Error("Check the Cognito user pool, app client and AWS-hosted domain settings.");
    }
    const callback = new URL(redirectUri);
    const logout = new URL(logoutUri);
    const localHttp = process.env.NODE_ENV !== "production" &&
        callback.protocol === "http:" && callback.hostname === "localhost";
    if ((callback.protocol !== "https:" && !localHttp) || callback.origin !== logout.origin ||
        callback.pathname !== "/auth/callback" || logout.pathname !== "/login" ||
        [callback, logout].some(url => url.search || url.hash || url.username || url.password)) {
        throw new Error("Check the Cognito callback and logout URLs.");
    }
    return { poolId, clientId, clientSecret, origin: origin.origin, redirectUri, logoutUri };
}
// Handles session action.
function sessionAction(session, action) {
    return new Promise((resolve, reject) => session[action](error => error ? reject(error) : resolve()));
}
// Configures staff auth.
function configureStaffAuth(app, db, cookieName) {
    const config = readConfig();
    const verifier = config && CognitoJwtVerifier.create({
        userPoolId: config.poolId, clientId: config.clientId, tokenUse: "id"
    });
    // Handles active staff.
    const activeStaff = () => db("users").join("roles", "users.role_id", "roles.role_id")
        .where("users.is_active", true).first("users.user_id", "users.first_name", "users.last_name", "users.email", "roles.role_name", "users.additional_field_access");
    // Renders login.
    const renderLogin = (res, status = 200, error = null) =>
        res.status(status).render("admin/login", { enabled: Boolean(config), error });
    // Clears cookie.
    const clearCookie = res => res.clearCookie(cookieName, {
        httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/"
    });
    // Checks the active staff account and attaches it to the request.
    async function requireStaff(req, res, next) {
        const staff = req.session.staff;
        if (!config || !staff?.cognitoSub) return res.redirect(303, "/login");
        const user = await activeStaff().where({
            "users.user_id": staff.id, "users.cognito_sub": staff.cognitoSub
        });
        if (!workspaces.has(user?.role_name)) {
            await sessionAction(req.session, "destroy");
            clearCookie(res);
            return res.redirect(303, "/login");
        }
        req.staffAccount = user;
        res.locals.staffProfile = user;
        res.locals.dualWorkspace = hasBothWorkspaces(user);
        next();
    }

    app.use(["/login", "/auth", "/admin", "/field", "/logout"], (_req, res, next) => {
        res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
        next();
    });
    // Handles GET /login through this router.
    app.get("/login", (_req, res) => renderLogin(res));
    // Handles GET /admin/login through this router.
    app.get("/admin/login", (_req, res) => res.redirect("/login"));
    // Handles GET /auth/start through this router.
    app.get("/auth/start", async (req, res) => {
        if (!config) return renderLogin(res, 503);
        const [state, nonce, codeVerifier] = Array.from({ length: 3 }, () => randomBytes(32).toString("base64url"));
        req.session.cognitoLogin = { state, nonce, codeVerifier, expiresAt: Date.now() + LOGIN_WINDOW_MS };
        await sessionAction(req.session, "save");
        const url = new URL("/oauth2/authorize", config.origin);
        url.search = new URLSearchParams({
            response_type: "code", client_id: config.clientId, redirect_uri: config.redirectUri,
            scope: "openid email", state, nonce, code_challenge_method: "S256",
            code_challenge: createHash("sha256").update(codeVerifier).digest("base64url")
        }).toString();
        res.redirect(url.href);
    });
    // Handles GET /auth/callback through this router.
    app.get("/auth/callback", async (req, res) => {
        if (!config) return renderLogin(res, 503);
        const login = req.session.cognitoLogin;
        if (!login || login.expiresAt <= Date.now() || req.query.state !== login.state) {
            return renderLogin(res, 400, "This sign-in attempt expired or is invalid. Please start again.");
        }
        delete req.session.cognitoLogin;
        await sessionAction(req.session, "save");
        const { code, error } = req.query;
        if (error || typeof code !== "string" || !code) {
            return renderLogin(res, 400, "Sign-in was not completed. Please try again.");
        }

        let claims;
        try {
            const response = await fetch(new URL("/oauth2/token", config.origin), {
                method: "POST",
                redirect: "error",
                signal: AbortSignal.timeout(10000),
                headers: {
                    Authorization: "Basic " + Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64"),
                    "Content-Type": "application/x-www-form-urlencoded"
                },
                body: new URLSearchParams({
                    grant_type: "authorization_code", code, redirect_uri: config.redirectUri,
                    code_verifier: login.codeVerifier
                })
            });
            if (!response.ok) return renderLogin(res, 401, "Sign-in could not be verified. Please try again.");
            const { id_token: idToken } = await response.json();
            claims = await verifier.verify(idToken);
        } catch {
            return renderLogin(res, 401, "Sign-in could not be verified. Please try again.");
        }
        if (claims.nonce !== login.nonce || typeof claims.sub !== "string" || !claims.sub) {
            return renderLogin(res, 401, "Sign-in could not be verified. Please try again.");
        }

        const user = await activeStaff().where("users.cognito_sub", claims.sub);
        if (!user) return renderLogin(res, 403, "You signed in successfully, but this account is not linked to an active staff profile. Contact your administrator or sign in with another account.");
        const workspace = workspaces.get(user.role_name);
        if (!workspace) return renderLogin(res, 403, "Your staff profile does not have a workspace assigned. Contact your administrator.");

        await db("users").where({ user_id: user.user_id }).update({ last_login_at: db.fn.now() });
        await sessionAction(req.session, "regenerate");
        req.session.staff = { id: user.user_id, role: user.role_name, cognitoSub: claims.sub };
        await sessionAction(req.session, "save");
        res.redirect(303, hasBothWorkspaces(user) ? "/auth/workspace" : workspace);
    });
    // Handles POST /logout through this router.
    app.post("/logout", async (req, res) => {
        await sessionAction(req.session, "destroy");
        clearCookie(res);
        if (!config) return res.redirect(303, "/login");
        const url = new URL("/logout", config.origin);
        url.search = new URLSearchParams({ client_id: config.clientId, logout_uri: config.logoutUri }).toString();
        res.redirect(303, url.href);
    });
    // Handles GET /auth/retry through this router.
    app.get("/auth/retry", async (req, res) => {
        await sessionAction(req.session, "destroy");
        clearCookie(res);
        if (!config) return res.redirect(303, "/login");
        const url = new URL("/logout", config.origin);
        url.search = new URLSearchParams({ client_id: config.clientId, logout_uri: config.logoutUri }).toString();
        res.redirect(303, url.href);
    });
    // Handles GET /auth/workspace through this router.
    app.get("/auth/workspace", requireStaff, (req, res) => {
        if (!res.locals.dualWorkspace) return res.redirect(303, workspaces.get(req.staffAccount.role_name));
        res.render("admin/login", { chooseWorkspace: true, enabled: true, error: null });
    });

    return workspace => [requireStaff, (req, res, next) => {
        const user = req.staffAccount;
        const extraFieldAccess = workspace === "/field" && res.locals.dualWorkspace;
        if (workspaces.get(user.role_name) !== workspace && !extraFieldAccess) {
            if (workspace === "/field" && ["Admin", "Editor", "Viewer"].includes(user.role_name)) {
                return res.redirect(303, "/admin?accessDenied=field");
            }
            return res.status(403).send("Your staff role does not have access to this workspace.");
        }
        const role = extraFieldAccess ? "Field Worker" : user.role_name;
        req.session.staff.role = role;
        res.locals.staffRole = role;
        next();
    }];
}

module.exports = configureStaffAuth;
