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
    "valentines-day": {
        label: "Valentine's Day",
        title: "Valentine's Day ❤️",
        intro: "Share your love story and favourite memories — even a few simple words per question are plenty.",
        fields: [
            { id: "v_lovedOneName", label: "1. What is your loved one's name?", type: "text", placeholder: "e.g. Sophie / Oliver", required: true },
            { id: "v_howMet", label: "2. How did you meet? What was your first impression of them?", type: "textarea", placeholder: "Where you met, what caught your eye...", rows: 2, required: true },
            { id: "v_specialMemory", label: "3. What is your most special memory together?", type: "textarea", placeholder: "A trip, a quiet night in, a funny moment...", rows: 2, required: false },
            { id: "v_loveMost", label: "4. What do you love most about this person?", type: "textarea", placeholder: "Their smile, kindness, laugh, how safe they make you feel...", rows: 2, required: false },
            { id: "v_message", label: "5. What would you like to say to them through this song?", type: "textarea", placeholder: "Your message from the heart for this Valentine's Day...", rows: 2, required: false },
            { id: "v_extra", label: "6. Would you like to add any special details, memories or messages that haven't been mentioned in the previous questions? (Optional)", type: "textarea", placeholder: "Pet names, inside jokes, special dates or promises...", rows: 2, required: false }
        ]
    },
    "romantic-song": {
        label: "Romantic Song",
        title: "Romantic Song 💕",
        intro: "Tell us about your relationship — short, genuine answers are all our songwriter needs.",
        fields: [
            { id: "r_forWho", label: "1. Who is this song for? What is their name?", type: "text", placeholder: "e.g. My wife Isabella / My partner James", required: true },
            { id: "r_loveStory", label: "2. How would you describe your love story?", type: "textarea", placeholder: "How it began and how your journey together has unfolded...", rows: 2, required: true },
            { id: "r_whatMakesSpecial", label: "3. What makes your relationship special?", type: "textarea", placeholder: "The little habits, connection and partnership you share...", rows: 2, required: false },
            { id: "r_unforgettableMoment", label: "4. Is there an unforgettable moment you'd like to share?", type: "textarea", placeholder: "A holiday, an anniversary, a moment you always talk about...", rows: 2, required: false },
            { id: "r_feelings", label: "5. What feelings would you like to express through this song?", type: "textarea", placeholder: "Love, gratitude, admiration, forever...", rows: 2, required: false },
            { id: "r_extra", label: "6. Is there a special story, detail or declaration of love you'd like to include in the song? (Optional)", type: "textarea", placeholder: "Nicknames, places, inside jokes or a special phrase...", rows: 2, required: false }
        ]
    },
    "aniversario": {
        label: "Birthday",
        title: "Birthday 🎂",
        intro: "Celebrate their special day with memories, affection and heartfelt birthday wishes.",
        fields: [
            { id: "b_personName", label: "1. What is the name of the person celebrating their birthday?", type: "text", placeholder: "e.g. Charlotte", required: true },
            { id: "b_age", label: "2. How old are they turning?", type: "text", placeholder: "e.g. 30, 50, 18 (or prefer not to mention)", required: false },
            { id: "b_relationship", label: "3. What is your relationship with this person?", type: "text", placeholder: "e.g. My daughter, husband, mum, best friend...", required: true },
            { id: "b_whySpecial", label: "4. What makes this person so special to you?", type: "textarea", placeholder: "Their warmth, humour, strength, generosity...", rows: 2, required: false },
            { id: "b_wishes", label: "5. What message or birthday wishes would you like to share through the song?", type: "textarea", placeholder: "What you wish for their new year of life...", rows: 2, required: false },
            { id: "b_extra", label: "6. Would you like to share a special memory, personal quality or message about this person? (Optional)", type: "textarea", placeholder: "A funny story, family tradition or favourite memory...", rows: 2, required: false }
        ]
    },
    "casamento": {
        label: "Marriage proposal",
        title: "Marriage Proposal 💍",
        intro: "A one-of-a-kind soundtrack crafted for the moment you ask the biggest question of your life.",
        fields: [
            { id: "p_personName", label: "1. What is the name of the person you want to propose to?", type: "text", placeholder: "e.g. Emily", required: true },
            { id: "p_howBegan", label: "2. How did your love story begin?", type: "textarea", placeholder: "How you first met and fell for each other...", rows: 2, required: true },
            { id: "p_whenRealised", label: "3. When did you realise this person was the one?", type: "textarea", placeholder: "The moment you knew you wanted forever together...", rows: 2, required: false },
            { id: "p_whyForever", label: "4. What makes you want to spend the rest of your life with them?", type: "textarea", placeholder: "Who they are and the life you dream of building...", rows: 2, required: false },
            { id: "p_proposalWords", label: "5. What would you like to say when you ask them to marry you?", type: "textarea", placeholder: "Your heartfelt words leading up to 'Will you marry me?'...", rows: 2, required: false },
            { id: "p_extra", label: "6. Is there a special detail from your love story or a promise you'd like to include in the song? (Optional)", type: "textarea", placeholder: "A special place, date, nickname or lifelong promise...", rows: 2, required: false }
        ]
    },
    "revelacao": {
        label: "Baby arrival",
        title: "Baby Arrival 👶",
        intro: "Capture the wonder, tenderness and dreams of welcoming your little one into the world.",
        fields: [
            { id: "ba_babyName", label: "1. What is your baby's name? (If your baby hasn't been born yet, you can share the name you've chosen.)", type: "text", placeholder: "e.g. Theo / Grace / Little miracle", required: true },
            { id: "ba_firstFeeling", label: "2. How did you feel when you discovered you were going to become a parent?", type: "textarea", placeholder: "Joy, happy tears, excitement, disbelief...", rows: 2, required: true },
            { id: "ba_specialMoment", label: "3. What has been the most special moment of this journey so far?", type: "textarea", placeholder: "Hearing the heartbeat, the first kick, preparing the nursery...", rows: 2, required: false },
            { id: "ba_hopesDreams", label: "4. What are your biggest hopes and dreams for your baby?", type: "textarea", placeholder: "Happiness, kindness, courage, feeling endlessly loved...", rows: 2, required: false },
            { id: "ba_message", label: "5. What message would you like your child to hear through this song?", type: "textarea", placeholder: "Words of love for them to carry through life...", rows: 2, required: false },
            { id: "ba_extra", label: "6. Is there a special story, tribute or message you'd like to leave for your baby? (Optional)", type: "textarea", placeholder: "Parents' or family names, meaning of their name, etc.", rows: 2, required: false }
        ]
    },
    "homenagem": {
        label: "Tribute & Gratitude",
        title: "Tribute & Gratitude ❤️",
        intro: "Honour someone extraordinary with a musical keepsake full of love and appreciation.",
        fields: [
            { id: "t_dedicatedTo", label: "1. Who is this song dedicated to?", type: "text", placeholder: "e.g. Margaret / Dad / Mum & Dad", required: true },
            { id: "t_relationship", label: "2. What is your relationship with this person?", type: "text", placeholder: "e.g. My mother, father, grandmother, mentor, friend...", required: true },
            { id: "t_whatTheyDo", label: "3. What has this person done, or what do they do, that means so much to you?", type: "textarea", placeholder: "Their sacrifices, guidance, care and constant support...", rows: 2, required: true },
            { id: "t_specialMemory", label: "4. What is your most special memory together?", type: "textarea", placeholder: "A childhood memory, a conversation, a family moment...", rows: 2, required: false },
            { id: "t_thankFor", label: "5. What would you most like to thank this person for?", type: "textarea", placeholder: "What you want them to know from the bottom of your heart...", rows: 2, required: false },
            { id: "t_extra", label: "6. Is there a special story, quality or message you'd like to add to this tribute? (Optional)", type: "textarea", placeholder: "Sayings they always use, family traditions or qualities...", rows: 2, required: false }
        ]
    },
    "desculpa": {
        label: "Apology & Reconciliation",
        title: "Apology & Reconciliation 🕊️",
        intro: "Speak from the heart with honesty, vulnerability and the hope of starting fresh.",
        fields: [
            { id: "a_dedicatedTo", label: "1. Who would you like to dedicate this song to?", type: "text", placeholder: "e.g. Amelia", required: true },
            { id: "a_whatHappened", label: "2. What happened between you?", type: "textarea", placeholder: "Share honestly from the heart...", rows: 2, required: true },
            { id: "a_missMost", label: "3. What do you miss most about this person or your relationship?", type: "textarea", placeholder: "Their laugh, daily conversations, being together...", rows: 2, required: false },
            { id: "a_understandFeelings", label: "4. What would you like this person to understand about your feelings?", type: "textarea", placeholder: "How much they truly mean to you and your sincere regret...", rows: 2, required: false },
            { id: "a_rebuildMessage", label: "5. What would you like to say to help rebuild your relationship?", type: "textarea", placeholder: "Your promise and hope for moving forward together...", rows: 2, required: false },
            { id: "a_extra", label: "6. Is there something you haven't been able to say yet, or a feeling you'd like to express through this song? (Optional)", type: "textarea", placeholder: "Any special memory or unspoken words...", rows: 2, required: false }
        ]
    },
    "letraPronta": {
        label: "Ready Lyrics",
        title: "Paste your custom lyrics",
        intro: "Paste your own poem or lyrics below (up to 3,000 characters) and jump straight to choosing your style and voice.",
        ownLyrics: true,
        fields: [
            { id: "songTitle", label: "Song Title", type: "text", placeholder: "Example: Our Eternal Song" },
            { id: "customLyrics", label: "Paste your complete lyrics here", type: "textarea", placeholder: "Paste your verses, chorus and lines here (maximum 3,000 characters)...", rows: 12, required: true, maxChars: 3000 }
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
