const { randomBytes } = require("node:crypto");
const express = require("express");
const {
    CognitoIdentityProviderClient, AdminCreateUserCommand, AdminGetUserCommand
} = require("@aws-sdk/client-cognito-identity-provider");

const router = express.Router();
const page = "/admin/users-roles";
const roles = ["Field Worker", "Viewer", "Editor", "Admin"];
const messages = {
    sent: "Cognito accepted the invitation email send request.",
    pending: "The account is linked, but the invitation email request did not complete. Check the application logs before resending.",
    disabled: "Staff workspace access disabled.",
    duplicate: "An account already exists for this email. Check the staff list before trying again.",
    unavailable: "Cognito could not finish the invitation. Check the AWS permissions and email settings. If a Cognito user was created without a staff record, have your AWS administrator reconcile it before retrying.",
    resend: "The resend did not complete. Check the application logs for the failed step.",
    ineligible: "No invitation was requested. This account is not waiting for initial password setup.",
    invalid: "Enter a valid name, email and role. Confirm the Admin role if selected."
};
let client;
// Initializes the Cognito client for.
function cognito() {
    const UserPoolId = process.env.COGNITO_USER_POOL_ID;
    if (!UserPoolId) throw new Error("Cognito staff pool is not configured.");
    client ??= new CognitoIdentityProviderClient({ region: UserPoolId.split("_")[0], maxAttempts: 1 });
    return { client, UserPoolId };
}
// Extracts the Cognito subject from.
const subject = attributes => attributes?.find(attribute => attribute.Name === "sub")?.Value;
// Trims and normalizes.
const clean = value => typeof value === "string" ? value.trim() : "";
// Redirects to the result status for.
const result = (res, status) => res.redirect(303, page + "?status=" + status);
// Handles audit.
function audit(db, actor, action, target) {
    return db("audit_logs").insert({
        user_id: actor, action_type: action, target_table: "users", target_record_id: target
    });
}
// Sends invitation.
async function sendInvitation(db, actor, staff, failureStatus) {
    let stage = "Cognito account lookup";
    try {
        const { client, UserPoolId } = cognito();
        const user = await client.send(new AdminGetUserCommand({ UserPoolId, Username: staff.cognito_sub }));
        if (subject(user.UserAttributes) !== staff.cognito_sub || !user.Enabled ||
            user.UserStatus !== "FORCE_CHANGE_PASSWORD") return "ineligible";
        const email = user.UserAttributes?.find(attribute => attribute.Name === "email")?.Value;
        if (!email) {
            console.error("Staff invitation failed: linked Cognito account has no email attribute");
            return failureStatus;
        }
        stage = "database audit write";
        await audit(db, actor, "staff_invitation_requested", staff.user_id);
        stage = "Cognito email send request";
        await client.send(new AdminCreateUserCommand({
            UserPoolId, Username: user.Username, MessageAction: "RESEND", DesiredDeliveryMediums: ["EMAIL"],
            UserAttributes: [{ Name: "email", Value: email }]
        }));
        return "sent";
    } catch (error) {
        console.error("Staff invitation failed:", stage, error.code || error.name, {
            reasonCode: error.reasonCode, requestId: error.$metadata?.requestId
        });
        return failureStatus;
    }
}

router.use((req, res, next) => {
    if (req.session.staff?.role !== "Admin") return res.sendStatus(403);
    if (req.method === "POST" && (!req.session.staffAccountsToken ||
        req.body?.token !== req.session.staffAccountsToken)) return res.sendStatus(403);
    next();
});
// Handles GET / through this router.
router.get("/", async (req, res) => {
    const staff = await req.app.locals.db("users")
        .join("roles", "users.role_id", "roles.role_id")
        .select("user_id", "first_name", "last_name", "email", "is_active", "last_login_at", "role_name",
            req.app.locals.db.raw("cognito_sub IS NOT NULL AS linked"))
        .orderBy(["last_name", "first_name", "user_id"]);
    req.session.staffAccountsToken ??= randomBytes(32).toString("base64url");
    res.render("admin/users-roles", {
        title: "Staff accounts", staff, roles, actor: req.session.staff.id,
        token: req.session.staffAccountsToken,
        message: Object.hasOwn(messages, req.query.status) ? messages[req.query.status] : null
    });
});
// Handles POST /invite through this router.
router.post("/invite", async (req, res) => {
    const first = clean(req.body.first_name);
    const last = clean(req.body.last_name);
    const email = clean(req.body.email).toLowerCase();
    const role = req.body.role;
    if (!first || !last || first.length > 50 || last.length > 50 ||
        email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        !roles.includes(role) || (role === "Admin" && req.body.confirm_admin !== "yes")) {
        return result(res, "invalid");
    }

    const db = req.app.locals.db;
    const actor = req.session.staff.id;
    let staff;
    try {
        staff = await db.transaction(async trx => {
            // Serialize invitations for this email, including duplicate form submissions.
            await trx.raw("SELECT pg_advisory_xact_lock(hashtext(?))", [email]);
            if (await trx("users").whereRaw("lower(email) = ?", [email]).first("user_id")) return null;

            const assignedRole = await trx("roles").where({ role_name: role }).first("role_id");
            if (!assignedRole) throw new Error("Staff role has not been installed.");
            const { client, UserPoolId } = cognito();
            const created = await client.send(new AdminCreateUserCommand({
                UserPoolId, Username: email, MessageAction: "SUPPRESS",
                UserAttributes: [{ Name: "email", Value: email }]
            }));
            const cognitoSub = subject(created.User?.Attributes);
            if (!cognitoSub) throw new Error("Cognito did not return a user subject.");

            const [row] = await trx("users").insert({
                role_id: assignedRole.role_id, first_name: first, last_name: last,
                email, cognito_sub: cognitoSub
            }).returning(["user_id", "cognito_sub"]);
            await audit(trx, actor, "staff_account_created", row.user_id);
            return row;
        });
    } catch (error) {
        console.error("Staff provisioning failed:", error.code || error.name);
        return result(res, "unavailable");
    }
    if (!staff) return result(res, "duplicate");

    return result(res, await sendInvitation(db, actor, staff, "pending"));
});
// Handles POST /:id/resend through this router.
router.post("/:id/resend", async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1 || id > 2147483647) return res.sendStatus(404);
    const db = req.app.locals.db;
    const staff = await db("users").where({ user_id: id, is_active: true, last_login_at: null })
        .whereNotNull("cognito_sub").first("user_id", "cognito_sub");
    if (!staff) return result(res, "ineligible");
    return result(res, await sendInvitation(db, req.session.staff.id, staff, "resend"));
});
// Handles POST /:id/disable through this router.
router.post("/:id/disable", async (req, res) => {
    const id = Number(req.params.id);
    const actor = req.session.staff.id;
    if (!Number.isInteger(id) || id < 1 || id > 2147483647) return res.sendStatus(404);
    if (id === Number(actor) || req.body.confirm_disable !== "yes") return res.sendStatus(403);

    const disabled = await req.app.locals.db.transaction(async trx => {
        // Serialize disable operations so two administrators cannot disable each other.
        await trx.raw("SELECT pg_advisory_xact_lock(hashtext('staff-account-disable'))");
        const current = await trx("users").join("roles", "users.role_id", "roles.role_id")
            .where({ "users.user_id": actor, "users.is_active": true, "roles.role_name": "Admin" })
            .first("users.user_id");
        if (!current) return false;
        const changed = await trx("users").where({ user_id: id, is_active: true }).update({ is_active: false });
        if (!changed) return false;
        await audit(trx, actor, "staff_access_disabled", id);
        return true;
    });
    return disabled ? result(res, "disabled") : res.sendStatus(409);
});

module.exports = router;
