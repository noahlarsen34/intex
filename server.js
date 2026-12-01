const express = require("express");
const path = require("path");
const publicRoutes = require("./routes/publicRoutes");

const app = express();
const port = process.env.PORT || 3000;

// EJS templates live under views; public pages share a router so the site map
// remains easy to review separately from the server bootstrap.
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use("/", publicRoutes);

app.listen(port, () => {
  console.log(`SRCA public website listening on port ${port}`);
});

module.exports = app;
