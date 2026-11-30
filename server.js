let express = require("express");
let app = express();
let path = require('path');
let bodyParser = require('body-parser');
let session = require('express-session');


app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

const port = process.env.PORT || 3000;

const knex = require("knex")({
    client: "pg",
    connection: {
        host: process.env.DB_HOST || "localhost",
        user: process.env.DB_USER || "noahlarsen",
        password: process.env.DB_PASSWORD || "Smokedhaminc123!",
        database: process.env.DB_NAME || "intex",
        port: process.env.DB_PORT || 5432
    }
});

app.use(session({
    secret: process.env.SECRET || "nextrep_secret",
    resave: false,
    saveUninitialized: false,
}));

function requireLogin(req, res, next) {
    if (req.session.loggedIn) {
        next();
    } else {
        res.redirect("/");
    }
}

app.get("/", (req, res) => {
    console.log(req.url);
    console.log(req.hostname);
    res.render("index", { loggedIn: req.session.loggedIn });
});