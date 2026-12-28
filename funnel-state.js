/**
 * FUNNEL-STATE.JS — Shared state, occasions, genres, and tracking for the multi-page funnel.
 */

window.MT_STORAGE_KEY = 'mt_funnel_draft';
window.MT_PROMO_END_MS = Date.parse('2027-01-01T00:00:00Z');
window.MT_PROMO_PRICE_GBP = 2.99;
window.MT_REGULAR_PRICE_GBP = 4.99;
window.isMtPromoActive = function () { return Date.now() < window.MT_PROMO_END_MS; };
window.getMtPriceGbp = function () { return window.isMtPromoActive() ? window.MT_PROMO_PRICE_GBP : window.MT_REGULAR_PRICE_GBP; };
window.MT_PRICE_GBP = window.getMtPriceGbp();

window.MT_GENRES = [
    { id: "Modern emotional pop", name: "Romantic Pop", icon: "fa-heart", desc: "Warm, uplifting and modern", sample: "love-story.mp3" },
    { id: "UK pop ballad", name: "UK Pop Ballad", icon: "fa-microphone", desc: "Melodic, poetic and heartfelt", sample: "love-story.mp3" },
    { id: "Acoustic folk", name: "Acoustic Folk", icon: "fa-guitar", desc: "Intimate, delicate and authentic", sample: "marriage-proposal.mp3" },
    { id: "Indie pop", name: "Indie Pop", icon: "fa-compact-disc", desc: "Fresh, dreamy and British indie", sample: "mothers-day.mp3" },
    { id: "R&B", name: "R&B", icon: "fa-wave-square", desc: "Smooth groove and warm vocals", sample: "baby-arrival.mp3" },
    { id: "Soul", name: "Soul", icon: "fa-heart-pulse", desc: "Classic 60s & 70s soulful warmth", sample: "baby-arrival.mp3" },
    { id: "Neo Soul", name: "Neo Soul", icon: "fa-music", desc: "Warm organic groove & Rhodes keys", sample: "baby-arrival.mp3" },
    { id: "Piano cinematic", name: "Piano Ballad", icon: "fa-music", desc: "Cinematic, tender and emotional", sample: "baby-arrival.mp3" },
    { id: "Rock", name: "Soft Rock", icon: "fa-bolt", desc: "Anthemic, warm and expressive", sample: "marriage-proposal.mp3" },
    { id: "70s Arena Rock", name: "Rock (Queen Style)", icon: "fa-crown", desc: "Theatrical 70s stadium rock", sample: "marriage-proposal.mp3" },
    { id: "60s British Beat", name: "Rock (Beatles Style)", icon: "fa-record-vinyl", desc: "60s British jangly harmonies", sample: "love-story.mp3" },
    { id: "90s Britpop", name: "90s Britpop (Oasis Style)", icon: "fa-guitar", desc: "90s British stadium anthem", sample: "marriage-proposal.mp3" },
    { id: "80s Synth-Pop", name: "80s Synth-Pop", icon: "fa-bolt-lightning", desc: "Classic 80s British synths", sample: "love-story.mp3" },
    { id: "Dark Synth-Pop / Modern R&B", name: "Dark Synth-Pop / Modern R&B", icon: "fa-moon", desc: "Moody 80s synths & nocturnal R&B groove", sample: "love-story.mp3" },
    { id: "Country", name: "Country", icon: "fa-hat-cowboy", desc: "Warm acoustic storytelling", sample: "mothers-day.mp3" },
    { id: "Country Soul / Southern Blues", name: "Country Soul / Southern Blues", icon: "fa-guitar", desc: "Soulful vocals, blues guitar & Hammond organ", sample: "marriage-proposal.mp3" },
    { id: "Electronic Dance", name: "Electronic / Dance", icon: "fa-sliders", desc: "Uplifting UK dance-pop", sample: "love-story.mp3" },
    { id: "Smooth Jazz", name: "Jazz", icon: "fa-martini-glass", desc: "Classic romantic jazz club", sample: "baby-arrival.mp3" },
    { id: "Soulful Blues", name: "Blues", icon: "fa-guitar", desc: "Soulful guitar & Hammond organ", sample: "marriage-proposal.mp3" },
    { id: "Lovers Rock Reggae", name: "Reggae / Lovers Rock", icon: "fa-sun", desc: "Warm London Lovers Rock groove", sample: "love-story.mp3" },
    { id: "UK Afrobeats", name: "Afrobeats / Afroswing", icon: "fa-drum", desc: "Modern UK Afroswing & rhythm", sample: "mothers-day.mp3" },
    { id: "Gospel Soul Choir", name: "Gospel / Soul Choir", icon: "fa-hands-praying", desc: "Uplifting soulful choir harmonies", sample: "baby-arrival.mp3" },
    { id: "Celtic Folk", name: "Celtic / Irish-Scottish", icon: "fa-clover", desc: "Warm fiddle, whistle & acoustic guitar", sample: "marriage-proposal.mp3" },
    { id: "Lo-fi emotional", name: "Chill Lo-Fi", icon: "fa-headphones", desc: "Cosy, relaxed and contemporary", sample: "mothers-day.mp3" }
];

window.MT_OCCASIONS = {
    "romantic-song": {
        label: "Romantic Song",
        title: "A love song for your special someone",
        intro: "Tell us the memories, small moments and phrases that make your bond unique.",
        fields: [
            { id: "clientName", label: "Your name", type: "text", placeholder: "Who is creating this song?", required: true },
            { id: "lovedOneName", label: "Name of the loved one", type: "text", placeholder: "Example: Isabella", required: true },
            { id: "howMet", label: "How did your story begin?", type: "textarea", placeholder: "Where and how did you first meet?", rows: 3 },
            { id: "specialMoment", label: "What moment marked your story most?", type: "textarea", placeholder: "A trip, a conversation, a rainy afternoon...", rows: 3 },
            { id: "whatYouLoveMost", label: "What do you admire most about them?", type: "textarea", placeholder: "Their smile, kindness, support, laugh...", rows: 3 },
            { id: "specialDetail", label: "Any nickname or inside joke to include?", type: "text", placeholder: "Example: My sunshine, coffee dates, etc." }
        ]
    },
    "valentines-day": {
        label: "Valentine's Day",
        title: "A Valentine's song just for the two of you",
        intro: "Turn your love story, favourite memories and promises into a keepsake they will treasure forever.",
        fields: [
            { id: "clientName", label: "Your name", type: "text", placeholder: "Who is giving this Valentine's gift?", required: true },
            { id: "partnerName", label: "Your Valentine's name", type: "text", placeholder: "Example: Oliver / Sophie", required: true },
            { id: "howLong", label: "How long have you been together?", type: "text", placeholder: "Example: 2 years, 6 months, or our first Valentine's" },
            { id: "howMet", label: "How did your love story begin?", type: "textarea", placeholder: "Where you met, your first date, or the spark that started it all...", rows: 3 },
            { id: "favouriteMemory", label: "A favourite memory together", type: "textarea", placeholder: "A holiday, a quiet night in, a funny moment only you two share...", rows: 3 },
            { id: "whyILoveYou", label: "What do you love most about them?", type: "textarea", placeholder: "Their laugh, how safe they make you feel, the little things they do...", rows: 3 },
            { id: "nicknameOrPromise", label: "Any pet name, song lyric or promise for this Valentine's?", type: "text", placeholder: "Example: My forever person, Sunday coffees, etc." }
        ]
    },
    "aniversario": {
        label: "Birthday",
        title: "A birthday song full of affection",
        intro: "Celebrate their life with gratitude, joyful memories and wishes for the future.",
        fields: [
            { id: "clientName", label: "Your name", type: "text", placeholder: "Who is giving this gift?", required: true },
            { id: "personName", label: "Birthday person's name", type: "text", placeholder: "Example: Charlotte", required: true },
            { id: "relationship", label: "Who are they to you?", type: "text", placeholder: "My wife, husband, mother, best friend..." },
            { id: "favoriteMemory", label: "A memory that shines bright", type: "textarea", placeholder: "Share a story that always brings a smile.", rows: 3 },
            { id: "admiredTraits", label: "Qualities that make them unforgettable", type: "textarea", placeholder: "Strength, joy, dedication, warmth...", rows: 3 }
        ]
    },
    "casamento": {
        label: "Marriage proposal",
        title: "A song for a lifetime promise",
        intro: "A cinematic soundtrack designed for an unforgettable proposal or anniversary.",
        fields: [
            { id: "clientName", label: "Your name", type: "text", placeholder: "Who will ask the question?", required: true },
            { id: "personName", label: "Their name", type: "text", placeholder: "Example: Emily", required: true },
            { id: "coupleStory", label: "The journey that brought you here", type: "textarea", placeholder: "How you built your connection over time...", rows: 3 },
            { id: "turningPoint", label: "The moment you knew it was forever", type: "textarea", placeholder: "When did you know you wanted to spend your life together?", rows: 3 },
            { id: "futureDream", label: "The future you dream of building together", type: "textarea", placeholder: "A home, travels, growing old together...", rows: 3 }
        ]
    },
    "revelacao": {
        label: "Baby arrival",
        title: "Welcoming a new life with music",
        intro: "Capture tenderness, waiting with open hearts and the miracle of a child.",
        fields: [
            { id: "clientName", label: "Your name", type: "text", placeholder: "Who is requesting this song?", required: true },
            { id: "parentsNames", label: "Parents' names", type: "text", placeholder: "Example: Olivia & James", required: true },
            { id: "babyMessage", label: "Message for the baby", type: "textarea", placeholder: "What do you want this baby to feel when hearing this song?", rows: 3 },
            { id: "boyName", label: "Chosen name (if boy)", type: "text", placeholder: "Example: Theo" },
            { id: "girlName", label: "Chosen name (if girl)", type: "text", placeholder: "Example: Grace" }
        ]
    },
    "homenagem": {
        label: "Tribute & Gratitude",
        title: "Honouring someone who shaped your story",
        intro: "Turn deep gratitude and love into a song that will be kept as a family treasure.",
        fields: [
            { id: "clientName", label: "Your name", type: "text", placeholder: "Your name", required: true },
            { id: "personName", label: "Name of the person being honoured", type: "text", placeholder: "Example: Margaret", required: true },
            { id: "relationship", label: "Your relationship to them", type: "text", placeholder: "Grandmother, mentor, father, mother..." },
            { id: "lifeImpact", label: "How did they shape your life?", type: "textarea", placeholder: "Lessons, kindness, protection, love...", rows: 4 },
            { id: "specialTraits", label: "Qualities that must be mentioned", type: "textarea", placeholder: "Their faith, patience, embrace...", rows: 3 }
        ]
    },
    "desculpa": {
        label: "Apology & Reconciliation",
        title: "A sincere song from the heart",
        intro: "Built for vulnerability, truth and the hope of rebuilding what matters.",
        fields: [
            { id: "clientName", label: "Your name", type: "text", placeholder: "Who is apologising?", required: true },
            { id: "personName", label: "Their name", type: "text", placeholder: "Example: Amelia", required: true },
            { id: "whatHappened", label: "What happened (honestly)", type: "textarea", placeholder: "Speak from the heart without excuses...", rows: 3 },
            { id: "hopeMessage", label: "What you hope to rebuild", type: "textarea", placeholder: "What does forgiveness mean for you both?", rows: 3 }
        ]
    },
    "letraPronta": {
        label: "Ready Lyrics",
        title: "Paste your custom lyrics",
        intro: "Paste your own poem or lyrics below. You have total creative freedom!",
        ownLyrics: true,
        fields: [
            { id: "clientName", label: "Your name", type: "text", placeholder: "Who is the author?", required: true },
            { id: "songTitle", label: "Song Title", type: "text", placeholder: "Example: Our Eternal Song" },
            { id: "customLyrics", label: "Paste your complete lyrics here", type: "textarea", placeholder: "Paste your verses, chorus and lines here (no character limit)...", rows: 12, required: true }
        ]
    }
};

window.loadFunnelState = function () {
    const defaults = {
        occasion: "romantic-song",
        fields: {},
        style: "Modern emotional pop",
        voiceGender: "female",
        lyricsBlocks: { verse1: "", chorus: "", verse2: "", bridge: "", final: "" },
        sessionId: null,
        taskId: null,
        conversionId1: null,
        conversionId2: null,
        audioUrl1: null,
        audioUrl2: null,
        customerPhone: "",
        customerEmail: ""
    };
    try {
        const saved = localStorage.getItem(window.MT_STORAGE_KEY);
        if (saved) return Object.assign(defaults, JSON.parse(saved));
    } catch (e) {}
    return defaults;
};

window.saveFunnelState = function (state) {
    try {
        localStorage.setItem(window.MT_STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
};

window.trackPixel = function (eventName, data) {
    if (typeof window.fbq === "function") {
        window.fbq("track", eventName, data || {});
    }
};

window.trackGa = function (eventName, params) {
    if (typeof window.gtag === "function") {
        window.gtag("event", eventName, { transport_type: "beacon", ...(params || {}) });
    }
};


window.renderFunnelStepper = function (currentStep) {
    const container = document.getElementById("funnelStepper");
    if (!container) return;

    const steps = [
        { num: 1, label: "Occasion" },
        { num: 2, label: "Your Story" },
        { num: 3, label: "AI Lyrics" },
        { num: 4, label: "Style & Voice" },
        { num: 5, label: "Previews" }
    ];

    const total = steps.length;
    const clamped = Math.max(1, Math.min(total, currentStep));
    const completedCount = clamped - 1;
    const remainingCount = total - clamped;
    const pct = ((clamped - 1) / (total - 1)) * 100;
    const currentLabel = steps[clamped - 1].label;

    const nodesHtml = steps.map((s) => {
        const cls = s.num < clamped ? "is-complete" : (s.num === clamped ? "is-active" : "");
        return `
            <div class="mt-step-node ${cls}">
                <div class="mt-step-circle">
                    <span class="mt-step-num">${s.num}</span>
                    <i class="fa-solid fa-check mt-step-check"></i>
                </div>
                <span class="mt-step-label">${s.label}</span>
            </div>
        `;
    }).join("");

    container.innerHTML = `
        <div class="mt-stepper-wrap" role="progressbar" aria-valuenow="${clamped}" aria-valuemin="1" aria-valuemax="${total}">
            <div class="mt-stepper-track">
                <div class="mt-stepper-line-bg"></div>
                <div class="mt-stepper-line-fill" style="width: ${pct}%;"></div>
                ${nodesHtml}
            </div>
            <div class="mt-stepper-summary">
                <span class="mt-summary-current">Step ${clamped} of ${total}: <strong>${currentLabel}</strong></span>
                <span class="mt-summary-meta">${completedCount} completed &bull; ${remainingCount} remaining</span>
            </div>
        </div>
    `;
};
