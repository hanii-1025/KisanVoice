/* ==========================================
   KISAN VOICE - BHOOMI VOICE
   MAIN SCRIPT
   (API_BASE_URL weather.js-la irukku)
========================================== */

const micButton = document.getElementById("micButton");
const voiceStatus = document.getElementById("voiceStatus");
const languageSelector = document.getElementById("languageSelector");

let recognition = null;
let isListening = false;


/* ==========================================
   LOADER
========================================== */

window.addEventListener("load", () => {

    const loader = document.getElementById("loader");

    setTimeout(() => {

        loader.style.opacity = "0";

        setTimeout(() => {
            loader.style.display = "none";
        }, 600);

    }, 2500);

});


/* ==========================================
   SPEECH RECOGNITION
========================================== */

const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;


if (SpeechRecognition) {

    recognition = new SpeechRecognition();

    recognition.continuous = false;

    recognition.interimResults = false;


    recognition.onstart = () => {

        isListening = true;

        micButton.classList.add("listening");

        setVoiceStatus(
            "🎤 Listening... Speak now",
            "🎤 கேட்கிறேன்... பேசுங்கள்"
        );

    };


    recognition.onresult = (event) => {

        const transcript =
            event.results[0][0].transcript.trim();

        console.log("Farmer:", transcript);

        setVoiceStatus(
            "🤖 Bhoomi is understanding...",
            "🤖 பூமி புரிந்துகொள்கிறது..."
        );

        setTimeout(() => {

            processFarmerQuestion(transcript);

        }, 700);

    };


    recognition.onerror = (event) => {

        console.log("Speech error:", event.error);

        isListening = false;

        micButton.classList.remove("listening");

        if (event.error === "not-allowed") {

            setVoiceStatus(
                "🎤 Please allow microphone access",
                "🎤 மைக்ரோஃபோன் அனுமதியை வழங்குங்கள்"
            );

        } else if (event.error === "no-speech") {

            setVoiceStatus(
                "I couldn't hear you. Please try again.",
                "உங்கள் குரல் கேட்கவில்லை. மீண்டும் முயற்சி செய்யுங்கள்."
            );

        } else {

            setVoiceStatus(
                "Something went wrong. Try again.",
                "ஏதோ தவறு ஏற்பட்டது. மீண்டும் முயற்சி செய்யுங்கள்."
            );

        }

    };


    recognition.onend = () => {

        isListening = false;

        micButton.classList.remove("listening");

    };

}


/* ==========================================
   MICROPHONE BUTTON
========================================== */

micButton.addEventListener("click", () => {

    if (!recognition) {

        setVoiceStatus(
            "Please use Google Chrome for voice mode.",
            "Voice mode-க்கு Google Chrome பயன்படுத்துங்கள்."
        );

        return;

    }

    if (isListening) {

        recognition.stop();

        return;

    }

    // Bhoomi pesikittu irundha nirutthidu
    window.speechSynthesis.cancel();

    recognition.lang =
        languageSelector.value === "ta" ? "ta-IN" : "en-IN";

    try {

        recognition.start();

    } catch (error) {

        console.log("Recognition start error:", error);

    }

});


/* ==========================================
   FARMER QUESTION  ->  BACKEND AI
========================================== */

function isWeatherQuestion(text) {

    return /weather|rain|temperature|climate|வானிலை|மழை|வெப்ப/i.test(text);

}


async function processFarmerQuestion(question) {

    // Weather kelvi-na nijamaana weather data use pannu
    if (isWeatherQuestion(question)) {

        await speakCurrentWeather();

        return;

    }

    const language = languageSelector.value;

    setVoiceStatus(
        "🤖 Bhoomi is thinking...",
        "🤖 பூமி யோசிக்கிறது..."
    );

    try {

        const response = await fetch("/.netlify/functions/ask", {

            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                question: question,
                language: language
            })

        });

        const data = await response.json();

        if (!data.success) {

            const error = new Error(data.error || "Server error");

            error.status = response.status;

            throw error;

        }

        speakBhoomi(data.answer);

    } catch (error) {

        console.error("Bhoomi API Error:", error);

        if ((error.status === 429 || error.status === 503)) {

            setVoiceStatus(
                "Bhoomi is busy right now. Please wait a little and try again.",
                "பூமி இப்போது பிஸியாக உள்ளது. சிறிது நேரம் கழித்து முயற்சி செய்யுங்கள்."
            );

        } else if (error.status) {

            // Server reply pannichu, aana ullukkulla error (key / credit / model)
            setVoiceStatus(
                "❌ Bhoomi server has a problem. Check the server terminal.",
                "❌ பூமி சேவையகத்தில் பிழை. Server terminal-ஐ பாருங்கள்."
            );

        } else {

            // Server-ae reach aagala (off / crash / wrong URL)
            setVoiceStatus(
                "❌ Unable to connect to Bhoomi server",
                "❌ பூமி சேவையகத்துடன் இணைக்க முடியவில்லை"
            );

        }

    }

}


/* ==========================================
   WEATHER  ->  SPEAK
   (Weather card-um mic-um idhaiye use pannum)
========================================== */

async function speakCurrentWeather() {

    const language = languageSelector.value;

    setVoiceStatus(
        "🌦️ Checking your local weather...",
        "🌦️ உங்கள் பகுதியின் வானிலையை பார்க்கிறேன்..."
    );

    const weather = await loadWeather();

    if (!weather) {

        setVoiceStatus(
            "❌ Unable to get weather information",
            "❌ வானிலை தகவலை பெற முடியவில்லை"
        );

        return;

    }

    const temperature = Math.round(weather.temperature);

    const message =
        language === "ta"
            ? `${weather.location} பகுதியில் தற்போது ${temperature} டிகிரி செல்சியஸ் வெப்பநிலை உள்ளது. ${weather.description}. ஈரப்பதம் ${weather.humidity} சதவீதம்.`
            : `The current weather in ${weather.location} is ${temperature} degrees Celsius. ${weather.description}. Humidity is ${weather.humidity} percent.`;

    speakBhoomi(message);

}


/* ==========================================
   BHOOMI TEXT TO SPEECH
========================================== */

function speakBhoomi(response) {

    setVoiceStatus(
        "🔊 Bhoomi is speaking...",
        "🔊 பூமி பேசுகிறது..."
    );

    const speech = new SpeechSynthesisUtterance(response);

    speech.lang =
        languageSelector.value === "ta" ? "ta-IN" : "en-IN";

    speech.rate = 0.88;

    speech.pitch = 1;

    speech.volume = 1;

    speech.onend = () => {

        setVoiceStatus(
            "🎤 Tap the microphone and speak again",
            "🎤 மீண்டும் பேச மைக்ரோஃபோனை அழுத்துங்கள்"
        );

    };

    speech.onerror = () => {

        setVoiceStatus(
            "Voice playback failed. Please try again.",
            "குரல் ஒலிப்பதில் சிக்கல். மீண்டும் முயற்சி செய்யுங்கள்."
        );

    };

    window.speechSynthesis.cancel();

    window.speechSynthesis.speak(speech);

}


/* ==========================================
   LANGUAGE STATUS
========================================== */

function setVoiceStatus(english, tamil) {

    voiceStatus.textContent =
        languageSelector.value === "ta" ? tamil : english;

}


/* ==========================================
   LANGUAGE SWITCH
========================================== */

function changeLanguage(language) {

    const elements =
        document.querySelectorAll("[data-en][data-ta]");

    elements.forEach((element) => {

        const text =
            language === "ta"
                ? element.getAttribute("data-ta")
                : element.getAttribute("data-en");

        // Button-la icon (<i>) irundha adhai alikkaama text mattum maathu
        const icon = element.querySelector(":scope > i");

        if (icon) {

            element.replaceChildren(
                icon,
                document.createTextNode(" " + text.trim())
            );

        } else {

            element.textContent = text;

        }

    });

    document.documentElement.lang =
        language === "ta" ? "ta" : "en";

    if (!isListening) {

        setVoiceStatus(
            "🎤 Tap the microphone and speak",
            "🎤 மைக்ரோஃபோனை அழுத்தி பேசுங்கள்"
        );

    }

}


languageSelector.addEventListener("change", (event) => {

    changeLanguage(event.target.value);

});


/* ==========================================
   QUICK COMMANDS
========================================== */

const commandCards = document.querySelectorAll(".command-card");

commandCards.forEach((card) => {

    card.addEventListener("click", async () => {

        const title =
            card.querySelector("strong").textContent.trim();

        const language = languageSelector.value;

        // WEATHER
        if (title.includes("Weather") || title.includes("வானிலை")) {

            await speakCurrentWeather();

            return;

        }

        let englishMessage;
        let tamilMessage;

        if (title.includes("Soil") || title.includes("மண்")) {

            englishMessage = "Ask me about soil moisture and irrigation.";

            tamilMessage = "மண் ஈரப்பதம் மற்றும் பாசனம் பற்றி என்னிடம் கேளுங்கள்.";

        } else if (title.includes("Crop") || title.includes("பயிர்")) {

            englishMessage = "Ask me which crop is suitable for your land.";

            tamilMessage = "உங்கள் நிலத்திற்கு ஏற்ற பயிர் எது என்று என்னிடம் கேளுங்கள்.";

        } else if (title.includes("Market") || title.includes("சந்தை")) {

            englishMessage = "Ask me about crop market prices.";

            tamilMessage = "பயிர்களின் சந்தை விலை பற்றி என்னிடம் கேளுங்கள்.";

        } else if (title.includes("Schemes") || title.includes("திட்டங்கள்")) {

            englishMessage = "Ask me about government schemes for farmers.";

            tamilMessage = "விவசாயிகளுக்கான அரசு திட்டங்கள் பற்றி என்னிடம் கேளுங்கள்.";

        } else {

            englishMessage = "Tell me what farming help you need.";

            tamilMessage = "உங்களுக்கு தேவையான விவசாய உதவியை என்னிடம் கேளுங்கள்.";

        }

        speakBhoomi(language === "ta" ? tamilMessage : englishMessage);

        // Small visual feedback
        micButton.classList.add("listening");

        setTimeout(() => {

            micButton.classList.remove("listening");

        }, 1200);

    });

});


/* ==========================================
   NAVIGATION
========================================== */

const navLinks = document.querySelectorAll(".nav-link");

navLinks.forEach((link) => {

    link.addEventListener("click", () => {

        navLinks.forEach((item) => {

            item.classList.remove("active");

        });

        link.classList.add("active");

    });

});


/* ==========================================
   PEST IMAGE UPLOAD + PREVIEW
========================================== */

const cropImageInput = document.getElementById("cropImage");
const imagePreview = document.getElementById("imagePreview");
const detectPestButton = document.getElementById("detectPestButton");
const pestResult = document.getElementById("pestResult");


// Result card-ah safe-a build pannum (AI text-ah innerHTML-la podaadhu)
function showPestCard(title, body, note) {

    pestResult.replaceChildren();

    const heading = document.createElement("h3");
    heading.textContent = title;
    pestResult.appendChild(heading);

    if (body) {

        const paragraph = document.createElement("p");
        paragraph.textContent = body;
        pestResult.appendChild(paragraph);

    }

    if (note) {

        const small = document.createElement("small");
        small.textContent = note;
        pestResult.appendChild(small);

    }

}


function setDetectLabel(english, tamil) {

    detectPestButton.replaceChildren();

    const icon = document.createElement("i");
    icon.className = "fa-solid fa-microscope";

    detectPestButton.appendChild(icon);

    detectPestButton.appendChild(
        document.createTextNode(
            " " + (languageSelector.value === "ta" ? tamil : english)
        )
    );

}


// Phone photo periya size-a irukkum. Chinnadhaakki anuppina vegama pogum, cost-um kuraiyum
async function fileToResizedDataURL(file, maxSize = 1024, quality = 0.8) {

    const bitmap = await createImageBitmap(file);

    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));

    const canvas = document.createElement("canvas");

    canvas.width = Math.round(bitmap.width * scale);

    canvas.height = Math.round(bitmap.height * scale);

    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    return canvas.toDataURL("image/jpeg", quality);

}


if (cropImageInput) {

    cropImageInput.addEventListener("change", (event) => {

        const file = event.target.files[0];

        if (!file) return;

        if (!file.type.startsWith("image/")) {

            alert("Please upload an image.");

            return;

        }

        const imageURL = URL.createObjectURL(file);

        imagePreview.innerHTML = `
            <img src="${imageURL}" alt="Uploaded crop">
        `;

        detectPestButton.disabled = false;

        detectPestButton.classList.add("ready");

        showPestCard(
            languageSelector.value === "ta"
                ? "படம் பதிவேற்றப்பட்டது 🌿"
                : "Image uploaded successfully 🌿",
            languageSelector.value === "ta"
                ? "ஆய்வு செய்ய கீழே உள்ள பட்டனை அழுத்துங்கள்."
                : "Your crop image is ready. Click the button below to analyse it."
        );

    });

}


/* ==========================================
   DETECT BUTTON  ->  BACKEND AI (real)
========================================== */

if (detectPestButton) {

    detectPestButton.addEventListener("click", async () => {

        if (!cropImageInput.files.length) {
            return;
        }

        const language = languageSelector.value;

        detectPestButton.disabled = true;

        setDetectLabel("Analysing...", "ஆய்வு செய்கிறது...");

        showPestCard(
            language === "ta"
                ? "🤖 பூமி பயிரை ஆய்வு செய்கிறது..."
                : "🤖 Bhoomi is analysing the crop...",
            language === "ta"
                ? "பதிவேற்றிய படத்தை சரிபார்க்கிறோம். சிறிது நேரம் காத்திருக்கவும்."
                : "Please wait while we check the uploaded image."
        );

        try {

            const image =
                await fileToResizedDataURL(cropImageInput.files[0]);

            const response = await fetch(`${API_BASE_URL}/api/detect-pest`, {

                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    image: image,
                    language: language
                })

            });

            const data = await response.json();

            if (!data.success) {

                const error = new Error(data.error || "Server error");

                error.status = response.status;

                throw error;

            }

            showPestCard(
                language === "ta"
                    ? "🐛 சாத்தியமான கண்டறிதல்"
                    : "🐛 Possible detection",
                data.result,
                language === "ta"
                    ? "இது AI பரிந்துரை மட்டுமே. மருந்து தெளிக்கும் முன் வேளாண் அலுவலரிடம் உறுதி செய்யுங்கள்."
                    : "This is an AI suggestion only. Please confirm with your agriculture officer before spraying anything."
            );

            speakBhoomi(data.result);

        } catch (error) {

            console.error("Pest detection error:", error);

            let message;

            if ((error.status === 429 || error.status === 503)) {

                message =
                    language === "ta"
                        ? "பூமி இப்போது பிஸியாக உள்ளது. சிறிது நேரம் கழித்து முயற்சி செய்யுங்கள்."
                        : "Bhoomi is busy right now. Please wait a little and try again.";

            } else {

                message =
                    language === "ta"
                        ? "படத்தை ஆய்வு செய்ய முடியவில்லை. மீண்டும் முயற்சி செய்யுங்கள்."
                        : "Could not analyse the image. Please try again.";

            }

            showPestCard("❌", message);

        } finally {

            detectPestButton.disabled = false;

            setDetectLabel("Detect Pest / Disease", "பூச்சி / நோயை கண்டறியவும்");

        }

    });

}