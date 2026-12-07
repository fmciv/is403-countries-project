-- Creates the tables for the Country Catalog website.
-- Run this once in the AWS RDS database (for example in pgAdmin's Query Tool)
-- after connecting to the country_catalog database.

-- Country records shown on the countries page.
CREATE TABLE IF NOT EXISTS countries (
    country_id   INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, -- starts at 1, increases by 1
    country_name VARCHAR(30) NOT NULL,
    popular_site VARCHAR(50) NOT NULL,
    capital      VARCHAR(30) NOT NULL,
    population   INTEGER     NOT NULL CHECK (population >= 0),
    visited      VARCHAR(1)  CHECK (visited IN ('Y', 'N'))        -- may be NULL
);

-- Accounts that can sign in on the landing page.
CREATE TABLE IF NOT EXISTS users (
    user_id       INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_email    VARCHAR(100) NOT NULL UNIQUE,
    user_password VARCHAR(255) NOT NULL
);

-- Login account for the deployed site.
-- CHANGE the email and password below before running this.
INSERT INTO users (user_email, user_password)
VALUES ('admin@example.com', 'ChangeThisPassword')
ON CONFLICT (user_email) DO NOTHING;

-- A few sample countries so the table isn't empty (optional; delete if you don't want them).
-- Only added when the table is empty, so running this file twice doesn't duplicate them.
INSERT INTO countries (country_name, popular_site, capital, population, visited)
SELECT * FROM (VALUES
    ('France', 'Eiffel Tower', 'Paris', 68000000, 'Y'),
    ('Japan', 'Mount Fuji', 'Tokyo', 124000000, 'N'),
    ('Egypt', 'Pyramids of Giza', 'Cairo', 111000000, NULL)
) AS sample (country_name, popular_site, capital, population, visited)
WHERE NOT EXISTS (SELECT 1 FROM countries);
