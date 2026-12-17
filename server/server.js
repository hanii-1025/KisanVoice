const express = require("express");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
require("dotenv").config({
    path: __dirname + "/.env"
});

if (!process.env.GEMINI_API_KEY) {
    console.error("GEMINI_API_KEY missing in server/.env");
    process.exit(1);
}

const app = express();

/* ==========================================
   SETTINGS
========================================== */

// Main model nalla yosichu answer tharum (quality mukkiyam).
// Model free tier-la illana / peyar maaritchuna .env-la GEMINI_MODEL= kudunga
// (Google AI Studio-la free-ah irukkura model list paarunga)
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash";

// Main model busy-na (503) / limit mudinjaa, automatic-a indha model-ku maarum
const FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.1-flash-lite";

// Local-la ellam allow. Deploy pannumbodhu .env-la:
// ALLOWED_ORIGIN=https://unga-site.netlify.app
const allowedOrigins = process.env.ALLOWED_ORIGIN
    ? process.env.ALLOWED_ORIGIN.split(",").map((o) => o.trim())
    : true;

app.use(cors({ origin: allowedOrigins }));
app.use(express.json({ limit: "10mb" }));

// Free tier limit-ah yaarum seekirama theerthuda koodaadhu
const aiLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        error: "Too many requests. Please try again after some time."
    }
});

// Answer-ah mic-la padikka poreenga, so markdown (*, #) venaam
const VOICE_RULES =
    "Your answer will be read aloud to a farmer. " +
    "Use 2 to 4 short, simple sentences. " +
    "No markdown, no bullet points, no asterisks, no emojis. " +
    "For pesticide or chemical questions, prefer safe and organic options first, " +
    "never give exact chemical doses, and tell the farmer to confirm with " +
    "the local agriculture officer or Krishi Vigyan Kendra before spraying. " +
    "You do not have live data: never invent today's market prices, weather, " +
    "or scheme amounts, dates and eligibility. For prices, tell the farmer to check " +
    "the local mandi or eNAM. For schemes, tell the farmer to confirm details at " +
    "the nearest agriculture office.";

function personaFor(language) {
    return language === "ta"
        ? "You are Bhoomi, a friendly Tamil farming assistant. Answer farmers in simple spoken Tamil (Tamil script)."
        : "You are Bhoomi, a friendly Indian farming assistant. Give simple and practical farming advice in easy English.";
}


/* ==========================================
   GEMINI HELPER
   parts = [{ text: "..." }, { inlineData: { mimeType, data } }]
========================================== */

async function callGemini(model, instructions, parts) {

    const url =
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const startedAt = Date.now();

    const response = await fetch(url, {

        method: "POST",

        headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": process.env.GEMINI_API_KEY
        },

        body: JSON.stringify({
            systemInstruction: { parts: [{ text: instructions }] },
            contents: [{ role: "user", parts: parts }]
        }),

        signal: AbortSignal.timeout(30000)

    });

    const data = await response.json();

    if (!response.ok) {

        const error = new Error(
            data.error?.message || "Gemini API error"
        );

        error.status = response.status;

        throw error;

    }

    const text = (data.candidates?.[0]?.content?.parts || [])
        .map((part) => part.text || "")
        .join("")
        .trim();

    if (!text) {
        throw new Error("Empty response from Gemini");
    }

    console.log(`Gemini ${model} replied in ${Date.now() - startedAt} ms`);

    return text;

}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/*
   High demand (503) vandha: same model-ah onnu thirumba try pannum,
   appuram fallback model-ku maarum.
*/
async function askGemini(instructions, parts) {

    const models = [MODEL];

    if (FALLBACK_MODEL && FALLBACK_MODEL !== MODEL) {
        models.push(FALLBACK_MODEL);
    }

    const switchModel = [404, 429, 500, 503, 504];
    const retrySame = [500, 503, 504];

    let lastError;

    for (const model of models) {

        for (let attempt = 1; attempt <= 2; attempt++) {

            try {

                return await callGemini(model, instructions, parts);

            } catch (error) {

                if (error.name === "TimeoutError") {
                    error.status = 504;
                }

                lastError = error;

                console.warn(
                    `Gemini ${model} attempt ${attempt} failed ` +
                    `(${error.status || "no status"}): ${error.message}`
                );

                // 400 / 401 / 403 maadhiri error-ku retry pannittu payan illa
                if (!switchModel.includes(error.status)) {
                    throw error;
                }

                if (retrySame.includes(error.status) && attempt < 2) {
                    await sleep(1500);
                    continue;
                }

                break;
            }
        }
    }

    throw lastError;
}

function statusFor(error) {
    // Free limit (429) / busy (503) vandha frontend "wait pannunga" nu kaattum
    if (error.status === 429) return 429;
    if (error.status === 503 || error.status === 504) return 503;
    return 500;
}


/* ==========================================
   BASIC SERVER TEST
========================================== */

app.get("/", (req, res) => {

    res.send("Kisan Voice AI Server is running 🌾🤖");

});


/* ==========================================
   API KEY TEST (local development mattum)
========================================== */

if (process.env.NODE_ENV !== "production") {

    app.get("/api/test", async (req, res) => {

        try {

            const text = await askGemini(
                "Reply briefly.",
                [{ text: "Reply with only: Kisan Voice AI connected" }]
            );

            res.json({
                success: true,
                message: text
            });

        } catch (error) {

            console.error(error);

            res.status(statusFor(error)).json({
                success: false,
                error: error.message
            });

        }

    });

}


/* ==========================================
   BHOOMI AI API
========================================== */

app.post("/api/ask", aiLimiter, async (req, res) => {

    try {

        const { question, language } = req.body;

        if (typeof question !== "string" || !question.trim()) {
            return res.status(400).json({
                success: false,
                error: "Question is required"
            });
        }

        if (question.length > 500) {
            return res.status(400).json({
                success: false,
                error: "Question is too long"
            });
        }

        const answer = await askGemini(
            personaFor(language) + " " + VOICE_RULES,
            [{ text: question.trim() }]
        );

        res.json({
            success: true,
            answer: answer
        });

    } catch (error) {

        console.error("Bhoomi API Error:", error);

        res.status(statusFor(error)).json({
            success: false,
            error: "Unable to get an answer right now"
        });

    }

});


/* ==========================================
   PEST / DISEASE DETECTION (photo)
   Frontend anuppa vendiyathu:
   { image: "data:image/jpeg;base64,....", language: "en" | "ta" }
========================================== */

const IMAGE_DATA_URL = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

app.post("/api/detect-pest", aiLimiter, async (req, res) => {

    try {

        const { image, language } = req.body;

        const match =
            typeof image === "string" ? image.match(IMAGE_DATA_URL) : null;

        if (!match) {
            return res.status(400).json({
                success: false,
                error: "A valid JPG, PNG or WEBP image is required"
            });
        }

        const mimeType =
            match[1] === "image/jpg" ? "image/jpeg" : match[1];

        const prompt =
            "Look at this crop or leaf photo. " +
            "If it is not a plant, say so politely. " +
            "Otherwise tell: 1) the most likely pest or disease, " +
            "2) how sure you are (low, medium or high), " +
            "3) what the farmer can do now. " +
            "If the photo is unclear, say the result is uncertain and ask for a clearer photo.";

        const result = await askGemini(
            personaFor(language) + " " + VOICE_RULES,
            [
                { text: prompt },
                { inlineData: { mimeType: mimeType, data: match[2] } }
            ]
        );

        res.json({
            success: true,
            result: result
        });

    } catch (error) {

        console.error("Pest Detection Error:", error);

        res.status(statusFor(error)).json({
            success: false,
            error: "Unable to analyse the image right now"
        });

    }

});


/* ==========================================
   MARKET PRICE API (LIVE)
   Agmarknet mandi prices (data.gov.in).
   Hard-coded price ENGEYUM illa. Ovvoru thadavaiyum
   government data-vai kettu, latest date-oda price solum.
========================================== */

const MANDI_RESOURCE_ID = "9ef84268-d588-465a-a308-a864a43d0070";

// Host maarina .env-la MANDI_API_BASE= kudunga
const MANDI_API_BASE = process.env.MANDI_API_BASE || "https://api.data.gov.in";

const DEFAULT_STATE = process.env.MARKET_STATE || "Tamil Nadu";

const marketLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        success: false,
        error: "Too many requests. Please try again after some time."
    }
});

/*
   name  = Agmarknet-la irukkura official peyar
   words = farmer eppadi solluvaanga (English / Tamil / Tanglish)
   Oru crop-ku "No price" nu vandha, name Agmarknet-la veru maadhiri irukkalaam. Inga maathunga.
*/
const COMMODITIES = [
    { name: "Paddy(Dhan)(Common)", en: "Paddy", ta: "நெல்", words: ["paddy", "nel", "dhan", "நெல்"] },
    { name: "Rice", en: "Rice", ta: "அரிசி", words: ["rice", "arisi", "அரிசி"] },
    { name: "Wheat", en: "Wheat", ta: "கோதுமை", words: ["wheat", "godhumai", "கோதுமை"] },
    { name: "Maize", en: "Maize", ta: "மக்காச்சோளம்", words: ["maize", "corn", "makka cholam", "மக்காச்சோள"] },
    { name: "Tomato", en: "Tomato", ta: "தக்காளி", words: ["tomato", "thakkali", "takkali", "தக்காளி"] },
    { name: "Onion", en: "Onion", ta: "வெங்காயம்", words: ["onion", "vengayam", "வெங்காய"] },
    { name: "Potato", en: "Potato", ta: "உருளைக்கிழங்கு", words: ["potato", "urulai", "உருளை"] },
    { name: "Banana", en: "Banana", ta: "வாழைப்பழம்", words: ["banana", "vazhai", "வாழை"] },
    { name: "Coconut", en: "Coconut", ta: "தேங்காய்", words: ["coconut", "thengai", "தேங்காய்"] },
    { name: "Groundnut", en: "Groundnut", ta: "நிலக்கடலை", words: ["groundnut", "peanut", "verkadalai", "nilakadalai", "நிலக்கடலை", "வேர்க்கடலை"] },
    { name: "Cotton", en: "Cotton", ta: "பருத்தி", words: ["cotton", "paruthi", "பருத்தி"] },
    { name: "Turmeric", en: "Turmeric", ta: "மஞ்சள்", words: ["turmeric", "manjal", "மஞ்சள்"] },
    { name: "Tapioca", en: "Tapioca", ta: "மரவள்ளிக்கிழங்கு", words: ["tapioca", "cassava", "maravalli", "மரவள்ளி"] },
    { name: "Brinjal", en: "Brinjal", ta: "கத்தரிக்காய்", words: ["brinjal", "eggplant", "kathirikai", "கத்தரி"] },
    { name: "Bhindi(Ladies Finger)", en: "Ladies finger", ta: "வெண்டைக்காய்", words: ["ladies finger", "okra", "bhindi", "vendakkai", "வெண்டை"] },
    { name: "Green Chilli", en: "Green chilli", ta: "பச்சை மிளகாய்", words: ["green chilli", "green chili", "pachai milagai", "பச்சை மிளகாய்"] },
    { name: "Dry Chillies", en: "Dry chilli", ta: "மிளகாய்", words: ["chilli", "chili", "milagai", "மிளகாய்"] },
    { name: "Mango", en: "Mango", ta: "மாம்பழம்", words: ["mango", "maanga", "mambazham", "மாம்"] },
    { name: "Sesamum(Sesame,Gingelly,Til)", en: "Sesame", ta: "எள்", words: ["sesame", "gingelly", "til", "ellu", "எள்"] },
    { name: "Black Gram (Urd Beans)(Whole)", en: "Black gram", ta: "உளுந்து", words: ["black gram", "urad", "urd", "ulundhu", "ulunthu", "உளுந்து"] },
    { name: "Green Gram (Moong)(Whole)", en: "Green gram", ta: "பாசிப்பயறு", words: ["green gram", "moong", "pasipayaru", "பாசிப்பயறு"] },
    { name: "Bajra(Pearl Millet/Cumbu)", en: "Bajra", ta: "கம்பு", words: ["bajra", "cumbu", "kambu", "கம்பு"] },
    { name: "Jowar(Sorghum)", en: "Jowar", ta: "சோளம்", words: ["jowar", "sorghum", "cholam", "சோளம்"] },
    { name: "Ragi (Finger Millet)", en: "Ragi", ta: "கேழ்வரகு", words: ["ragi", "finger millet", "kezhvaragu", "கேழ்வரகு"] },
    { name: "Carrot", en: "Carrot", ta: "கேரட்", words: ["carrot", "கேரட்"] },
    { name: "Cabbage", en: "Cabbage", ta: "முட்டைகோஸ்", words: ["cabbage", "muttaikose", "முட்டைகோஸ்"] },
    { name: "Cauliflower", en: "Cauliflower", ta: "காலிஃபிளவர்", words: ["cauliflower", "காலிஃபிளவர்"] },
    { name: "Beans", en: "Beans", ta: "பீன்ஸ்", words: ["beans", "பீன்ஸ்"] },
    { name: "Drumstick", en: "Drumstick", ta: "முருங்கைக்காய்", words: ["drumstick", "murungai", "முருங்கை"] }
];

function findCommodity(text) {

    const q = String(text || "").toLowerCase();

    for (const item of COMMODITIES) {

        for (const word of item.words) {

            const latin = /^[a-z ]+$/.test(word);

            const hit = latin
                ? new RegExp(`\\b${word}\\b`).test(q)
                : q.includes(word);

            if (hit) {
                return item;
            }

        }

    }

    return null;

}

// "08/12/2026" illa "2026-12-08" -> "20261208"
function dateKey(value) {

    const text = String(value || "").trim();

    let day, month, year;

    if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
        [year, month, day] = text.slice(0, 10).split("-");
    } else {
        [day, month, year] = text.split("/");
    }

    return `${year}${month}${day}`;

}

function todayKeyIST() {

    return dateKey(
        new Date().toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" })
    );

}

function median(numbers) {

    const sorted = [...numbers].sort((a, b) => a - b);

    const mid = Math.floor(sorted.length / 2);

    return sorted.length % 2
        ? sorted[mid]
        : (sorted[mid - 1] + sorted[mid]) / 2;

}

/*
   Latest date-oda records-ai mattum eduthu summary pannum.
   Price = modal price (andha market-la adhigama vikkura vilai), Rs per quintal (100 kg).
*/
function summarisePrices(records) {

    const rows = (records || [])
        .map((r) => ({
            market: r.market,
            district: r.district,
            date: r.arrival_date,
            modal: Number(r.modal_price)
        }))
        .filter((r) => r.market && r.modal > 0 && r.date);

    if (!rows.length) {
        return null;
    }

    const latestKey = rows.map((r) => dateKey(r.date)).sort().pop();

    const latest = rows.filter((r) => dateKey(r.date) === latestKey);

    // Oru market-la pala variety irundha average edukkurom
    const byMarket = new Map();

    latest.forEach((r) => {

        const entry = byMarket.get(r.market) || { market: r.market, district: r.district, prices: [] };

        entry.prices.push(r.modal);

        byMarket.set(r.market, entry);

    });

    const markets = [...byMarket.values()].map((m) => ({
        market: m.market,
        district: m.district,
        modal: Math.round(m.prices.reduce((a, b) => a + b, 0) / m.prices.length)
    }));

    const modals = markets.map((m) => m.modal);

    const typical = Math.round(median(modals));

    return {
        date: latest[0].date,
        isToday: latestKey === todayKeyIST(),
        marketCount: markets.length,
        unit: "Rs per quintal (100 kg)",
        typical: typical,
        perKg: Math.round((typical / 100) * 10) / 10,
        low: Math.min(...modals),
        high: Math.max(...modals),
        best: markets.sort((a, b) => b.modal - a.modal).slice(0, 3)
    };

}

async function fetchMandiRecords(commodityName, state) {

    const attempts = ["filters[state.keyword]", "filters[state]"];

    for (const stateFilter of attempts) {

        const params = new URLSearchParams({
            "api-key": process.env.DATA_GOV_API_KEY,
            api_key: process.env.DATA_GOV_API_KEY,
            format: "json",
            limit: "500",
            "filters[commodity]": commodityName
        });

        params.set(stateFilter, state);

        const response = await fetch(
            `${MANDI_API_BASE}/resource/${MANDI_RESOURCE_ID}?${params}`,
            { signal: AbortSignal.timeout(15000) }
        );

        if (!response.ok) {

            const error = new Error(`Mandi API HTTP ${response.status}`);

            error.status = response.status;

            throw error;

        }

        const data = await response.json();

        if (Array.isArray(data.records) && data.records.length) {
            return data.records;
        }

    }

    return [];

}

// Same crop-ku thirumba thirumba government-ah thattaama 30 nimisham cache
const marketCache = new Map();

const MARKET_CACHE_MS = 30 * 60 * 1000;

app.get("/api/market", marketLimiter, async (req, res) => {

    try {

        if (!process.env.DATA_GOV_API_KEY) {

            console.error("DATA_GOV_API_KEY missing in server/.env");

            return res.status(500).json({
                success: false,
                code: "NO_KEY",
                error: "Market price key is not set on the server"
            });

        }

        const { q, commodity, state } = req.query;

        const item = findCommodity(commodity || q);

        if (!item) {

            return res.status(404).json({
                success: false,
                code: "UNKNOWN_COMMODITY",
                error: "Crop not recognised"
            });

        }

        const place =
            typeof state === "string" && state.trim() && state.length <= 40
                ? state.trim()
                : DEFAULT_STATE;

        const cacheKey = `${item.name}|${place}`;

        const cached = marketCache.get(cacheKey);

        let summary;

        if (cached && Date.now() - cached.time < MARKET_CACHE_MS) {

            summary = cached.summary;

        } else {

            const records = await fetchMandiRecords(item.name, place);

            summary = summarisePrices(records);

            if (summary) {
                marketCache.set(cacheKey, { time: Date.now(), summary: summary });
            }

        }

        if (!summary) {

            console.warn(`No mandi data for "${item.name}" in ${place}`);

            return res.status(404).json({
                success: false,
                code: "NO_DATA",
                commodity: { en: item.en, ta: item.ta },
                state: place,
                error: "No price reported for this crop"
            });

        }

        res.json({
            success: true,
            commodity: { en: item.en, ta: item.ta },
            state: place,
            source: "Agmarknet (Government of India)",
            price: summary
        });

    } catch (error) {

        console.error("Market API Error:", error);

        res.status(503).json({
            success: false,
            code: "UNAVAILABLE",
            error: "Market price service is not available right now"
        });

    }

});


/* ==========================================
   WEATHER API
========================================== */

app.get("/api/weather", async (req, res) => {
    try {

        const { lat, lon, language } = req.query;

        if (!lat || !lon) {
            return res.status(400).json({
                success: false,
                error: "Latitude and longitude are required"
            });
        }

        if (!process.env.OPENWEATHER_API_KEY) {
            console.error("OPENWEATHER_API_KEY missing in server/.env");
            return res.status(500).json({
                success: false,
                error: "Weather key is not set on the server"
            });
        }

        const lang = language === "ta" ? "ta" : "en";

        const weatherUrl =
            `https://api.openweathermap.org/data/2.5/weather` +
            `?lat=${encodeURIComponent(lat)}` +
            `&lon=${encodeURIComponent(lon)}` +
            `&appid=${encodeURIComponent(process.env.OPENWEATHER_API_KEY)}` +
            `&units=metric` +
            `&lang=${lang}`;

        const response = await fetch(weatherUrl);

        const data = await response.json();

        if (!response.ok) {
            return res.status(response.status).json({
                success: false,
                error: data.message || "Weather API error"
            });
        }

        res.json({
            success: true,
            weather: {
                location: data.name,
                country: data.sys?.country,
                temperature: data.main?.temp,
                feelsLike: data.main?.feels_like,
                humidity: data.main?.humidity,
                pressure: data.main?.pressure,
                description: data.weather?.[0]?.description,
                condition: data.weather?.[0]?.main,
                icon: data.weather?.[0]?.icon,
                windSpeed: data.wind?.speed,
                latitude: data.coord?.lat,
                longitude: data.coord?.lon
            }
        });

    } catch (error) {

        console.error("Weather API Error:", error);

        res.status(500).json({
            success: false,
            error: "Unable to fetch weather data"
        });

    }
});


/* ==========================================
   START SERVER
========================================== */

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {

    console.log(
        `Kisan Voice server running on http://localhost:${PORT}`
    );

});