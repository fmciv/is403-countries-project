// Imports the required modules and creates the Express app
let express = require('express');
let app = express();
let path = require("path");
let bodyParser = require("body-parser");
let session = require("express-session");
let crypto = require("crypto");

// Loads settings (like the database password) from the .env file when one exists.
// .env is listed in .gitignore, so secrets stay off GitHub. On Elastic Beanstalk there is
// no .env file; the same settings come from the environment properties instead.
try {
    process.loadEnvFile();
} catch (err) {
    // No .env file found, so the environment variables are used as-is.
}


// bodyParser.urlencoded - Parses URL-encoded form bodies into req.body 
// extended: true - permits  nested form structures
app.use(bodyParser.urlencoded({ extended: true }));
// bodyParser.json  - parses matching JSON request bodies.
app.use(bodyParser.json());

// Sets EJS as the template engine and locates the views folder.
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// Serves browser files (images, CSS, JavaScript) from the public folder.
// Example: public/images/world-landmarks-map.png is available at /images/world-landmarks-map.png.
app.use(express.static(path.join(__dirname, "public")));

// Configures the Express server port and connects Knex to the
// country_catalog PostgreSQL database using environment variables or default values.
// On Elastic Beanstalk, the RDS_ variables are set automatically when a database is attached
// to the environment; the DB_ variables can be set by hand instead. Locally, the defaults are used.
const port = process.env.PORT || 3000;
const knex = require("knex")({
    client: "pg",
    connection: {
        host: process.env.RDS_HOSTNAME || process.env.DB_HOST || "localhost",
        user: process.env.RDS_USERNAME || process.env.DB_USER || "postgres",
        password: process.env.RDS_PASSWORD || process.env.DB_PASSWORD, // set in .env or on Elastic Beanstalk
        database: process.env.RDS_DB_NAME || process.env.DB_NAME || "country_catalog",
        port: process.env.RDS_PORT || process.env.DB_PORT || 5433,
        // AWS RDS requires an encrypted (SSL) connection. Set DB_SSL=true on Elastic Beanstalk.
        ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: false } : false
    }
});

// Manages user sessions to remember login status across requests.
app.use(session({
    // Signs the session cookie. If SESSION_SECRET isn't set, a random one is made at startup
    // (users would just need to log in again after the server restarts).
    secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex"),
    resave: false,
    saveUninitialized: false
}));


// Send anyone who hasn't logged in back to the home page
function requireLogin(req, res, next) {
    if (req.session.loggedIn) {
        next();
    } else {
        res.redirect("/");
    }
}

// Checks submitted country form data on the server, since browser checks can be bypassed.
// Returns the cleaned-up values and a list of error messages (empty if everything is valid).
function validateCountry(body) {
    const errors = [];

    // Trims text fields so values made of only spaces count as empty.
    const country = {
        country_name: (body.country_name || "").trim(),
        popular_site: (body.popular_site || "").trim(),
        capital: (body.capital || "").trim(),
        population: (body.population || "").toString().trim(),
        visited: (body.visited || "").trim().toUpperCase()
    };

    // Required text fields and their maximum lengths (matching the database columns).
    const textRules = [
        { field: "country_name", label: "Country name", max: 30 },
        { field: "popular_site", label: "Popular site", max: 50 },
        { field: "capital", label: "Capital", max: 30 }
    ];
    textRules.forEach(rule => {
        if (country[rule.field] === "") {
            errors.push(`${rule.label} is required.`);
        } else if (country[rule.field].length > rule.max) {
            errors.push(`${rule.label} must be ${rule.max} characters or fewer.`);
        }
    });

    // Population must be a whole number from 0 up to the PostgreSQL INTEGER limit.
    if (!/^\d+$/.test(country.population) || Number(country.population) > 2147483647) {
        errors.push("Population must be a whole number greater than or equal to 0.");
    } else {
        country.population = Number(country.population);
    }

    // Visited is optional, but must be Y or N when supplied. Empty is stored as NULL.
    if (country.visited === "") {
        country.visited = null;
    } else if (country.visited !== "Y" && country.visited !== "N") {
        errors.push("Visited must be Y, N, or left blank.");
    }

    return { country, errors };
}

// Checks that a country ID from the URL is a positive whole number.
function isValidId(id) {
    return /^\d+$/.test(id) && Number(id) > 0;
}

// Displays the homepage and passes the user's login status to index.ejs.
app.get("/", (req, res) => {
    console.log(req.hostname);
    console.log(req.url);
    res.render("index", { loggedIn: req.session.loggedIn });

});

// POST LOGIN: Receives login credentials submitted from index.ejs.
app.post("/login", (req, res) => {
    knex.select().from("users")  // Retrieves users from the PostgreSQL users table.
        .where("user_email", req.body.username)  // Checks the submitted username against the user's email.
        .andWhere("user_password", req.body.password) // Checks that the submitted password also matches
        // Processes the users returned by the database query.
        .then(users => {
        // If no matching user exists, login fails.
            if (users.length === 0) {
                req.session.loggedIn = false;
                res.send("<script>alert('cannot log in'); window.location.href = '/';</script>");
            } else {
                // If a matching user exists, login succeeds.
                req.session.loggedIn = true;
                res.redirect("/");
            }
        })

        // Catches database errors, logs them to the console, and sends an HTTP 500 error response.
        .catch(err => {
            console.log(err);
            res.status(500).send("Database error: " + err.message);
        });
});




// READ: Retrieves all countries from PostgreSQL and displays them in countries.ejs.
app.get("/countries", requireLogin, (req, res) => {
    knex.select("country_id", "country_name", "popular_site", "capital", "population", "visited")
    .from("countries") // Specifies the table to retrieve data from.
        .then(countries => {
            res.render("countries", { countries: countries }); // Renders countries.ejs and passes the array into it.
        })

        // Catches database errors, logs them to the console, and sends an HTTP 500 error response.
        .catch(err => {
            console.log(err);
            res.status(500).send("Database error: " + err.message);
        });
});


 // CREATE: Displays the Add Country form.
app.get("/addCountry", requireLogin, (req, res) => {
    res.render("add", { country: {}, errors: [] });
});


// CREATE: Receives submitted form data, validates it, and inserts a country.
app.post("/addCountry", requireLogin, (req, res) => {
    const { country, errors } = validateCountry(req.body);

    // If anything is invalid, shows the form again with the errors and the user's entries.
    if (errors.length > 0) {
        return res.status(400).render("add", { country: req.body, errors: errors });
    }

    knex("countries")
        .insert(country)
        // Redirects the user to the countries page after the database query succeeds.
        .then(() => {
            res.redirect("/countries");
        })

        // Catches database errors, logs them to the console, and sends an HTTP 500 error response. 
        .catch(err => {
            console.error(err);
            res.status(500).send("Database error: " + err.message);
        });
});

// DELETE: Removes a specific country from PostgreSQL.
app.post("/deleteCountry/:id", requireLogin, (req, res) => {
    if (!isValidId(req.params.id)) {
        return res.status(400).send("Invalid country ID.");
    }

    knex("countries")
        .where("country_id", req.params.id)
        .del() // Deletes the matching country record.
        // Redirects to the country list after deletion.
        .then(() => {
            res.redirect("/countries");
        }) 

    // Catches database errors, logs them to the console, and sends an HTTP 500 error response. 
        .catch((err) => {
            console.error(err);
            res.status(500).send("Could not delete the country.");
        });
    });


// Logs the user out and returns to the home page
app.get('/logout', (req, res) => {

    req.session.destroy(() => {
        res.redirect("/")
    });
})

// GET EDIT: Retrieves a specific country to display in the Edit form.
app.get("/editCountry/:id", requireLogin, (req, res) => {
    if (!isValidId(req.params.id)) {
        return res.status(400).send("Invalid country ID.");
    }

    // Selects the country columns from PostgreSQL.
   knex.select("country_id", "country_name", "popular_site", "capital", "population", "visited")
        .from("countries") // Specifies the table to retrieve data from.
        .where("country_id", req.params.id) // Finds the country using its ID from the URL.
        .first()  // Returns the first matching country as a single object.

    // Passes the country information to edit.ejs.
        .then(country => {
    if (!country) {
        return res.status(404).send("Country not found");
    }

    res.render("edit", { country: country, errors: [] });
})

        // Catches database errors, logs them to the console, and sends an HTTP 500 error response.
        .catch(err => {
            console.log(err);
            res.status(500).send("Database error: " + err.message);
        });
});

// UPDATE: Receives edited country information and requires login.
app.post("/editCountry/:id", requireLogin, (req, res) => {
    if (!isValidId(req.params.id)) {
        return res.status(400).send("Invalid country ID.");
    }

    const { country, errors } = validateCountry(req.body);

    // If anything is invalid, shows the edit form again with the errors and the user's entries.
    if (errors.length > 0) {
        return res.status(400).render("edit", {
            country: { ...req.body, country_id: req.params.id },
            errors: errors
        });
    }

    // Updates the country fields using the validated data.
    knex.update(country)
    .from("countries") // Specifies the PostgreSQL table to update.
    .where("country_id", req.params.id)  // Finds the specific country using its ID from the URL.

    // Redirects to the countries page after the database update succeeds.
    .then(() => {

        res.redirect("/countries");
    })

    // Catches database errors, logs them to the console, and sends an HTTP 500 error response.
    .catch(err => {
            console.log(err);
            res.status(500).send("Database error: " + err.message);
        });

})

// Starts the Express server and listens for incoming HTTP requests.
app.listen(port, () => console.log("The server is listening for a client."));
