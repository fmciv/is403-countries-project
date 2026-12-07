// Shows a country on an on-page map when its Map button is clicked.
// Uses the OpenStreetMap Nominatim API to find where the country is,
// and the Leaflet library to draw the map. Neither needs an API key.

// Gets the parts of the page the map code uses.
const mapSection = document.getElementById("map-section");
const mapTitle = document.getElementById("map-title");
const mapStatus = document.getElementById("map-status");

// The Leaflet map and marker. They are created the first time a map is shown.
let map = null;
let marker = null;

// Adds a click handler to every Map button in the table.
document.querySelectorAll(".map-btn").forEach(button => {
    button.addEventListener("click", () => {
        showMap(button.dataset.country, button.dataset.capital);
    });
});

// Hides the map when the Close button is clicked.
document.getElementById("map-close").addEventListener("click", () => {
    mapSection.classList.add("d-none");
});

// Looks up a country with the Nominatim API and shows it on the map.
async function showMap(country, capital) {
    // Shows the map section and scrolls down to it.
    mapSection.classList.remove("d-none");
    mapTitle.textContent = "Map of " + country;
    mapStatus.textContent = "Loading map...";
    mapSection.scrollIntoView({ behavior: "smooth" });

    // Creates the map the first time, using OpenStreetMap's map tiles.
    if (map === null) {
        map = L.map("map");
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: 19,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        }).addTo(map);
    }

    // Tells Leaflet the map is visible now, so it sizes itself correctly.
    map.invalidateSize();

    try {
        // API call: asks Nominatim for the location of the country (only the best match).
        const url = "https://nominatim.openstreetmap.org/search?format=json&limit=1&country="
            + encodeURIComponent(country);
        const response = await fetch(url);

        if (!response.ok) {
            throw new Error("Map service returned status " + response.status);
        }

        const results = await response.json();

        // If nothing was found, says so and stops.
        if (results.length === 0) {
            mapStatus.textContent = "Could not find \"" + country + "\" on the map.";
            return;
        }

        // Reads the center point and bounding box: [south, north, west, east].
        const place = results[0];
        const lat = Number(place.lat);
        const lon = Number(place.lon);
        const [south, north, west, east] = place.boundingbox.map(Number);

        // Zooms to fit the whole country. A few countries (like Russia) cross the
        // date line, so their box doesn't work; for those, just center the map.
        if (west < east) {
            map.fitBounds([[south, west], [north, east]]);
        } else {
            map.setView([lat, lon], 3);
        }

        // Puts a single marker in the middle of the country, replacing the old one.
        if (marker !== null) {
            marker.remove();
        }
        marker = L.marker([lat, lon]).addTo(map)
            .bindPopup("<strong>" + escapeHtml(country) + "</strong><br>Capital: " + escapeHtml(capital))
            .openPopup();

        mapStatus.textContent = "";
    } catch (err) {
        console.error(err);
        mapStatus.textContent = "Sorry, the map could not be loaded. Please try again.";
    }
}

// Escapes text before putting it in the popup's HTML, so names can't inject HTML.
function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
}
