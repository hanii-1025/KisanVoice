/* ==========================================
   KISAN VOICE - WEATHER
========================================== */

/*
   Backend URL. Local-la: http://localhost:3000
   Deploy pannumbodhu Render URL-ah inga mattum mathunga
   (main.js-um idhaiye use pannum)
*/
const API_BASE_URL = "http://localhost:3000";


/*
   Weather data-vai eduthu return pannum.
   Fail aanaalum reject pannaadhu, null return pannum.
*/
async function loadWeather() {

    const weatherButton =
        document.querySelector(".command-card");

    if (!weatherButton) {
        console.error("Weather button not found");
        return null;
    }

    const weatherText =
        weatherButton.querySelector("small");

    if (!navigator.geolocation) {
        weatherText.textContent = "Location unavailable";
        return null;
    }

    // Location edukkanum
    let position;

    try {

        position = await new Promise((resolve, reject) => {

            navigator.geolocation.getCurrentPosition(
                resolve,
                reject,
                { timeout: 10000, maximumAge: 300000 }
            );

        });

    } catch (error) {

        console.error("Location Error:", error);

        weatherText.textContent = "Allow location access";

        return null;
    }

    // Backend-ku anuppanum
    try {

        const lat = position.coords.latitude;
        const lon = position.coords.longitude;

        const language =
            document.getElementById("languageSelector").value === "ta"
                ? "ta"
                : "en";

        const response = await fetch(
            `${API_BASE_URL}/api/weather?lat=${lat}&lon=${lon}&language=${language}`
        );

        const data = await response.json();

        if (!data.success) {
            throw new Error(data.error || "Weather request failed");
        }

        const weather = data.weather;

        weatherText.textContent =
            `${weather.location} • ${Math.round(weather.temperature)}°C`;

        weatherButton.title =
            `${weather.description} | Humidity ${weather.humidity}%`;

        console.log("Kisan Voice Weather:", weather);

        return weather;

    } catch (error) {

        console.error("Weather API Error:", error);

        // fetch-ae fail = server run aagala
        weatherText.textContent =
            error instanceof TypeError
                ? "Server not running"
                : "Weather unavailable";

        return null;
    }
}


/* ==========================================
   START WEATHER
========================================== */

document.addEventListener(
    "DOMContentLoaded",
    () => {
        loadWeather();
    }
);