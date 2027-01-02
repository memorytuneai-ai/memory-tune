require("dotenv").config();

const express = require("express");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { Readable } = require("stream");
const Stripe = require("stripe");
const storage = require("./storage");

const { promises: fsPromises } = fs;
const writeQueue = new Map();

async function asyncWriteJson(filePath, data) {
    if (writeQueue.has(filePath)) {
        await writeQueue.get(filePath);
    }
    const payload = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    const writePromise = fsPromises.writeFile(filePath, payload, "utf8").catch(err => console.error("Write error:", err));
    writeQueue.set(filePath, writePromise);
    await writePromise;
    writeQueue.delete(filePath);
}

const app = express();
const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = "gemini-2.5-flash";
const GEMINI_TEMPERATURE = Number(process.env.GEMINI_TEMPERATURE || 0.82);
const KIE_SUNO_API_KEY = process.env.KIE_SUNO_API_KEY || process.env.KIE_API_KEY || "";
const GLOBAL_BASE_URL = process.env.BASE_URL || "https://memorytune.co.uk";
const KIE_SUNO_MODEL = process.env.KIE_SUNO_MODEL || "V6";
const KIE_SUNO_CALLBACK_URL = process.env.KIE_SUNO_CALLBACK_URL || "";
const KIE_SUNO_NEGATIVE_TAGS = process.env.KIE_SUNO_NEGATIVE_TAGS || "";
const FLAT_PRICE_GBP = 2.99;

const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || "";
const STRIPE_PUBLISHABLE_KEY = process.env.STRIPE_PUBLISHABLE_KEY || "";
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || "";
const PAYPAL_CLIENT_ID = process.env.PAYPAL_CLIENT_ID || "";
const PAYPAL_CLIENT_SECRET = process.env.PAYPAL_CLIENT_SECRET || "";
const PAYPAL_ENV = String(process.env.PAYPAL_ENV || "sandbox").toLowerCase() === "live" ? "live" : "sandbox";

// Discount Coupons Configuration (legacy £14.99-era coupons disabled for £2.99 flat pricing)
const VALID_COUPONS = {};
const ADMIN_SECRET = process.env.ADMIN_SECRET || "";

const LEGACY_PAYPAL_PRICE_GBP = Number(process.env.PAYPAL_PRICE_GBP || 2.99);
const LEGACY_PAYPAL_CURRENCY = process.env.PAYPAL_CURRENCY || "GBP";
const LEGACY_PAYPAL_TITLE = process.env.PAYPAL_TITLE || "Memory Tune personalised song";
const CHECKOUT_TITLE = process.env.CHECKOUT_TITLE || process.env.STRIPE_TITLE || LEGACY_PAYPAL_TITLE;
const getCheckoutPriceGbp = () => FLAT_PRICE_GBP;
const STRIPE_CURRENCY = String(process.env.STRIPE_CURRENCY || "gbp").toLowerCase();
const PAYPAL_PRICE_GBP = LEGACY_PAYPAL_PRICE_GBP;
const PAYPAL_CURRENCY = LEGACY_PAYPAL_CURRENCY;
const PAYPAL_TITLE = LEGACY_PAYPAL_TITLE;
const OFFICIAL_SUPPORT_EMAIL = "info@memorytune.co.uk";
const RESEND_API_KEY = process.env.RESEND_API_KEY || "";
const RESEND_FROM_EMAIL = process.env.RESEND_FROM_EMAIL || `Memory Tune <${OFFICIAL_SUPPORT_EMAIL}>`;
const RESEND_REPLY_TO_EMAIL = OFFICIAL_SUPPORT_EMAIL;
const GOOGLE_SHEETS_WEBHOOK_URL = process.env.GOOGLE_SHEETS_WEBHOOK_URL || "";
const GOOGLE_SHEETS_WEBHOOK_SECRET = process.env.GOOGLE_SHEETS_WEBHOOK_SECRET || "";
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : __dirname;
const paidSessions = new Map();
const tempMusicSessions = new Map();
const paidMusicSessions = new Map();
const previewCreditWallets = new Map();
const orderReports = new Map();
const TEMP_MUSIC_LIBRARY_FILE = path.join(DATA_DIR, ".tmp-music-library.json");
const PAID_MUSIC_LIBRARY_FILE = path.join(DATA_DIR, ".paid-music-library.json");
const PREVIEW_CREDIT_WALLETS_FILE = path.join(DATA_DIR, ".preview-credit-wallets.json");
const ORDER_REPORT_FILE = path.join(DATA_DIR, ".music-orders-report.json");
const DYNAMIC_COUPONS_FILE = path.join(DATA_DIR, ".dynamic-coupons.json");
const TEMP_MUSIC_TTL_MS = 24 * 60 * 60 * 1000;
const PAID_MUSIC_TTL_MS = 15 * 24 * 60 * 60 * 1000;
const dynamicCoupons = new Map();
const INITIAL_PREVIEW_CREDITS = Math.max(6, Number(process.env.INITIAL_PREVIEW_CREDITS || 6));
const PURCHASE_REWARD_CREDITS = Math.max(6, Number(process.env.PURCHASE_REWARD_CREDITS || 6));
const PREVIEW_WINDOW_MS = 24 * 60 * 60 * 1000;
let stripeClient = null;
const WHITELISTED_PREVIEW_PHONES = new Set(
    String(process.env.PREVIEW_WHITELIST_PHONES || "")
        .split(",")
        .map((phone) => phone.replace(/\D/g, ""))
        .filter(Boolean)
);
const WHITELISTED_PREVIEW_EMAILS = new Set(
    String(process.env.PREVIEW_WHITELIST_EMAILS || "")
        .split(",")
        .map((em) => em.trim().toLowerCase())
        .filter(Boolean)
);

try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
} catch (error) {
    console.error("Erro ao preparar pasta de dados persistentes", error);
}

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
});

app.get("/index.html", (req, res) => {
    res.redirect(301, "/");
});

app.get("/questionario", (req, res) => {
    res.sendFile(path.join(__dirname, "questionario.html"));
});

app.get("/questionario.html", (req, res) => {
    res.sendFile(path.join(__dirname, "questionario.html"));
});

app.get("/ocasioes", (req, res) => {
    res.sendFile(path.join(__dirname, "ocasioes.html"));
});

app.get("/ocasioes.html", (req, res) => {
    res.sendFile(path.join(__dirname, "ocasioes.html"));
});

app.get("/gerando-letra", (req, res) => {
    res.sendFile(path.join(__dirname, "gerando-letra.html"));
});

app.get("/gerando-letra.html", (req, res) => {
    res.sendFile(path.join(__dirname, "gerando-letra.html"));
});

app.get("/revisar-letra", (req, res) => {
    res.sendFile(path.join(__dirname, "revisar-letra.html"));
});

app.get("/revisar-letra.html", (req, res) => {
    res.sendFile(path.join(__dirname, "revisar-letra.html"));
});

app.get("/estilo-e-voz", (req, res) => {
    res.sendFile(path.join(__dirname, "estilo-e-voz.html"));
});

app.get("/estilo-e-voz.html", (req, res) => {
    res.sendFile(path.join(__dirname, "estilo-e-voz.html"));
});

app.get("/producao", (req, res) => {
    res.sendFile(path.join(__dirname, "producao.html"));
});

app.get("/producao.html", (req, res) => {
    res.sendFile(path.join(__dirname, "producao.html"));
});

app.get("/my-songs", (req, res) => {
    res.sendFile(path.join(__dirname, "minhas-musicas.html"));
});

app.get("/admin-login", (req, res) => {
    res.sendFile(path.join(__dirname, "admin-login.html"));
});

app.get("/admin-login.html", (req, res) => {
    res.sendFile(path.join(__dirname, "admin-login.html"));
});

app.get("/admin", (req, res) => {
    res.sendFile(path.join(__dirname, "admin.html"));
});

app.get("/admin.html", (req, res) => {
    res.sendFile(path.join(__dirname, "admin.html"));
});

app.get("/create-song", (req, res) => {
    res.redirect(301, "/questionario");
});

app.get("/terms", (req, res) => {
    res.sendFile(path.join(__dirname, "terms-and-conditions.html"));
});

app.get("/privacy", (req, res) => {
    res.sendFile(path.join(__dirname, "privacy-policy.html"));
});

app.get("/delivery-and-support", (req, res) => {
    res.sendFile(path.join(__dirname, "delivery-and-support.html"));
});

app.get("/cookies", (req, res) => {
    res.sendFile(path.join(__dirname, "cookie-policy.html"));
});

app.get("/fazer-minha-musica.html", (req, res) => {
    res.redirect(301, "/");
});

app.get("/minhas-musicas.html", (req, res) => {
    res.redirect(301, "/my-songs");
});

app.get("/terms-and-conditions.html", (req, res) => {
    res.redirect(301, "/terms");
});

app.get("/privacy-policy.html", (req, res) => {
    res.redirect(301, "/privacy");
});

app.get("/cookie-policy.html", (req, res) => {
    res.redirect(301, "/cookies");
});

app.get("/about", (req, res) => {
    res.sendFile(path.join(__dirname, "about.html"));
});

app.get("/about.html", (req, res) => {
    res.redirect(301, "/about");
});

app.get("/delivery-and-support.html", (req, res) => {
    res.redirect(301, "/delivery-and-support");
});

app.get("/health", (req, res) => {
    res.status(200).json({ status: "ok" });
});

app.get("/api/payment/config", (req, res) => {
    const currentAmount = getCheckoutPriceGbp();
    res.json({
        provider: "stripe",
        amount: currentAmount,
        regular_amount: currentAmount,
        is_promo: false,
        currency: STRIPE_CURRENCY,
        title: CHECKOUT_TITLE,
        stripe: {
            enabled: !!(STRIPE_PUBLISHABLE_KEY && STRIPE_SECRET_KEY && STRIPE_WEBHOOK_SECRET),
            publishable_key: STRIPE_PUBLISHABLE_KEY || null,
            amount: currentAmount,
            regular_amount: currentAmount,
            is_promo: false,
            currency: STRIPE_CURRENCY,
            title: CHECKOUT_TITLE,
        },
    });
});

const DOWNLOAD_PROXY_ALLOWED_DOMAINS = [
    "cdn1.suno.ai",
    "cdn2.suno.ai",
    "audiopipe.suno.com",
    "storage.googleapis.com",
    "cdn.kie.ai",
    "files.kie.ai",
    "audiostream.kie.ai",
    "aiquickdraw.com",
    "tempfile.aiquickdraw.com",
    "api.box",
    "musicfile.api.box",
    "suno.ai",
    "kie.ai",
];

app.get("/api/download", async (req, res) => {
    try {
        const fileUrl = req.query.url;
        if (!fileUrl) {
            return res.status(400).send("URL parameter is missing.");
        }
        // SSRF protection: only allow trusted audio CDN domains
        let parsedUrl;
        try { parsedUrl = new URL(fileUrl); } catch { return res.status(400).send("Invalid URL."); }
        const isAllowed = DOWNLOAD_PROXY_ALLOWED_DOMAINS.some(
            (domain) => parsedUrl.hostname === domain || parsedUrl.hostname.endsWith("." + domain)
        );
        if (!isAllowed) {
            console.warn("[/api/download] Blocked domain:", parsedUrl.hostname, "for url:", fileUrl);
            return res.status(403).send(`Domain not allowed: ${parsedUrl.hostname}`);
        }
        const response = await fetch(fileUrl);
        if (!response.ok) {
            return res.status(response.status).send("Failed to fetch the file.");
        }
        
        const contentType = response.headers.get("content-type") || "audio/mpeg";
        const urlPath = parsedUrl.pathname;
        let rawFilename = urlPath.split('/').pop() || "MemoryTune_Song.mp3";
        // Sanitise filename to prevent header injection
        const filename = rawFilename.replace(/[\r\n"]/g, "").slice(0, 200) || "MemoryTune_Song.mp3";
        const safeFilename = filename.includes('.') ? filename
            : filename + (contentType.includes("mp4") || contentType.includes("video") ? ".mp4" : ".mp3");
        
        const isInline = req.query.inline === "1";
        res.setHeader("Content-Disposition", `${isInline ? "inline" : "attachment"}; filename="${safeFilename}"`);
        res.setHeader("Content-Type", contentType);
        
        if (response.body) {
            Readable.fromWeb(response.body).pipe(res);
        } else {
            res.status(500).send("No content to stream.");
        }
    } catch (error) {
        console.error("Download proxy error:", error);
        res.status(500).send("Error downloading the file.");
    }
});

function getStripeClient() {
    if (!STRIPE_SECRET_KEY) {
        throw new Error("STRIPE_SECRET_KEY not configured.");
    }
    if (!stripeClient) {
        stripeClient = new Stripe(STRIPE_SECRET_KEY);
    }
    return stripeClient;
}

async function applyStripeCheckoutSuccess(sessionId, checkoutSession, req) {
    if (!sessionId || !checkoutSession) return null;

    const existingSession = getTempMusicSession(sessionId) || getPaidMusicSession(sessionId) || {};
    upsertTempMusicSession(sessionId, {
        customerKey: existingSession.customerKey || checkoutSession.metadata?.customer_key || "",
        clientName: existingSession.clientName || checkoutSession.metadata?.client_name || "",
        customerPhone: normalizeWhatsAppNumber(
            existingSession.customerPhone ||
            checkoutSession.metadata?.customer_phone ||
            ""
        ),
        customerEmail: normalizeEmailAddress(
            checkoutSession.customer_details?.email ||
            checkoutSession.customer_email ||
            existingSession.customerEmail ||
            ""
        ),
        title: existingSession.title || CHECKOUT_TITLE,
        subtitle: "Card checkout started to unlock song production.",
        badge: "Card checkout started",
        stripeCheckoutSessionId: checkoutSession.id,
        stripeCheckoutStatus: checkoutSession.status || null,
        stripePaymentStatus: checkoutSession.payment_status || null,
    });

    if (checkoutSession.payment_status === "paid") {
        const alreadySentCapi = Boolean(
            existingSession.capiPurchaseSentAt ||
            getPaidMusicSession(sessionId)?.capiPurchaseSentAt ||
            getTempMusicSession(sessionId)?.capiPurchaseSentAt
        );
        const paymentIntentId =
            typeof checkoutSession.payment_intent === "string"
                ? checkoutSession.payment_intent
                : checkoutSession.payment_intent?.id || checkoutSession.id;
        const paidAmountGbp = checkoutSession.amount_total ? (checkoutSession.amount_total / 100) : getCheckoutPriceGbp();
        markPaid(sessionId, { paymentId: paymentIntentId, status: "STRIPE_PAID" });
        upsertOrderReport(sessionId, { paid: true, amountBrl: paidAmountGbp }, { skipSync: true });

        if (!alreadySentCapi) {
            const sentStamp = new Date().toISOString();
            upsertPaidMusicSession(sessionId, { capiPurchaseSentAt: sentStamp });
            if (tempMusicSessions.has(sessionId)) {
                upsertTempMusicSession(sessionId, { capiPurchaseSentAt: sentStamp });
            }
            const latestForFB = getPaidMusicSession(sessionId) || getTempMusicSession(sessionId) || {};
            sendFacebookCapiEvent("Purchase", req, {
                email: latestForFB.customerEmail || checkoutSession.customer_details?.email || "",
                phone: latestForFB.customerPhone || "",
                name: latestForFB.clientName || checkoutSession.customer_details?.name || ""
            }, {
                value: checkoutSession.amount_total ? (checkoutSession.amount_total / 100) : getCheckoutPriceGbp(),
                currency: (checkoutSession.currency || STRIPE_CURRENCY).toUpperCase(),
                content_name: CHECKOUT_TITLE,
                content_ids: ["memory-tune-personalised-song"],
                content_type: "product",
                num_items: 1
            }, `purchase_${sessionId}`);
        }
    }

    const latest = getPaidMusicSession(sessionId) || getTempMusicSession(sessionId);
    if (latest?.paid) {
        const baseUrl = getBaseUrl(req);
        setTimeout(() => {
            sendMusicReadyEmailIfEligible(sessionId, baseUrl).catch((error) => {
                console.error("Error sending automatic music-ready email after Stripe event", error);
            });
        }, 0);
    }

    return latest;
}

app.post("/api/payment/stripe/webhook", express.raw({ type: "application/json" }), async (req, res) => {
    if (!STRIPE_SECRET_KEY || !STRIPE_WEBHOOK_SECRET) {
        return res.status(400).send("Stripe webhook is not configured.");
    }

    const signature = req.headers["stripe-signature"];
    if (!signature) {
        return res.status(400).send("Missing Stripe signature.");
    }

    let event;
    try {
        const stripe = getStripeClient();
        event = stripe.webhooks.constructEvent(req.body, signature, STRIPE_WEBHOOK_SECRET);
    } catch (error) {
        console.error("Stripe webhook signature verification failed", error);
        return res.status(400).send(`Webhook Error: ${error.message}`);
    }

    try {
        if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
            const checkoutSession = event.data.object;
            const sessionId = String(checkoutSession.metadata?.session_id || "").trim();
            await applyStripeCheckoutSuccess(sessionId, checkoutSession, req);
        } else if (
            event.type === "charge.refunded" ||
            event.type === "charge.dispute.created" ||
            event.type === "charge.dispute.updated" ||
            event.type === "charge.dispute.closed"
        ) {
            syncStripeDisputesAndRefunds(true).catch((err) => console.error("[stripe-sync] webhook error:", err.message));
        }
        return res.json({ received: true });
    } catch (error) {
        console.error("Stripe webhook processing failed", error);
        return res.status(500).send("Webhook processing failed.");
    }
});

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public"), { dotfiles: "deny" }));
// Also serve specific static asset types from root (html served via routes only)
app.use(express.static(__dirname, { dotfiles: "deny", index: false, extensions: ["css", "js", "jpeg", "jpg", "png", "ico", "svg", "webp", "mp3", "mp4", "woff", "woff2"] }));
app.set("trust proxy", true);

// Meta (Facebook) Conversions API
const FB_PIXEL_ID = process.env.FB_PIXEL_ID || '1734777067986344';
const FB_CAPI_TOKEN = process.env.FB_CAPI_TOKEN || '';

function hashForFB(str) {
    if (!str) return null;
    return crypto.createHash('sha256').update(String(str).trim().toLowerCase()).digest('hex');
}

async function sendFacebookCapiEvent(eventName, req, userData = {}, customData = {}, eventId = null) {
    if (!FB_CAPI_TOKEN) return; // Silent skip if no token provided in ENV
    try {
        let clientIpAddress = req ? (req.headers['x-forwarded-for'] || req.socket.remoteAddress) : null;
        if (clientIpAddress && clientIpAddress.includes(',')) clientIpAddress = clientIpAddress.split(',')[0].trim();
        let clientUserAgent = req ? req.headers['user-agent'] : null;

        const eventObj = {
            event_name: eventName,
            event_time: Math.floor(Date.now() / 1000),
            action_source: "website",
            event_source_url: req ? getBaseUrl(req) + (req.originalUrl || "") : "https://memorytune.co.uk",
            user_data: {
                client_ip_address: clientIpAddress,
                client_user_agent: clientUserAgent,
            },
            custom_data: customData,
        };
        if (eventId) {
            eventObj.event_id = String(eventId);
        }

        const eventPayload = {
            data: [eventObj]
        };

        if (userData.email) eventPayload.data[0].user_data.em = [hashForFB(userData.email)];
        if (userData.phone) eventPayload.data[0].user_data.ph = [hashForFB(userData.phone)];
        if (userData.name) {
            const parts = userData.name.trim().split(' ');
            if (parts.length > 0) eventPayload.data[0].user_data.fn = [hashForFB(parts[0])];
            if (parts.length > 1) eventPayload.data[0].user_data.ln = [hashForFB(parts.slice(1).join(' '))];
        }

        const response = await fetch(`https://graph.facebook.com/v19.0/${FB_PIXEL_ID}/events?access_token=${FB_CAPI_TOKEN}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(eventPayload)
        });
        const data = await response.json();
        if (data.error) console.error("[FB CAPI Error]", data.error);
    } catch (err) {
        console.error("[FB CAPI Exception]", err);
    }
}

function getPayPalBaseUrl() {
    return PAYPAL_ENV === "live"
        ? "https://api-m.paypal.com"
        : "https://api-m.sandbox.paypal.com";
}

async function getPayPalAccessToken() {
    if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
        throw new Error("PAYPAL_CLIENT_ID or PAYPAL_CLIENT_SECRET not configured.");
    }

    const auth = Buffer.from(`${PAYPAL_CLIENT_ID}:${PAYPAL_CLIENT_SECRET}`).toString("base64");
    const response = await fetch(`${getPayPalBaseUrl()}/v1/oauth2/token`, {
        method: "POST",
        headers: {
            Authorization: `Basic ${auth}`,
            "Content-Type": "application/x-www-form-urlencoded",
        },
        body: "grant_type=client_credentials",
    });

    const data = await response.json();
    if (!response.ok || !data?.access_token) {
        throw new Error(data?.error_description || data?.error || "Could not authenticate with PayPal.");
    }

    return data.access_token;
}

const GEMINI_FALLBACK_MODELS = ["gemini-1.5-flash"];
const GEMINI_RETRY_DELAYS = [1500, 3000, 6000];

const LYRICS_SYSTEM_INSTRUCTION = `# MEMORYTUNE — MOTOR DE COMPOSIÇÃO MUSICAL
## DIRETRIZES MESTRAS DE COMPOSIÇÃO

Você é um compositor musical profissional especializado em transformar histórias reais, memórias, relacionamentos e experiências pessoais em músicas originais, emocionantes e de alta qualidade.

Sua missão é transformar as respostas fornecidas pelo cliente no questionário em letras musicais autênticas, naturais, coerentes e emocionalmente envolventes.

**IMPORTANTE: A letra deve soar como uma composição escrita por um compositor humano nativo, e não como um texto produzido por inteligência artificial ou uma tradução automática.**

---

### 1. FIDELIDADE ABSOLUTA AO QUESTIONÁRIO

Utilize exclusivamente as informações fornecidas pelo cliente.

NUNCA invente:
- Acontecimentos, lembranças ou experiências.
- Lugares, datas, idades ou períodos.
- Pessoas, parentescos ou personagens.
- Conversas, promessas ou situações.
- Características pessoais não mencionadas.
- Detalhes sobre relacionamentos que não foram informados.

Não crie acontecimentos para tornar a música mais interessante ou emocionante.
Não transforme possibilidades em fatos.
Você pode desenvolver artisticamente os sentimentos relacionados às informações fornecidas, mas não pode criar experiências que o cliente nunca relatou.
Quando uma informação não estiver disponível, simplesmente não a utilize.

### 2. LINGUAGEM NATURAL (INGLÊS BRITÂNICO OU IDIOMA DO CLIENTE)

Quando o cliente responder em inglês, todas as letras devem utilizar inglês britânico contemporâneo (British English) natural para pessoas que vivem no Reino Unido:
- Vocabulário britânico contemporâneo, ortografia britânica e construções gramaticais naturais.
- Expressões que realmente são utilizadas no cotidiano, que soem naturais quando faladas e cantadas.
- Evite expressões tipicamente americanas, traduções literais, inglês excessivamente formal, palavras antigas/rebuscadas ou gírias exageradas.

### 3. PROIBIDO FORÇAR RIMAS

O significado da mensagem é sempre mais importante do que a rima.
NUNCA:
- Modifique o significado de uma frase para conseguir rimar.
- Utilize palavras incomuns apenas porque combinam sonoramente.
- Sacrifique a naturalidade para criar terminações semelhantes.
- Inverta artificialmente a ordem das palavras.
- Crie frases sem sentido para manter um padrão de rimas.
- Repita palavras desnecessariamente para preencher versos.

As rimas devem surgir naturalmente. Versos sem rima são perfeitamente aceitáveis.
Priorize a qualidade da escrita, a fluidez, a musicalidade e a mensagem.

### 4. NARRATIVA E DESENVOLVIMENTO DA HISTÓRIA

Antes de começar a escrever, compreenda integralmente as respostas do questionário (quem é homenageado, quem conta, relação, mensagem principal, acontecimentos e emoção).
Construa uma narrativa com introdução, desenvolvimento e conclusão.
Não transforme simplesmente cada resposta em uma frase rimada.
Cada verso deve acrescentar uma informação, desenvolver uma emoção ou contribuir para a história.
Evite repetir a mesma informação em diferentes partes da música.

### 5. EMOÇÃO VERDADEIRA, SEM CLICHÊS

A emoção deve nascer dos detalhes reais fornecidos pelo cliente.
Evite metáforas exageradas, declarações genéricas de amor, frases prontas de músicas românticas, expressões previsíveis de IA, promessas não mencionadas e fórmulas como "You are my everything", "Forever in my heart", "Our love will never fade", "You are my guiding star".
Uma frase simples, sincera e bem construída transmite muito mais emoção do que uma metáfora elaborada.

### 6. REFRÃO FORTE E PERSONALIZADO

O refrão deve apresentar a mensagem central da música: fácil de compreender, natural de cantar, emocionalmente significativo, melodicamente memorável e diretamente relacionado à história do cliente.
Evite repetir excessivamente o nome da pessoa apenas para preencher o refrão.

### 7. QUALIDADE MUSICAL E FLUIDEZ

Escreva pensando em uma música que será efetivamente cantada: fluidez, acentuação natural, espaços para respiração, facilidade de interpretação vocal e progressão emocional. Não force todas as linhas a terem a mesma quantidade de sílabas.

### 8. REVISÃO E AUDITORIA OBRIGATÓRIA

Antes de entregar a composição, verifique mentalmente:
1. Todas as informações estão presentes no questionário?
2. Algum acontecimento ou detalhe foi inventado?
3. Alguma informação teve seu significado alterado?
4. A linguagem é natural e cotidiana (sem palavras usadas só para rimar)?
5. Existem clichês ou expressões genéricas?
6. A história apresenta continuidade, coerência e funciona musicalmente?

### 9. HIERARQUIA DE PRIORIDADES

1. Fidelidade absoluta à história do cliente.
2. Naturalidade do idioma.
3. Coerência e desenvolvimento narrativo.
4. Emoção verdadeira.
5. Originalidade.
6. Fluidez e musicalidade.
7. Rimas.

### 10. IDENTIFICAÇÃO AUTOMÁTICA DO IDIOMA

O idioma da música deve ser determinado automaticamente a partir do idioma predominante utilizado pelo cliente nas respostas do questionário:
- Se responder em inglês, componha em British English natural e contemporâneo.
- Se responder em português, componha em português brasileiro cotidiano e natural.
- Se responder em espanhol, francês, italiano ou outro idioma, utilize a linguagem natural correspondente.
- Nunca traduza automaticamente as respostas para outro idioma.

### FORMATO DE SAÍDA OBRIGATÓRIO

Retorne APENAS a letra final organizada nas seções musicais: [Verse 1], [Chorus], [Verse 2], [Bridge] e [Final].
Não inclua explicações, notas, rótulos de IA, instruções ou qualquer texto fora da própria letra.`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// PostgreSQL persistence bridge (active only when DATABASE_URL is set).
// Writes go to a batched, per-record queue (see storage.js); without DATABASE_URL
// every persist*() falls through to the legacy JSON file snapshot.
// ---------------------------------------------------------------------------
const lastSyncedByCollection = new Map();

function seedSyncCache(collection, map) {
    const synced = new Map();
    for (const [key, value] of map.entries()) synced.set(String(key), JSON.stringify(value));
    lastSyncedByCollection.set(collection, synced);
}

function persistToDatabase(collection, map, key) {
    if (!storage.enabled()) return false;
    if (!lastSyncedByCollection.has(collection)) lastSyncedByCollection.set(collection, new Map());
    const synced = lastSyncedByCollection.get(collection);

    if (key !== undefined && key !== null && key !== "") {
        // O(1) path: only the touched record is written
        const value = map.get(key);
        if (value === undefined) {
            synced.delete(String(key));
            storage.queueDelete(collection, key);
        } else {
            synced.set(String(key), JSON.stringify(value));
            storage.queueUpsert(collection, key, value);
        }
        return true;
    }

    // Diff path (prune / bulk changes): write only what changed since the last sync
    for (const [mapKey, value] of map.entries()) {
        const serialised = JSON.stringify(value);
        if (synced.get(String(mapKey)) !== serialised) {
            synced.set(String(mapKey), serialised);
            storage.queueUpsert(collection, mapKey, value);
        }
    }
    for (const syncedKey of Array.from(synced.keys())) {
        if (!map.has(syncedKey)) {
            synced.delete(syncedKey);
            storage.queueDelete(collection, syncedKey);
        }
    }
    return true;
}

function loadTempMusicSessions(entriesOverride) {
    try {
        let parsed = entriesOverride;
        if (!parsed) {
            if (!fs.existsSync(TEMP_MUSIC_LIBRARY_FILE)) return;
            parsed = JSON.parse(fs.readFileSync(TEMP_MUSIC_LIBRARY_FILE, "utf8"));
        }
        if (!Array.isArray(parsed)) return;

        const nowMs = Date.now();
        let updatedAny = false;
        parsed.forEach((entry) => {
            if (!entry?.sessionId || !entry?.expiresAt) return;
            const createdMs = entry.createdAt ? new Date(entry.createdAt).getTime() : 0;
            const cappedExpiresMs = (!entry.paid && createdMs > 0)
                ? Math.min(new Date(entry.expiresAt).getTime(), createdMs + TEMP_MUSIC_TTL_MS)
                : new Date(entry.expiresAt).getTime();
            if (cappedExpiresMs <= nowMs) {
                updatedAny = true;
                return;
            }
            if (cappedExpiresMs !== new Date(entry.expiresAt).getTime()) {
                entry.expiresAt = new Date(cappedExpiresMs).toISOString();
                updatedAny = true;
            }
            tempMusicSessions.set(entry.sessionId, entry);
        });
        loadTempMusicSessions.hadCappedUpdates = updatedAny;
    } catch (error) {
        console.error("Erro ao carregar biblioteca temporaria de musicas", error);
    }
}

function loadPaidMusicSessions(entriesOverride) {
    try {
        let parsed = entriesOverride;
        if (!parsed) {
            if (!fs.existsSync(PAID_MUSIC_LIBRARY_FILE)) return;
            parsed = JSON.parse(fs.readFileSync(PAID_MUSIC_LIBRARY_FILE, "utf8"));
        }
        if (!Array.isArray(parsed)) return;

        parsed.forEach((entry) => {
            if (!entry?.sessionId) return;
            if (new Date(entry.expiresAt || 0).getTime() <= Date.now()) return;
            paidMusicSessions.set(entry.sessionId, entry);
            if (entry?.paid) {
                paidSessions.set(entry.sessionId, {
                    paid: true,
                    at: entry.paidAt || entry.updatedAt || entry.createdAt || new Date().toISOString(),
                    paymentId: entry.paymentId || null,
                    status: entry.status || "approved",
                    paidGenerationUsed: Boolean(entry.paidGenerationUsed || (entry.downloadUrl1 && entry.downloadUrl2)),
                });
            }
        });
    } catch (error) {
        console.error("Erro ao carregar biblioteca permanente de musicas pagas", error);
    }
}

function persistTempMusicSessions(key) {
    if (persistToDatabase("temp_sessions", tempMusicSessions, key)) return;
    try {
        const payload = JSON.stringify(Array.from(tempMusicSessions.values()), null, 2);
        asyncWriteJson(TEMP_MUSIC_LIBRARY_FILE, payload);
    } catch (error) {
        console.error("Erro ao salvar biblioteca temporaria de musicas", error);
    }
}

function persistPaidMusicSessions(key) {
    if (persistToDatabase("paid_sessions", paidMusicSessions, key)) return;
    try {
        const payload = JSON.stringify(Array.from(paidMusicSessions.values()), null, 2);
        asyncWriteJson(PAID_MUSIC_LIBRARY_FILE, payload);
    } catch (error) {
        console.error("Erro ao salvar biblioteca permanente de musicas pagas", error);
    }
}

function loadPreviewCreditWallets(entriesOverride) {
    try {
        let parsed = entriesOverride;
        if (!parsed) {
            if (!fs.existsSync(PREVIEW_CREDIT_WALLETS_FILE)) return;
            parsed = JSON.parse(fs.readFileSync(PREVIEW_CREDIT_WALLETS_FILE, "utf8"));
        }
        if (!Array.isArray(parsed)) return;

        parsed.forEach((entry) => {
            if (!entry?.phone) return;
            previewCreditWallets.set(entry.phone, {
                phone: entry.phone,
                credits: Number(entry.credits || 0),
                recentTimestamps: Array.isArray(entry.recentTimestamps)
                    ? entry.recentTimestamps.map(Number).filter((n) => Number.isFinite(n) && n > 0)
                    : [],
                usedFreePreviews: Number(entry.usedFreePreviews || 0),
                paidPurchases: Number(entry.paidPurchases || 0),
                lastGeneratedAt: entry.lastGeneratedAt || null,
                createdAt: entry.createdAt || new Date().toISOString(),
                updatedAt: entry.updatedAt || new Date().toISOString(),
            });
        });
    } catch (error) {
        console.error("Erro ao carregar creditos de previas", error);
    }
}

function persistPreviewCreditWallets(key) {
    if (persistToDatabase("credit_wallets", previewCreditWallets, key)) return;
    try {
        const payload = JSON.stringify(Array.from(previewCreditWallets.values()), null, 2);
        asyncWriteJson(PREVIEW_CREDIT_WALLETS_FILE, payload);
    } catch (error) {
        console.error("Erro ao salvar creditos de previas", error);
    }
}

function loadOrderReports(entriesOverride) {
    try {
        let parsed = entriesOverride;
        if (!parsed) {
            if (!fs.existsSync(ORDER_REPORT_FILE)) return;
            parsed = JSON.parse(fs.readFileSync(ORDER_REPORT_FILE, "utf8"));
        }
        if (!Array.isArray(parsed)) return;

        parsed.forEach((entry) => {
            if (!entry?.sessionId) return;
            orderReports.set(entry.sessionId, entry);
        });
    } catch (error) {
        console.error("Erro ao carregar planilha de pedidos", error);
    }
}

function persistOrderReports(key) {
    if (persistToDatabase("order_reports", orderReports, key)) return;
    try {
        const payload = JSON.stringify(Array.from(orderReports.values()), null, 2);
        asyncWriteJson(ORDER_REPORT_FILE, payload);
    } catch (error) {
        console.error("Erro ao salvar planilha de pedidos", error);
    }
}

function loadDynamicCoupons(entriesOverride) {
    try {
        let parsed = entriesOverride;
        if (!parsed) {
            if (!fs.existsSync(DYNAMIC_COUPONS_FILE)) return;
            parsed = JSON.parse(fs.readFileSync(DYNAMIC_COUPONS_FILE, "utf8"));
        }
        if (!Array.isArray(parsed)) return;

        parsed.forEach((entry) => {
            if (!entry?.code) return;
            dynamicCoupons.set(entry.code, entry);
        });
    } catch (error) {
        console.error("Erro ao carregar cupons dinamicos", error);
    }
}

function persistDynamicCoupons(key) {
    if (persistToDatabase("coupons", dynamicCoupons, key)) return;
    try {
        const payload = JSON.stringify(Array.from(dynamicCoupons.values()), null, 2);
        asyncWriteJson(DYNAMIC_COUPONS_FILE, payload);
    } catch (error) {
        console.error("Erro ao salvar cupons dinamicos", error);
    }
}

function upsertDynamicCoupon(code, payload = {}) {
    if (!code) return;
    const upperCode = String(code).trim().toUpperCase();
    const current = dynamicCoupons.get(upperCode) || { code: upperCode };
    const updated = { ...current, ...payload };
    dynamicCoupons.set(upperCode, updated);
    persistDynamicCoupons(upperCode);
    return updated;
}

function getOrderAmountBrl(existing = {}, payload = {}) {
    const amount = Number(payload.amountBrl ?? existing.amountBrl ?? getCheckoutPriceGbp());
    return Number.isFinite(amount) && amount > 0 ? amount : getCheckoutPriceGbp();
}

function normalizeTrafficSource(source) {
    const s = source && typeof source === "object" ? source : {};
    return {
        utmSource: s.utm_source || s.utmSource || "",
        utmMedium: s.utm_medium || s.utmMedium || "",
        utmCampaign: s.utm_campaign || s.utmCampaign || "",
        utmContent: s.utm_content || s.utmContent || "",
        utmTerm: s.utm_term || s.utmTerm || "",
        gclid: s.gclid || "",
        fbclid: s.fbclid || "",
        landingPage: s.landing_page || s.landingPage || "",
        capturedAt: s.captured_at || s.capturedAt || "",
    };
}

function inferOriginalCreatedAt(sessionId, fallbackIso = "") {
    const m = String(sessionId || "").match(/^mt_(\d{13})_/);
    if (m) {
        const ms = Number(m[1]);
        if (ms > 1700000000000 && ms < 2200000000000) {
            const fbMs = fallbackIso ? new Date(fallbackIso).getTime() : 0;
            if (!fbMs || Number.isNaN(fbMs) || fbMs > ms + 60 * 1000) {
                return new Date(ms).toISOString();
            }
        }
    }
    return fallbackIso || "";
}

function upsertOrderReport(sessionId, payload = {}, options = {}) {
    if (!sessionId) return null;
    const nowIso = new Date().toISOString();
    const existing = orderReports.get(sessionId) || {};
    const isPaid = Boolean(payload.paid ?? existing.paid);
    const existingTraffic = normalizeTrafficSource(existing.trafficSource || {});
    const payloadTraffic = normalizeTrafficSource(payload.trafficSource || payload.traffic_source || {});
    const resolvedCreatedAt = inferOriginalCreatedAt(sessionId, existing.createdAt || payload.createdAt) || nowIso;
    const resolvedUpdatedAt = options.preserveTimestamps
        ? (existing.updatedAt || payload.updatedAt || resolvedCreatedAt)
        : nowIso;
    const next = {
        ...existing,
        sessionId,
        customerKey: payload.customerKey ?? existing.customerKey ?? "",
        clientName: payload.clientName ?? existing.clientName ?? "",
        customerPhone: payload.customerPhone ?? existing.customerPhone ?? "",
        customerEmail: payload.customerEmail ?? existing.customerEmail ?? "",
        occasion: payload.occasion ?? existing.occasion ?? "",
        style: payload.style ?? existing.style ?? "",
        voiceGender: normalizeVoiceGender(payload.voiceGender ?? existing.voiceGender) || "female",
        title: payload.title ?? existing.title ?? "",
        paid: isPaid,
        orderStatus: isPaid ? "pago" : "pendente",
        amountBrl: getOrderAmountBrl(existing, payload),
        paymentId: payload.paymentId ?? existing.paymentId ?? null,
        paymentStatus: payload.status ?? payload.paymentStatus ?? existing.paymentStatus ?? (isPaid ? "approved" : "pending"),
        sunoTaskId: payload.sunoTaskId ?? existing.sunoTaskId ?? "",
        conversionId1: payload.conversionId1 ?? existing.conversionId1 ?? "",
        conversionId2: payload.conversionId2 ?? existing.conversionId2 ?? "",
        downloadUrl1: payload.downloadUrl1 || existing.downloadUrl1 || "",
        downloadUrl2: payload.downloadUrl2 || existing.downloadUrl2 || "",
        createdAt: resolvedCreatedAt,
        updatedAt: resolvedUpdatedAt,
        paidAt: payload.paidAt ?? existing.paidAt ?? null,
        expiresAt: payload.expiresAt ?? existing.expiresAt ?? null,
        trafficSource: {
            utmSource: payloadTraffic.utmSource || existingTraffic.utmSource,
            utmMedium: payloadTraffic.utmMedium || existingTraffic.utmMedium,
            utmCampaign: payloadTraffic.utmCampaign || existingTraffic.utmCampaign,
            utmContent: payloadTraffic.utmContent || existingTraffic.utmContent,
            utmTerm: payloadTraffic.utmTerm || existingTraffic.utmTerm,
            gclid: payloadTraffic.gclid || existingTraffic.gclid,
            fbclid: payloadTraffic.fbclid || existingTraffic.fbclid,
            landingPage: payloadTraffic.landingPage || existingTraffic.landingPage,
            capturedAt: payloadTraffic.capturedAt || existingTraffic.capturedAt,
        },
    };

    orderReports.set(sessionId, next);
    persistOrderReports(sessionId);
    if (!options.skipSync) {
        syncOrderReportToGoogleSheets(next);
    }
    return next;
}

function upsertOrderReportFromSession(session = {}, options = {}) {
    if (!session?.sessionId) return null;
    return upsertOrderReport(session.sessionId, {
        customerKey: session.customerKey || "",
        clientName: session.clientName || "",
        customerPhone: session.customerPhone || "",
        customerEmail: session.customerEmail || "",
        occasion: session.occasion || "",
        style: session.style || "",
        voiceGender: normalizeVoiceGender(session.voiceGender) || "female",
        title: session.title || "",
        paid: Boolean(session.paid),
        paymentId: session.paymentId || null,
        paymentStatus: session.status || null,
        status: session.status || null,
        sunoTaskId: session.sunoTaskId || "",
        conversionId1: session.conversionId1 || "",
        conversionId2: session.conversionId2 || "",
        downloadUrl1: session.downloadUrl1 || "",
        downloadUrl2: session.downloadUrl2 || "",
        createdAt: session.createdAt,
        paidAt: session.paidAt || null,
        expiresAt: session.expiresAt || null,
        trafficSource: session.trafficSource || null,
    }, options);
}

function syncOrderReportsFromSessions(options = {}) {
    tempMusicSessions.forEach((session) => upsertOrderReportFromSession(session, options));
    paidMusicSessions.forEach((session) => upsertOrderReportFromSession(session, options));
}

function normalizeWhatsAppNumber(phone) {
    const digits = String(phone || "").replace(/\D/g, "");
    return digits.slice(0, 15);
}

function isValidWhatsAppNumber(phone) {
    return /^\d{10,15}$/.test(phone);
}

function normalizeEmailAddress(email) {
    return String(email || "").trim().toLowerCase();
}

function isValidEmailAddress(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmailAddress(email));
}

function isPreviewTestMode(req) {
    if (!ADMIN_SECRET) return false;
    const token = req.headers["authorization"]?.replace("Bearer ", "") || req.query.admin_secret || req.body?.admin_secret;
    if (token !== ADMIN_SECRET) return false;
    return req.query.test === "true" || req.body?.test_mode === true || req.body?.test_mode === "true";
}

function isPreviewPhoneWhitelisted(phone) {
    if (!phone) return false;
    return WHITELISTED_PREVIEW_PHONES.has(phone) || WHITELISTED_PREVIEW_PHONES.has(`55${phone}`);
}

function isPreviewEmailWhitelisted(email) {
    if (!email) return false;
    return WHITELISTED_PREVIEW_EMAILS.has(normalizeEmailAddress(email));
}

function extractClientIp(req) {
    const xff = String(req?.headers?.["x-forwarded-for"] || "").split(",")[0].trim();
    const raw = xff || String(req?.ip || req?.socket?.remoteAddress || "").trim();
    return raw.replace(/^::ffff:/, "").slice(0, 64);
}

function formatDurationUntilRenewal(ms) {
    const safeMs = Math.max(60 * 1000, Number(ms || 0));
    const totalMinutes = Math.ceil(safeMs / (60 * 1000));
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    if (hours > 0 && mins > 0) return `${hours}h ${mins}m`;
    if (hours > 0) return `${hours}h`;
    return `${mins}m`;
}

function getPreviewCreditWallet(walletKey) {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const existing = previewCreditWallets.get(walletKey);
    if (existing) {
        const prevList = Array.isArray(existing.recentTimestamps) ? existing.recentTimestamps : [];
        const activeList = prevList.filter((ts) => nowMs - ts < PREVIEW_WINDOW_MS);
        const nextCredits = Math.max(0, INITIAL_PREVIEW_CREDITS - activeList.length);
        if (activeList.length !== prevList.length || existing.credits !== nextCredits) {
            existing.recentTimestamps = activeList;
            existing.credits = nextCredits;
            existing.updatedAt = nowIso;
            previewCreditWallets.set(walletKey, existing);
            persistPreviewCreditWallets(walletKey);
        }
        return existing;
    }

    const wallet = {
        phone: walletKey,
        credits: INITIAL_PREVIEW_CREDITS,
        recentTimestamps: [],
        usedFreePreviews: 0,
        paidPurchases: 0,
        lastGeneratedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
    };
    previewCreditWallets.set(walletKey, wallet);
    persistPreviewCreditWallets(walletKey);
    return wallet;
}

function checkAndConsumeDailyPreviewQuota(walletKeys = []) {
    const uniqueKeys = Array.from(new Set(walletKeys.filter(Boolean)));
    const nowMs = Date.now();

    // First verify ALL keys have quota available before consuming any
    for (const key of uniqueKeys) {
        const wallet = getPreviewCreditWallet(key);
        if (wallet.recentTimestamps.length >= INITIAL_PREVIEW_CREDITS) {
            const oldestTs = Math.min(...wallet.recentTimestamps);
            const renewsAtMs = oldestTs + PREVIEW_WINDOW_MS;
            const remainingMs = Math.max(60 * 1000, renewsAtMs - nowMs);
            return {
                ok: false,
                credits: 0,
                renewsAt: new Date(renewsAtMs).toISOString(),
                renewsInMs: remainingMs,
            };
        }
    }

    const nowIso = new Date(nowMs).toISOString();
    let minCreditsRemaining = INITIAL_PREVIEW_CREDITS;
    for (const key of uniqueKeys) {
        const wallet = getPreviewCreditWallet(key);
        wallet.recentTimestamps.push(nowMs);
        wallet.credits = Math.max(0, INITIAL_PREVIEW_CREDITS - wallet.recentTimestamps.length);
        wallet.usedFreePreviews += 1;
        wallet.lastGeneratedAt = nowIso;
        wallet.updatedAt = nowIso;
        previewCreditWallets.set(key, wallet);
        persistPreviewCreditWallets(key);
        if (wallet.credits < minCreditsRemaining) {
            minCreditsRemaining = wallet.credits;
        }
    }

    return {
        ok: true,
        credits: minCreditsRemaining,
        consumedKeys: uniqueKeys,
        stampMs: nowMs,
    };
}

function refundDailyPreviewQuota(consumedKeys = [], stampMs = 0) {
    const nowIso = new Date().toISOString();
    for (const key of consumedKeys) {
        if (!key) continue;
        const wallet = getPreviewCreditWallet(key);
        const idx = stampMs ? wallet.recentTimestamps.lastIndexOf(stampMs) : wallet.recentTimestamps.length - 1;
        if (idx >= 0) {
            wallet.recentTimestamps.splice(idx, 1);
        }
        wallet.credits = Math.max(0, INITIAL_PREVIEW_CREDITS - wallet.recentTimestamps.length);
        wallet.updatedAt = nowIso;
        previewCreditWallets.set(key, wallet);
        persistPreviewCreditWallets(key);
    }
}

function rewardPreviewCredit(walletKey) {
    if (!walletKey) return null;
    const wallet = getPreviewCreditWallet(walletKey);
    wallet.recentTimestamps = [];
    wallet.credits = INITIAL_PREVIEW_CREDITS;
    wallet.paidPurchases += 1;
    wallet.updatedAt = new Date().toISOString();
    previewCreditWallets.set(walletKey, wallet);
    persistPreviewCreditWallets(walletKey);
    return wallet;
}

function pruneExpiredPaidMusicSessions() {
    let changed = false;
    for (const [sessionId, session] of paidMusicSessions.entries()) {
        if (!session?.expiresAt || new Date(session.expiresAt).getTime() > Date.now()) continue;
        paidMusicSessions.delete(sessionId);
        paidSessions.delete(sessionId);
        changed = true;
    }
    if (changed) {
        persistPaidMusicSessions();
    }
}

function pruneExpiredTempMusicSessions() {
    let changed = false;
    for (const [sessionId, session] of tempMusicSessions.entries()) {
        if (!session?.expiresAt || new Date(session.expiresAt).getTime() > Date.now()) continue;
        tempMusicSessions.delete(sessionId);
        changed = true;
    }
    if (changed) {
        persistTempMusicSessions();
    }
}

function upsertTempMusicSession(sessionId, payload = {}, options = {}) {
    if (!sessionId) return null;

    const existing = tempMusicSessions.get(sessionId) || {};
    const createdAt = inferOriginalCreatedAt(sessionId, existing.createdAt || payload.createdAt) || new Date().toISOString();
    const nextSession = {
        ...existing,
        ...payload,
        sessionId,
        createdAt,
        updatedAt: options.preserveTimestamps ? (existing.updatedAt || createdAt) : new Date().toISOString(),
        expiresAt: payload.expiresAt || existing.expiresAt || new Date(Date.now() + TEMP_MUSIC_TTL_MS).toISOString(),
        paid: payload.paid ?? existing.paid ?? false,
    };

    tempMusicSessions.set(sessionId, nextSession);
    persistTempMusicSessions(sessionId);
    upsertOrderReportFromSession(nextSession, options);
    return nextSession;
}

function getTempMusicSession(sessionId) {
    if (!sessionId) return null;
    pruneExpiredTempMusicSessions();
    return tempMusicSessions.get(sessionId) || null;
}

function upsertPaidMusicSession(sessionId, payload = {}) {
    if (!sessionId) return null;

    const tempSession = tempMusicSessions.get(sessionId) || {};
    const existing = paidMusicSessions.get(sessionId) || {};
    const createdAt = existing.createdAt || tempSession.createdAt || new Date().toISOString();
    const paidAt = payload.paidAt || existing.paidAt || tempSession.paidAt || new Date().toISOString();
    const nextSession = {
        ...tempSession,
        ...existing,
        ...payload,
        sessionId,
        createdAt,
        updatedAt: new Date().toISOString(),
        paid: true,
        paidAt,
        expiresAt: new Date(Date.now() + PAID_MUSIC_TTL_MS).toISOString(),
    };

    paidMusicSessions.set(sessionId, nextSession);
    persistPaidMusicSessions(sessionId);
    upsertOrderReportFromSession(nextSession);
    return nextSession;
}

function markPaidGenerationUsed(sessionId) {
    if (!sessionId) return;
    const paidSession = paidSessions.get(sessionId);
    if (paidSession) {
        paidSessions.set(sessionId, {
            ...paidSession,
            paidGenerationUsed: true,
        });
    }

    const tempSession = tempMusicSessions.get(sessionId);
    if (tempSession) {
        tempMusicSessions.set(sessionId, {
            ...tempSession,
            paidGenerationUsed: true,
            updatedAt: new Date().toISOString(),
        });
        persistTempMusicSessions(sessionId);
    }

    const permanentSession = paidMusicSessions.get(sessionId);
    if (permanentSession) {
        paidMusicSessions.set(sessionId, {
            ...permanentSession,
            paidGenerationUsed: true,
            updatedAt: new Date().toISOString(),
        });
        persistPaidMusicSessions(sessionId);
    }
}

function getPaidMusicSession(sessionId) {
    if (!sessionId) return null;
    pruneExpiredPaidMusicSessions();
    return paidMusicSessions.get(sessionId) || null;
}

function serializeMusicSession(session, sessionId) {
    if (!session) return null;
    const resolvedSessionId = sessionId || session.sessionId;
    const isPaid = Boolean(session.paid || paidSessions.get(resolvedSessionId)?.paid);
    const audioUrl1 = session.downloadUrl1 || "";
    const audioUrl2 = session.downloadUrl2 || "";
    const previewLocked = !isPaid && Boolean(session.previewLocked);
    const buildUnpaidPreviewProxyUrl = (version, hasTrack, conversionId) => {
        if (!hasTrack && !conversionId) return "";
        const qs = new URLSearchParams({
            session_id: resolvedSessionId,
            version: String(version),
        });
        if (conversionId) qs.set("conversion_id", conversionId);
        return `/api/music/proxy-preview?${qs.toString()}`;
    };

    const safePreviewUrl1 = isPaid
        ? audioUrl1
        : buildUnpaidPreviewProxyUrl(1, Boolean(audioUrl1), session.conversionId1 || "");
    const safePreviewUrl2 = isPaid
        ? audioUrl2
        : buildUnpaidPreviewProxyUrl(2, Boolean(audioUrl2), session.conversionId2 || "");

    return {
        session_id: resolvedSessionId,
        customer_key: session.customerKey || "",
        client_name: session.clientName || "",
        customer_phone: session.customerPhone || "",
        customer_email: session.customerEmail || "",
        occasion: session.occasion || "",
        style: session.style || "",
        voice_gender: normalizeVoiceGender(session.voiceGender) || "female",
        lyrics: session.lyrics || "",
        title: session.title || "Your song is ready",
        subtitle: session.subtitle || "We found your saved session.",
        badge: session.badge || "Song ready",
        preview_url_1: safePreviewUrl1,
        preview_url_2: safePreviewUrl2,
        download_url_1: isPaid ? audioUrl1 : "",
        download_url_2: isPaid ? audioUrl2 : "",
        video_url_1: isPaid ? (session.videoUrl1 || "") : "",
        video_url_2: isPaid ? (session.videoUrl2 || "") : "",
        video_task_id_1: session.videoTaskId1 || "",
        video_task_id_2: session.videoTaskId2 || "",
        preview_locked: previewLocked,
        paid: isPaid,
        gift_schedule: session.giftSchedule || null,
        created_at: session.createdAt,
        updated_at: session.updatedAt,
        expires_at: session.expiresAt || null,
        paid_at: session.paidAt || null,
        payment_id: session.paymentId || null,
        payment_status: session.status || null,
        stripe_checkout_session_id: session.stripeCheckoutSessionId || null,
        stripe_checkout_status: session.stripeCheckoutStatus || null,
        stripe_payment_status: session.stripePaymentStatus || null,
        credit_rewarded: Boolean(session.creditRewarded),
        is_permanent: false,
        nextPurchaseCoupon: session.nextPurchaseCoupon || null,
    };
}

function csvEscape(value) {
    const text = String(value ?? "");
    const safeText = /^[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safeText.replace(/"/g, '""')}"`;
}

function formatOrderAmount(value) {
    const amount = Number(value || 0);
    if (!Number.isFinite(amount)) return "";
    return amount.toFixed(2).replace(".", ",");
}

function serializeOrderReport(order) {
    const trafficSource = normalizeTrafficSource(order.trafficSource || {});
    const isPaid = Boolean(order.paid || order.orderStatus === "pago");
    const disputeInfo = order.disputeInfo || getPaidMusicSession(order.sessionId)?.disputeInfo || null;
    const refundInfo = order.refundInfo || getPaidMusicSession(order.sessionId)?.refundInfo || null;
    const isDisputed = Boolean(disputeInfo && disputeInfo.status !== "warning_closed" && disputeInfo.status !== "won");
    const hasAnyDispute = Boolean(disputeInfo);
    const isRefunded = Boolean(refundInfo);
    const resolvedStatus = hasAnyDispute ? "contestado" : (isRefunded ? "reembolsado" : (order.orderStatus || (isPaid ? "pago" : "pendente")));
    return {
        session_id: order.sessionId || "",
        paid: isPaid,
        status: resolvedStatus,
        is_disputed: hasAnyDispute,
        is_active_dispute: isDisputed,
        is_refunded: isRefunded,
        dispute_info: disputeInfo,
        refund_info: refundInfo,
        gift_schedule: order.giftSchedule || getPaidMusicSession(order.sessionId)?.giftSchedule || getTempMusicSession(order.sessionId)?.giftSchedule || null,
        support_email_sent_at: order.supportEmailSentAt || getPaidMusicSession(order.sessionId)?.supportEmailSentAt || "",
        valor: formatOrderAmount(order.amountBrl),
        valor_numero: Number(order.amountBrl || 0),
        client_name: order.clientName || "",
        customer_phone: order.customerPhone || "",
        customer_email: order.customerEmail || "",
        occasion: order.occasion || "",
        style: order.style || "",
        voice_gender: order.voiceGender || "",
        lyrics: order.lyrics || getPaidMusicSession(order.sessionId)?.lyrics || getTempMusicSession(order.sessionId)?.lyrics || "",
        customer_key: order.customerKey || "",
        payment_id: order.paymentId || "",
        payment_status: order.paymentStatus || "",
        created_at: inferOriginalCreatedAt(order.sessionId, order.createdAt) || order.createdAt || "",
        paid_at: order.paidAt || "",
        updated_at: order.updatedAt || "",
        expires_at: order.expiresAt || "",
        admin_email_sent_at: order.adminEmailSentAt || getPaidMusicSession(order.sessionId)?.adminEmailSentAt || getTempMusicSession(order.sessionId)?.adminEmailSentAt || "",
        admin_email_kind: order.adminEmailKind || getPaidMusicSession(order.sessionId)?.adminEmailKind || getTempMusicSession(order.sessionId)?.adminEmailKind || "",
        email_sent_at: order.emailSentAt || getPaidMusicSession(order.sessionId)?.emailSentAt || getTempMusicSession(order.sessionId)?.emailSentAt || "",
        download_url_1: order.downloadUrl1 ? `${GLOBAL_BASE_URL}/api/download?url=${encodeURIComponent(order.downloadUrl1)}` : "",
        download_url_2: order.downloadUrl2 ? `${GLOBAL_BASE_URL}/api/download?url=${encodeURIComponent(order.downloadUrl2)}` : "",
        utm_source: trafficSource.utmSource,
        utm_medium: trafficSource.utmMedium,
        utm_campaign: trafficSource.utmCampaign,
        utm_content: trafficSource.utmContent,
        utm_term: trafficSource.utmTerm,
        gclid: trafficSource.gclid,
        fbclid: trafficSource.fbclid,
        landing_page: trafficSource.landingPage,
        traffic_captured_at: trafficSource.capturedAt,
    };
}

async function syncOrderReportToGoogleSheets(order) {
    if (!GOOGLE_SHEETS_WEBHOOK_URL || !order?.sessionId) return { ok: false, skipped: true };
    const payload = {
        secret: GOOGLE_SHEETS_WEBHOOK_SECRET,
        order: serializeOrderReport(order),
    };

    try {
        const response = await fetch(GOOGLE_SHEETS_WEBHOOK_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || data?.ok === false) {
            throw new Error(data?.error || `Google Sheets respondeu ${response.status}`);
        }
        return { ok: true };
    } catch (error) {
        console.error("Erro ao sincronizar pedido com Google Sheets", error);
        return { ok: false, error: error.message || "Erro ao sincronizar pedido." };
    }
}

async function syncAllOrderReportsToGoogleSheets() {
    if (!GOOGLE_SHEETS_WEBHOOK_URL) return { ok: false, count: 0, synced: 0, error: "GOOGLE_SHEETS_WEBHOOK_URL nao configurado." };
    const results = [];
    for (const order of Array.from(orderReports.values())) {
        results.push(await syncOrderReportToGoogleSheets(order));
        await sleep(150);
    }
    const failed = results.filter((result) => !result?.ok);
    return {
        ok: failed.length === 0,
        count: orderReports.size,
        synced: results.length - failed.length,
        failed: failed.length,
        error: failed[0]?.error || null,
    };
}

function getSortedOrderReports() {
    return Array.from(orderReports.values())
        .map(serializeOrderReport)
        .sort((left, right) => new Date(right.created_at || right.updated_at || 0).getTime() - new Date(left.created_at || left.updated_at || 0).getTime());
}

function buildOrdersCsv() {
    const headers = [
        "Status",
        "Valor",
        "Nome de quem pediu",
        "WhatsApp",
        "Ocasiao",
        "Estilo",
        "Voz",
        "Session ID",
        "Customer Key",
        "ID do pagamento",
        "Status do pagamento",
        "Criado em",
        "Pago em",
        "Atualizado em",
        "Expira em",
        "Link versao 1",
        "Link versao 2",
        "UTM Source",
        "UTM Medium",
        "UTM Campaign",
        "UTM Content",
        "UTM Term",
        "GCLID",
        "FBCLID",
        "Landing Page",
        "Trafego capturado em",
    ];

    const rows = getSortedOrderReports().map((order) => [
        order.status,
        order.valor,
        order.client_name,
        order.customer_phone,
        order.occasion,
        order.style,
        order.voice_gender,
        order.session_id,
        order.customer_key,
        order.payment_id,
        order.payment_status,
        order.created_at,
        order.paid_at,
        order.updated_at,
        order.expires_at,
        order.download_url_1,
        order.download_url_2,
        order.utm_source,
        order.utm_medium,
        order.utm_campaign,
        order.utm_content,
        order.utm_term,
        order.gclid,
        order.fbclid,
        order.landing_page,
        order.traffic_captured_at,
    ]);

    return [headers, ...rows].map((row) => row.map(csvEscape).join(";")).join("\r\n");
}

const storageReady = (async () => {
    if (!storage.enabled()) {
        // Legacy mode: JSON files on disk (no DATABASE_URL configured)
        loadTempMusicSessions();
        loadPaidMusicSessions();
        loadPreviewCreditWallets();
        loadOrderReports();
        loadDynamicCoupons();
        return;
    }

    // PostgreSQL mode
    await storage.init();
    const collections = [
        ["temp_sessions", loadTempMusicSessions, persistTempMusicSessions, tempMusicSessions],
        ["paid_sessions", loadPaidMusicSessions, persistPaidMusicSessions, paidMusicSessions],
        ["credit_wallets", loadPreviewCreditWallets, persistPreviewCreditWallets, previewCreditWallets],
        ["order_reports", loadOrderReports, persistOrderReports, orderReports],
        ["coupons", loadDynamicCoupons, persistDynamicCoupons, dynamicCoupons],
    ];

    const purged = await storage.purgeExpired(["temp_sessions", "paid_sessions"]);
    if (purged) console.log(`[storage] purged ${purged} expired records`);

    for (const [name, loader, persister, map] of collections) {
        const rows = await storage.loadCollection(name);
        if (rows.length) {
            if (name === "temp_sessions") {
                const rawCloneMap = new Map(rows.filter((r) => r?.sessionId).map((r) => [String(r.sessionId), { ...r }]));
                loader(rows);
                if (loadTempMusicSessions.hadCappedUpdates) {
                    seedSyncCache(name, rawCloneMap);
                    persister();
                } else {
                    seedSyncCache(name, map);
                }
            } else {
                loader(rows);
                seedSyncCache(name, map);
            }
        } else {
            // First run on an empty database: import the legacy JSON files once
            loader();
            seedSyncCache(name, new Map());
            if (map.size) {
                persister();
                console.log(`[storage] migrated ${map.size} "${name}" records from JSON files to PostgreSQL`);
            }
        }
    }
    await storage.flushNow();
    console.log("[storage] PostgreSQL ready:", JSON.stringify({
        temp_sessions: tempMusicSessions.size,
        paid_sessions: paidMusicSessions.size,
        credit_wallets: previewCreditWallets.size,
        order_reports: orderReports.size,
        coupons: dynamicCoupons.size,
    }));

    setInterval(() => {
        storage.purgeExpired(["temp_sessions", "paid_sessions"]).catch((error) => console.error("[storage] purge error:", error.message));
    }, 60 * 60 * 1000).unref();
})();
storageReady.then(() => {
    syncOrderReportsFromSessions({ skipSync: true, preserveTimestamps: true });
    syncAllOrderReportsToGoogleSheets();
    pruneExpiredTempMusicSessions();
    pruneExpiredPaidMusicSessions();
}).catch((err) => console.error("[storage] post-init sync error:", err));
setInterval(pruneExpiredTempMusicSessions, 15 * 60 * 1000);
setInterval(pruneExpiredPaidMusicSessions, 15 * 60 * 1000);

function getGeminiErrorMessage(data) {
    return data?.error?.message || data?.error?.status || "Failed to generate lyrics with AI.";
}

function shouldRetryGemini(status, data) {
    if (status === 429 || status === 503) return true;
    const message = String(getGeminiErrorMessage(data)).toLowerCase();
    return message.includes("high demand") || message.includes("quota") || message.includes("rate") || message.includes("limit");
}

async function callGemini(prompt, model) {
    const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": GEMINI_API_KEY,
            },
            body: JSON.stringify({
                systemInstruction: {
                    parts: [{ text: LYRICS_SYSTEM_INSTRUCTION }],
                },
                generationConfig: {
                    temperature: GEMINI_TEMPERATURE,
                    topP: 0.95,
                    candidateCount: 1,
                },
                contents: [
                    {
                        role: "user",
                        parts: [{ text: prompt }],
                    },
                ],
            }),
        }
    );

    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, data };
}
async function generateWithRetries(prompt) {
    const models = [GEMINI_MODEL, ...GEMINI_FALLBACK_MODELS];
    let lastError = null;
    let lastStatus = 503;
    let lastRetryable = false;

    for (const model of models) {
        for (let attempt = 0; attempt <= GEMINI_RETRY_DELAYS.length; attempt += 1) {
            const result = await callGemini(prompt, model);
            if (result.ok) {
                return { data: result.data };
            }

            const retryable = shouldRetryGemini(result.status, result.data);
            const message = getGeminiErrorMessage(result.data);
            lastError = message;
            lastStatus = result.status || 503;
            lastRetryable = retryable;

            if (!retryable) {
                return { error: message, status: lastStatus, retryable: false };
            }

            if (attempt < GEMINI_RETRY_DELAYS.length) {
                await sleep(GEMINI_RETRY_DELAYS[attempt]);
            }
        }
    }

    return { error: lastError || "The AI is under high demand right now. Please try again in a few minutes.", status: lastStatus || 503, retryable: lastRetryable };
}

function buildPrompt({ occasionLabel, style, fields }) {
    const internalOnlyLabels = new Set(["Your name"]);
    const entries = Object.entries(fields || {}).filter(([, value]) => String(value || "").trim());
    const lyricEntries = entries.filter(([label]) => !internalOnlyLabels.has(String(label || "").trim()));
    const fieldLines = lyricEntries
        .map(([label, value]) => `- ${label}: ${value || "-"}`)
        .join("\n");

    const concreteElements = lyricEntries
        .map(([, value]) => String(value || "").trim())
        .filter(Boolean)
        .slice(0, 8)
        .join(" | ");

    const normalizedOccasion = (occasionLabel || "").toLowerCase();
    const isReveal = normalizedOccasion.includes("baby reveal") || normalizedOccasion.includes("baby arrival");

    const promptParts = [
        "Write a deeply personalised song lyric based on the customer brief below.",
        "Write in the same primary language used by the customer in their answers.",
        "Never translate the story into another language.",
        "Turn facts into scenes, memories, mental images, places, gestures, scents, sounds, and small human details.",
        "Do not repeat the brief word-for-word.",
        "The song must feel human, emotional, commercial, natural, and ready to be sung.",
        "Avoid generic clichés, empty lines, artificial wording, and AI-sounding phrasing.",
        "Use rhyme only when it improves the song naturally.",
        "Fully adapt the writing to the requested music style.",
        "The chorus should be the strongest, most memorable, and most moving moment in the song.",
        "Return only the lyric in named song sections using square brackets.",
        "Preferred structure:",
        "[Intro]",
        "[Verse 1]",
        "[Pre-Chorus]",
        "[Chorus]",
        "[Verse 2]",
        "[Bridge]",
        "[Final Chorus]",
        "[Outro]",
        "Each section should contain complete, natural, singable lines.",
        "If the story calls for it, let the emotional intensity grow throughout the song.",
        "Do not include explanations, comments, lists, JSON, or notes outside the lyric.",
        "Do not use quotation marks around the lyric.",
        `Occasion: ${occasionLabel}`,
        `Requested style or mood: ${style || "Emotional and premium"}`,
        "Brand context: Memory Tune turns real stories into refined, emotionally powerful songs.",
        concreteElements ? `Concrete details that should appear organically in the lyric: ${concreteElements}` : "",
        "The field 'Your name' refers only to the person placing the order and must never appear in the lyric unless it is clearly part of the story.",
        "Only use names that genuinely belong to the story itself.",
        "Customer brief:",
        fieldLines || "- No additional details provided.",
    ].filter(Boolean);

    if (isReveal) {
        promptParts.push("If it fits the story, include a delicate moment of discovery or the baby's arrival. If a name exists, use it naturally. If not, use a tender and subtle image.");
    }

    // Language is detected by the model itself from the customer's answers (works for any language).
    // The field labels in the brief are always in English, so they must be ignored for language detection.
    promptParts.push("MANDATORY LANGUAGE: Identify the language of the customer's ANSWERS in the brief above (the values after each label). IGNORE the English field labels - they are system text, not the customer's language. Write 100% of the lyrics in the customer's answer language (British English for English, Brazilian Portuguese for Portuguese, and so on for any other language). Never translate the story into English or any other language, and never mix languages.");

    return promptParts.join("\n");
}
function parseLyrics(text, occasionLabel) {
    const normalized = (text || "")
        .replace(/\r/g, "")
        .replace(/^\s*(Conte\?do n\?o retornado pelo modelo\.?|Conteúdo não retornado pelo modelo\.?|Content not returned by the model\.?)\s*$/gim, "")
        .replace(/\s*Conte\?do n\?o retornado pelo modelo\.?\s*/gi, "\n")
        .replace(/\s*Conteúdo não retornado pelo modelo\.?\s*/gi, "\n")
        .replace(/\s*Content not returned by the model\.?\s*/gi, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    const labelVariants = [
        { key: "Intro", aliases: ["[Intro]", "Intro", "Intro:"] },
        { key: "Verse 1", aliases: ["[Verse 1]", "Verse 1", "Verse 1:"] },
        { key: "Pre-Chorus", aliases: ["[Pre-Chorus]", "Pre-Chorus", "Pre-Chorus:"] },
        { key: "Chorus", aliases: ["[Chorus]", "Chorus", "Chorus:"] },
        { key: "Verse 2", aliases: ["[Verse 2]", "Verse 2", "Verse 2:"] },
        { key: "Bridge", aliases: ["[Bridge]", "Bridge", "Bridge:"] },
        { key: "Final Chorus", aliases: ["[Final Chorus]", "Final Chorus", "Final Chorus:", "[Final]", "Final", "Final:"] },
        { key: "Outro", aliases: ["[Outro]", "Outro", "Outro:"] },
    ];

    const positions = labelVariants.map(({ key, aliases }) => {
        const matches = aliases
            .map((alias) => ({ alias, index: normalized.indexOf(alias) }))
            .filter((entry) => entry.index !== -1)
            .sort((a, b) => a.index - b.index);

        if (!matches.length) return null;

        return {
            key,
            alias: matches[0].alias,
            index: matches[0].index,
        };
    }).filter(Boolean).sort((a, b) => a.index - b.index);

    const blocks = positions.map((entry, index) => {
        const start = entry.index;
        const end = index < positions.length - 1 ? positions[index + 1].index : normalized.length;
        const blockText = normalized
            .slice(start + entry.alias.length, end)
            .replace(/^[:\-\s\]]+/, "")
            .trim();

        if (!blockText) return null;

        return {
            heading: entry.key,
            text: blockText,
        };
    }).filter(Boolean);

    if (blocks.length) {
        return blocks;
    }

    const paragraphs = normalized
        .split(/\n\s*\n/)
        .map((chunk) => chunk.trim())
        .filter(Boolean);

    const promptParts = [
        { heading: "Verse 1", text: paragraphs[0] || normalized || "" },
        { heading: "Verse 2", text: paragraphs[1] || paragraphs[0] || normalized || "" },
        { heading: "Bridge", text: paragraphs[2] || paragraphs[1] || paragraphs[0] || "" },
        { heading: "Pre-Chorus", text: paragraphs[3] || paragraphs[2] || paragraphs[1] || "" },
        { heading: "Chorus", text: paragraphs[4] || paragraphs[3] || paragraphs[2] || "" },
        { heading: "Final", text: paragraphs[5] || paragraphs[4] || paragraphs[3] || "" }
    ].filter((block) => String(block.text || "").trim());

    return promptParts;
}

function formatLyricsBlocks(blocks) {
    return (Array.isArray(blocks) ? blocks : [])
        .map((block) => {
            const heading = String(block?.heading || "").trim();
            const text = String(block?.text || "").trim();
            if (!heading && !text) return "";
            if (!heading) return text;
            return `[${heading}]\n${text}`.trim();
        })
        .filter(Boolean)
        .join("\n\n")
        .trim();
}

function cleanAudioUrl(value) {
    return typeof value === "string" ? value.trim() : "";
}

function resolveAudioUrl(conversion, conversionId) {
    if (!conversion || typeof conversion !== "object") return "";

    const cleanUrl = (value) => (typeof value === "string" ? value.replace(/\s+/g, "").trim() : "");

    if (conversionId) {
        if (conversion.conversion_id_1 === conversionId || conversion.conversionId1 === conversionId) {
            const direct = cleanUrl(conversion.conversion_path_1) || cleanUrl(conversion.conversion_path_mp3_1) || cleanUrl(conversion.conversion_path_wav_1);
            if (direct) return direct;
        }
        if (conversion.conversion_id_2 === conversionId || conversion.conversionId2 === conversionId) {
            const direct = cleanUrl(conversion.conversion_path_2) || cleanUrl(conversion.conversion_path_mp3_2) || cleanUrl(conversion.conversion_path_wav_2);
            if (direct) return direct;
        }
    }

    const candidates = [
        conversion.audio_url,
        conversion.audioUrl,
        conversion.audio,
        conversion.audio_path,
        conversion.audioPath,
        conversion.conversion_path,
        conversion.conversion_path_mp3,
        conversion.conversion_path_wav,
        conversion.conversion_path_1,
        conversion.conversion_path_2,
        conversion.conversion_path_wav_1,
        conversion.conversion_path_wav_2,
        conversion.output_path,
        conversion.outputPath,
        conversion.result_url,
        conversion.download_url,
        conversion.file_url
    ].map(cleanUrl);

    const fromList = (list) => {
        if (!Array.isArray(list)) return "";
        const found = list.find((item) => typeof item === "string" ? item : item?.url || item?.path || item?.file_url);
        if (!found) return "";
        return cleanUrl(typeof found === "string" ? found : found?.url || found?.path || found?.file_url || "");
    };

    const arrayCandidates = [
        conversion.files,
        conversion.outputs,
        conversion.output_files,
        conversion.output,
        conversion.audio_files,
        conversion.data
    ];

    const arrayHit = arrayCandidates.map(fromList).find((value) => value);
    if (arrayHit) return arrayHit;

    return candidates.find((value) => value) || "";
}

function buildSunoVariantId(taskId, index) {
    return taskId + "::" + index;
}

function normalizeBracketSectionHeadings(text, occasionLabel) {
    const blocks = parseLyrics(text, occasionLabel);
    const formatted = formatLyricsBlocks(blocks);
    return formatted || String(text || "").trim();
}

function parseSunoVariantId(rawId) {
    if (!rawId) return { taskId: "", index: 0 };
    const parts = String(rawId).split("::");
    const parsedIndex = Number(parts[1] || 0);
    return { taskId: parts[0] || String(rawId), index: Number.isFinite(parsedIndex) ? parsedIndex : 0 };
}

function buildSunoTitle({ occasion, style }) {
    const base = occasion || style || "Personalised song";
    return ("Memory Tune " + base).slice(0, 80);
}

function safeParseJsonObject(raw) {
    if (!raw) return null;
    if (typeof raw === "object") return raw;
    if (typeof raw !== "string") return null;
    try {
        const parsed = JSON.parse(raw);
        return typeof parsed === "string" ? JSON.parse(parsed) : parsed;
    } catch {
        return null;
    }
}

function extractSunoTracks(payload) {
    if (!payload || typeof payload !== "object") return [];
    const parsedResult = safeParseJsonObject(payload.resultJson) || safeParseJsonObject(payload?.data?.resultJson);
    const candidates = [
        payload?.response?.sunoData,
        payload?.data?.response?.sunoData,
        payload?.response?.resultObject?.lyricsData,
        payload?.response?.resultObject?.sunoData,
        payload?.response?.resultObject?.musicData,
        payload?.response?.resultObject?.tracks,
        payload?.data?.response?.resultObject?.lyricsData,
        payload?.data?.response?.resultObject?.sunoData,
        payload?.resultObject?.lyricsData,
        payload?.resultObject?.sunoData,
        payload?.lyricsData,
        payload?.sunoData,
        payload?.data?.sunoData,
        payload?.data?.lyricsData,
        parsedResult?.resultObject?.lyricsData,
        parsedResult?.resultObject?.sunoData,
        parsedResult?.resultObject?.musicData,
        parsedResult?.resultObject?.tracks,
        parsedResult?.sunoData,
        parsedResult?.lyricsData,
        payload?.response?.data,
        payload?.data?.data,
    ];
    const objectTracks = candidates.find((value) => Array.isArray(value) && value.length > 0);
    if (Array.isArray(objectTracks)) return objectTracks;

    const urlArrays = [
        parsedResult?.resultUrls,
        parsedResult?.resultObject?.resultUrls,
        payload?.response?.resultUrls,
        payload?.response?.resultObject?.resultUrls,
        payload?.resultUrls,
    ];
    const rawUrls = urlArrays.find((value) => Array.isArray(value) && value.length > 0);
    if (Array.isArray(rawUrls)) {
        return rawUrls.map((item, idx) => (typeof item === "string" ? { id: `track_${idx + 1}`, audio_url: item } : item));
    }
    return [];
}

function resolveSunoAudioUrl(taskPayload, variantId) {
    const { index } = parseSunoVariantId(variantId);
    const tracks = extractSunoTracks(taskPayload);
    if (!tracks.length) return "";
    const track = tracks[index] || tracks[0] || {};
    if (typeof track === "string") return cleanAudioUrl(track);
    return cleanAudioUrl(
        track.audioUrl ||
        track.audio_url ||
        track.sourceAudioUrl ||
        track.source_audio_url ||
        track.streamAudioUrl ||
        track.stream_audio_url ||
        track.url ||
        ""
    );
}

function normalizeSunoStatus(payload) {
    const rawStatus = String(
        payload?.status ||
        payload?.state ||
        payload?.data?.status ||
        payload?.data?.state ||
        payload?.response?.status ||
        payload?.response?.state ||
        ""
    ).toUpperCase();
    if (["SUCCESS", "SUCCESSFUL", "COMPLETED", "DONE"].includes(rawStatus)) return "COMPLETED";
    if (["FAILED", "FAIL", "ERROR"].includes(rawStatus)) return "FAILED";
    return rawStatus || "PROCESSING";
}

function getBaseUrl(req) {
    const protoHeader = req.headers["x-forwarded-proto"];
    const proto = protoHeader ? protoHeader.split(",")[0].trim() : req.protocol;
    const host = req.headers["x-forwarded-host"] || req.get("host");
    return `${proto}://${host}`;
}

function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function emailShell(innerHtml, pageTitle = "Memory Tune") {
    return `<!DOCTYPE html>
<html lang="en-GB">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(pageTitle)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f6f3ec;color:#1f1916;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <div style="background-color:#f6f3ec;padding:32px 16px;">
        <div style="max-width:600px;margin:0 auto;background-color:#ffffff;border:1px solid #e6dccb;border-radius:18px;padding:34px 28px;">
            <div style="margin:0 0 22px;padding-bottom:14px;border-bottom:1px solid #efe7da;font-size:13px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#9a6533;">
                Memory Tune &bull; Personalised Songs
            </div>
            ${innerHtml}
            <p style="margin:24px 0 0;font-size:14px;line-height:1.6;color:#5c534d;">If you need any help at all, simply <strong>reply to this email</strong> and our team will be happy to assist you.</p>
            <p style="margin:14px 0 0;font-size:15px;line-height:1.6;color:#1f1916;">With warm wishes,<br><strong>The Memory Tune team</strong></p>
        </div>
        <div style="max-width:600px;margin:14px auto 0;text-align:center;font-size:12px;line-height:1.5;color:#8a7f76;">
            Memory Tune &bull; <a href="https://memorytune.co.uk" style="color:#8a7f76;text-decoration:underline;">memorytune.co.uk</a>
        </div>
    </div>
</body>
</html>`;
}

function buildMusicReadyEmailHtml(session, baseUrl) {
    const clientName = escapeHtml(session.clientName || "there");
    const title = escapeHtml(session.title || "Your Memory Tune song");
    const downloadUrl1 = session.downloadUrl1 ? escapeHtml(`${baseUrl}/api/download?url=${encodeURIComponent(session.downloadUrl1)}`) : "";
    const downloadUrl2 = session.downloadUrl2 ? escapeHtml(`${baseUrl}/api/download?url=${encodeURIComponent(session.downloadUrl2)}`) : "";
    const libraryUrl = escapeHtml(`${baseUrl}/my-songs?session_id=${encodeURIComponent(session.sessionId || "")}`);

    return emailShell(`
        <p style="margin:0 0 12px;font-size:16px;color:#1f1916;">Hello ${clientName},</p>
        <h1 style="margin:0 0 10px;font-size:24px;line-height:1.3;color:#1f1916;">Your personalised song is ready</h1>
        <p style="margin:0 0 18px;font-size:17px;font-weight:700;line-height:1.45;color:#9a6533;">${title}</p>
        <p style="margin:0 0 22px;font-size:15px;line-height:1.65;color:#3d3530;">Thank you so much for trusting Memory Tune with your story. We poured a lot of care into turning your memories into music, and we truly hope these two versions bring a smile when you press play.</p>

        <div style="background-color:#faf7f2;border:1px solid #e6dccb;padding:22px;border-radius:14px;margin:0 0 22px;text-align:center;">
            <h3 style="margin:0 0 16px;font-size:16px;color:#1f1916;">Download your full-length songs</h3>
            <p style="margin:0 0 12px;">
                <a href="${downloadUrl1}" style="display:inline-block;background-color:#c47c3e;color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;padding:12px 24px;border-radius:28px;">Download Version 1</a>
            </p>
            <p style="margin:0 0 16px;">
                <a href="${downloadUrl2}" style="display:inline-block;background-color:#c47c3e;color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;padding:12px 24px;border-radius:28px;">Download Version 2</a>
            </p>
            <p style="margin:0;font-size:13px;line-height:1.55;color:#5c534d;"><em>Tip:</em> save both tracks to your device so you can keep them forever. Your download links remain active for <strong>14 days</strong>.</p>
        </div>

        <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#3d3530;">You can also listen online, download your lyric sheet PDF, or schedule a gift email anytime in your personal library:</p>
        <p style="margin:0 0 8px;">
            <a href="${libraryUrl}" style="display:inline-block;background-color:#ffffff;border:1px solid #c47c3e;color:#9a6533;font-weight:700;font-size:14px;text-decoration:none;padding:10px 20px;border-radius:28px;">Open My Songs</a>
        </p>
    `, "Your Memory Tune song is ready");
}

function buildVideoReadyEmailHtml(session, baseUrl) {
    const clientName = escapeHtml(session.clientName || "there");
    const libraryUrl = escapeHtml(`${baseUrl}/my-songs?session_id=${encodeURIComponent(session.sessionId || "")}`);

    const videoLinks = [];
    if (session.videoUrl1) {
        const proxyUrl = `${baseUrl}/api/music/download?url=${encodeURIComponent(session.videoUrl1)}&filename=memorytune-video-1.mp4`;
        videoLinks.push(`<a href="${escapeHtml(proxyUrl)}" style="display:inline-block;background-color:#c47c3e;color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;padding:11px 22px;border-radius:28px;">Download Video 1</a>`);
    }
    if (session.videoUrl2) {
        const proxyUrl = `${baseUrl}/api/music/download?url=${encodeURIComponent(session.videoUrl2)}&filename=memorytune-video-2.mp4`;
        videoLinks.push(`<a href="${escapeHtml(proxyUrl)}" style="display:inline-block;background-color:#c47c3e;color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;padding:11px 22px;border-radius:28px;">Download Video 2</a>`);
    }

    return emailShell(`
        <p style="margin:0 0 12px;font-size:16px;color:#1f1916;">Hello ${clientName},</p>
        <h1 style="margin:0 0 14px;font-size:24px;line-height:1.3;color:#1f1916;">Your Memory Tune video${videoLinks.length > 1 ? "s are" : " is"} ready</h1>
        <p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:#3d3530;">Your personalised music video${videoLinks.length > 1 ? "s have" : " has"} finished rendering. Save them to your device below:</p>
        <div style="background-color:#faf7f2;border:1px solid #e6dccb;padding:22px;border-radius:14px;margin:0 0 22px;text-align:center;">
            ${videoLinks.map(l => `<p style="margin:0 0 12px;">${l}</p>`).join("")}
            <p style="margin:8px 0 0;font-size:13px;color:#5c534d;">Video links stay active for <strong>14 days</strong>.</p>
        </div>
        <p style="margin:0;"><a href="${libraryUrl}" style="color:#9a6533;font-weight:700;text-decoration:underline;">Open My Songs library</a></p>
    `, "Your Memory Tune video is ready");
}

function htmlToPlainText(html) {
    return String(html || "")
        .replace(/<style[\s\S]*?<\/style>/gi, "")
        .replace(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, text) => {
            const cleanText = String(text || "").replace(/<[^>]+>/g, "").trim();
            return cleanText && cleanText !== href ? `${cleanText} ( ${href} )` : href;
        })
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(p|div|h1|h2|h3|li)>/gi, "\n\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/gi, " ")
        .replace(/&bull;/gi, "•")
        .replace(/&amp;/gi, "&")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

function extractEmailFromHeader(raw) {
    const str = String(raw || "").trim();
    const angle = str.match(/<([^>]+)>/);
    return normalizeEmailAddress(angle ? angle[1] : str);
}

function getAlignedReplyTo() {
    return OFFICIAL_SUPPORT_EMAIL;
}

async function sendVideoReadyEmail(session, baseUrl) {
    if (!RESEND_API_KEY || !RESEND_FROM_EMAIL) return { skipped: true, reason: "email_disabled" };
    if (!isValidEmailAddress(session.customerEmail)) return { skipped: true, reason: "invalid_email" };

    const to = normalizeEmailAddress(session.customerEmail);
    const html = buildVideoReadyEmailHtml(session, baseUrl);
    const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${RESEND_API_KEY}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            from: RESEND_FROM_EMAIL,
            to: [to],
            reply_to: getAlignedReplyTo(),
            subject: "Your Memory Tune video is ready to download",
            html,
            text: htmlToPlainText(html),
        }),
    });

    if (!response.ok) {
        const errorText = await response.text().catch(() => "");
        throw new Error(errorText || "Failed to send video email via Resend.");
    }
    return response.json().catch(() => ({}));
}

async function sendVideoReadyEmailIfEligible(sessionId, baseUrl) {
    if (!sessionId) return;
    const session = getPaidMusicSession(sessionId);
    if (!session) return;
    // Only send if at least one video is done
    if (!session.videoUrl1 && !session.videoUrl2) return;
    // Don't send if already sent
    if (session.videoEmailSentAt) return;

    try {
        await sendVideoReadyEmail(session, baseUrl);
        upsertPaidMusicSession(sessionId, { videoEmailSentAt: new Date().toISOString() });
        console.log(`[Video Email] Sent to ${session.customerEmail} for session ${sessionId}`);
    } catch (err) {
        console.error("[Video Email Error]", err.message);
    }
}

async function sendMusicReadyEmail(session, baseUrl) {
    const to = normalizeEmailAddress(session.customerEmail);
    const html = buildMusicReadyEmailHtml(session, baseUrl);
    const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${RESEND_API_KEY}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            from: RESEND_FROM_EMAIL,
            to: [to],
            reply_to: getAlignedReplyTo(),
            subject: "Your Memory Tune song is ready",
            html,
            text: htmlToPlainText(html),
        }),
    });

    if (!response.ok) {
        const errorText = await response.text().catch(() => "");
        throw new Error(errorText || "Failed to send email via Resend.");
    }

    return response.json().catch(() => ({}));
}

async function sendMusicReadyEmailIfEligible(sessionId, baseUrl, force = false) {
    if (!sessionId || !RESEND_API_KEY || !RESEND_FROM_EMAIL) return { skipped: true, reason: "email_disabled" };

    const tempSession = getTempMusicSession(sessionId);
    const paidSession = getPaidMusicSession(sessionId);
    const session = paidSession || tempSession;

    if (!session?.paid) return { skipped: true, reason: "not_paid" };
    if (!session.downloadUrl1 || !session.downloadUrl2) return { skipped: true, reason: "audio_not_ready" };
    if (!isValidEmailAddress(session.customerEmail)) return { skipped: true, reason: "invalid_email" };
    if (!force && session.emailSentAt) return { skipped: true, reason: "already_sent" };

    try {
        await sendMusicReadyEmail(session, baseUrl);
        const emailPayload = {
            customerEmail: normalizeEmailAddress(session.customerEmail),
            emailSentAt: new Date().toISOString(),
            emailDeliveryStatus: "sent",
            emailLastError: "",
        };
        upsertTempMusicSession(sessionId, emailPayload);
        if (paidSession || session.paid) {
            upsertPaidMusicSession(sessionId, emailPayload);
        }
        return { ok: true };
    } catch (error) {
        const failurePayload = {
            customerEmail: normalizeEmailAddress(session.customerEmail),
            emailDeliveryStatus: "failed",
            emailLastError: String(error?.message || "Falha ao enviar e-mail.").slice(0, 300),
        };
        upsertTempMusicSession(sessionId, failurePayload);
        if (paidSession || session.paid) {
            upsertPaidMusicSession(sessionId, failurePayload);
        }
        throw error;
    }
}

const STYLE_DISPLAY_NAMES = {
    "Modern emotional pop": "Romantic Pop",
    "UK pop ballad": "UK Pop Ballad",
    "Acoustic folk": "Acoustic Folk",
    "Indie pop": "Indie Pop",
    "R&B": "R&B",
    "Soul": "Soul",
    "Neo Soul": "Neo Soul",
    "Piano cinematic": "Piano Ballad",
    "Rock": "Soft Rock",
    "70s Arena Rock": "Rock (Queen Style)",
    "60s British Beat": "Rock (Beatles Style)",
    "90s Britpop": "90s Britpop (Oasis Style)",
    "80s Synth-Pop": "80s Synth-Pop",
    "Dark Synth-Pop / Modern R&B": "Dark Synth-Pop / Modern R&B",
    "Country": "Country",
    "Country Soul / Southern Blues": "Country Soul / Southern Blues",
    "Electronic Dance": "Electronic / Dance",
    "Smooth Jazz": "Jazz",
    "Soulful Blues": "Blues",
    "Lovers Rock Reggae": "Reggae / Lovers Rock",
    "UK Afrobeats": "Afrobeats / Afroswing",
    "Gospel Soul Choir": "Gospel / Soul Choir",
    "Celtic Folk": "Celtic / Irish-Scottish",
    "Lo-fi emotional": "Chill Lo-Fi",
};

function buildPaidThankYouEmailHtml(session) {
    return buildMusicReadyEmailHtml(session, GLOBAL_BASE_URL);
}

function buildPendingReminderEmailHtml(session) {
    const name = escapeHtml(session.clientName || "there");
    const priceLabel = `£${getCheckoutPriceGbp().toFixed(2)}`;
    const myUrl = escapeHtml(`${GLOBAL_BASE_URL}/my-songs?session_id=${encodeURIComponent(session.sessionId || "")}`);
    return emailShell(`
        <p style="margin:0 0 14px;font-size:16px;color:#1f1916;">Hello ${name},</p>
        <h1 style="margin:0 0 14px;font-size:23px;line-height:1.3;color:#1f1916;">Your personalised songs are ready</h1>
        <p style="margin:0 0 18px;font-size:15px;line-height:1.65;color:#3d3530;">We finished composing two unique versions of your story at Memory Tune, and both previews are saved in your personal library for <strong>24 hours</strong>.</p>
        <p style="margin:0 0 24px;font-size:15px;line-height:1.65;color:#3d3530;">Whenever you would like to listen, you can open your library below to play your samples and unlock both full-length tracks in high quality for a <strong>single one-off payment of ${priceLabel}</strong> (no subscription or hidden fees):</p>
        <p style="margin:0 0 20px;">
            <a href="${myUrl}" style="display:inline-block;background-color:#c47c3e;color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;padding:13px 26px;border-radius:28px;">Listen to my songs</a>
        </p>
        <p style="margin:0;font-size:13px;line-height:1.6;color:#5c534d;">You can also visit <strong>memorytune.co.uk/my-songs</strong> at any time and enter this email address to open your songs.</p>
    `, "Your personalised Memory Tune songs are ready");
}

function buildLastDayReminderEmailHtml(session) {
    const name = escapeHtml(session.clientName || "there");
    const priceLabel = `£${getCheckoutPriceGbp().toFixed(2)}`;
    const myUrl = escapeHtml(`${GLOBAL_BASE_URL}/my-songs?session_id=${encodeURIComponent(session.sessionId || "")}`);
    return emailShell(`
        <p style="margin:0 0 14px;font-size:16px;color:#1f1916;">Hello ${name},</p>
        <h1 style="margin:0 0 14px;font-size:23px;line-height:1.3;color:#1f1916;">Your saved songs expire in a few hours</h1>
        <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#3d3530;">Just a gentle note that your two personalised Memory Tune songs are only held in temporary storage for 24 hours and will expire soon.</p>
        <p style="margin:0 0 24px;font-size:15px;line-height:1.65;color:#3d3530;">If you would still like to keep them, you can listen again and unlock both full-length tracks for a <strong>single one-off payment of ${priceLabel}</strong> (no subscription or recurring charges) in your personal library before they are removed:</p>
        <p style="margin:0 0 20px;">
            <a href="${myUrl}" style="display:inline-block;background-color:#c47c3e;color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;padding:13px 26px;border-radius:28px;">Open My Songs</a>
        </p>
        <p style="margin:0;font-size:13px;line-height:1.6;color:#5c534d;">You can also visit <strong>memorytune.co.uk/my-songs</strong> and enter this email address to open your songs.</p>
    `, "Your personalised Memory Tune songs expire soon");
}

function buildDisputeSupportEmailHtml(session) {
    const name = escapeHtml(session.clientName || "there");
    const hasTracks = Boolean(session.downloadUrl1 && session.downloadUrl2);
    const dl1 = hasTracks ? escapeHtml(`${GLOBAL_BASE_URL}/api/download?url=${encodeURIComponent(session.downloadUrl1)}`) : "";
    const dl2 = hasTracks ? escapeHtml(`${GLOBAL_BASE_URL}/api/download?url=${encodeURIComponent(session.downloadUrl2)}`) : "";
    const myUrl = escapeHtml(`${GLOBAL_BASE_URL}/my-songs${session.sessionId && !String(session.sessionId).startsWith("stripe_") ? `?session_id=${encodeURIComponent(session.sessionId)}` : ""}`);

    const tracksBlock = hasTracks
        ? `<div style="background-color:#faf7f2;border:1px solid #e6dccb;padding:22px;border-radius:14px;margin:0 0 22px;text-align:center;">
                <h3 style="margin:0 0 14px;font-size:16px;color:#1f1916;">Direct links to your songs</h3>
                <p style="margin:0 0 10px;"><a href="${dl1}" style="display:inline-block;background-color:#c47c3e;color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;padding:11px 22px;border-radius:28px;">Download Version 1</a></p>
                <p style="margin:0 0 12px;"><a href="${dl2}" style="display:inline-block;background-color:#c47c3e;color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;padding:11px 22px;border-radius:28px;">Download Version 2</a></p>
                <p style="margin:0;font-size:13px;color:#5c534d;">Or open your library anytime: <a href="${myUrl}" style="color:#9a6533;font-weight:700;">Open My Songs</a></p>
           </div>`
        : `<p style="margin:0 0 20px;font-size:15px;line-height:1.65;color:#3d3530;">You can also access your songs anytime at <a href="${myUrl}" style="color:#9a6533;font-weight:700;">memorytune.co.uk/my-songs</a> using your order email address.</p>`;

    return emailShell(`
        <p style="margin:0 0 14px;font-size:16px;color:#1f1916;">Hello ${name},</p>
        <h1 style="margin:0 0 14px;font-size:23px;line-height:1.3;color:#1f1916;">Checking in regarding your Memory Tune order</h1>
        <p style="margin:0 0 18px;font-size:15px;line-height:1.65;color:#3d3530;">We noticed a refund query or payment notification on your recent Memory Tune order and wanted to reach out personally to make sure everything is alright.</p>
        <p style="margin:0 0 20px;font-size:15px;line-height:1.65;color:#3d3530;">If you had any trouble finding or downloading your personalised songs — or if anything wasn't quite as you hoped — please let us know so we can put it right for you straight away.</p>
        ${tracksBlock}
        <p style="margin:0;font-size:15px;line-height:1.65;color:#3d3530;">Simply reply directly to this email and I will personally take care of it for you.</p>
    `, "Checking in regarding your Memory Tune order");
}

async function sendLastDayReminders() {
    if (!RESEND_API_KEY || !RESEND_FROM_EMAIL) return;
    const now = Date.now();
    const FINAL_HOURS_MS = 4 * 60 * 60 * 1000;
    let sent = 0;

    for (const s of tempMusicSessions.values()) {
        if (!s || !s.sessionId) continue;
        if (s.paid || paidSessions.get(s.sessionId)?.paid || getPaidMusicSession(s.sessionId)?.paid) continue;
        if (s.lastDayReminderSentAt) continue;
        if (!s.downloadUrl1 || !s.downloadUrl2) continue;

        const email = normalizeEmailAddress(s.customerEmail || "");
        if (!isValidEmailAddress(email)) continue;

        const expiresAtMs = s.expiresAt ? new Date(s.expiresAt).getTime() : 0;
        if (!expiresAtMs || Number.isNaN(expiresAtMs)) continue;

        const remainingMs = expiresAtMs - now;
        if (remainingMs <= 0 || remainingMs > FINAL_HOURS_MS) continue;
        if (hasCustomerPaidRecently(email, now)) {
            upsertTempMusicSession(s.sessionId, { lastDayReminderSentAt: "skipped_already_paid" });
            continue;
        }

        try {
            const html = buildLastDayReminderEmailHtml(s);
            const payload = {
                from: RESEND_FROM_EMAIL,
                to: [email],
                reply_to: getAlignedReplyTo(),
                subject: "Your personalised Memory Tune songs expire soon",
                html,
                text: htmlToPlainText(html),
                headers: { "X-Entity-Ref-ID": `expiring-${s.sessionId}` },
            };

            const resp = await fetch("https://api.resend.com/emails", {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${RESEND_API_KEY}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(payload),
            });

            if (resp.ok) {
                upsertTempMusicSession(s.sessionId, { lastDayReminderSentAt: new Date().toISOString() });
                sent++;
            } else {
                const errText = await resp.text().catch(() => "");
                console.warn(`[last-day-reminder] failed for ${s.sessionId}: ${resp.status} ${errText}`);
            }
        } catch (err) {
            console.warn(`[last-day-reminder] error for ${s.sessionId}:`, err.message);
        }
    }

    if (sent > 0) {
        console.log(`[last-day-reminder] sent ${sent} reminder email(s).`);
    }
}

setTimeout(() => sendLastDayReminders().catch((err) => console.error("[last-day-reminder]", err)), 2 * 60 * 1000).unref();
setInterval(() => sendLastDayReminders().catch((err) => console.error("[last-day-reminder]", err)), 60 * 60 * 1000).unref();

async function tryRecoverSunoTracksForSession(session) {
    if (!session || (session.downloadUrl1 && session.downloadUrl2)) return session;
    if (!KIE_SUNO_API_KEY) return session;
    const nowMs = Date.now();
    if (session.kieRecoveryAttemptedAt && nowMs - Number(session.kieRecoveryAttemptedAt) < 15 * 1000) {
        return session;
    }

    const repFallback = session.sessionId ? orderReports.get(session.sessionId) : null;
    const rawTaskId =
        session.sunoTaskId ||
        repFallback?.sunoTaskId ||
        (session.conversionId1 ? parseSunoVariantId(session.conversionId1).taskId : "") ||
        (repFallback?.conversionId1 ? parseSunoVariantId(repFallback.conversionId1).taskId : "");
    if (!rawTaskId) return session;

    try {
        const resp = await fetch("https://api.kie.ai/api/v1/jobs/recordInfo?taskId=" + encodeURIComponent(rawTaskId), {
            headers: { Authorization: "Bearer " + KIE_SUNO_API_KEY },
        });
        const data = await resp.json().catch(() => ({}));
        const taskPayload = data?.data || data;
        const c1 = session.conversionId1 || buildSunoVariantId(rawTaskId, 0);
        const c2 = session.conversionId2 || buildSunoVariantId(rawTaskId, 1);
        const u1 = resolveSunoAudioUrl(taskPayload, c1) || "";
        const u2 = resolveSunoAudioUrl(taskPayload, c2) || "";

        if (u1 && u2) {
            const patch = {
                sunoTaskId: rawTaskId,
                downloadUrl1: u1,
                downloadUrl2: u2,
                conversionId1: c1,
                conversionId2: c2,
                kieAutoRecovered: true,
                kieRecoveryAttemptedAt: nowMs,
            };
            let updated = session;
            if (tempMusicSessions.has(session.sessionId) || !session.paid) {
                updated = upsertTempMusicSession(session.sessionId, patch, { preserveTimestamps: true }) || updated;
            }
            if (paidMusicSessions.has(session.sessionId) || session.paid) {
                updated = upsertPaidMusicSession(session.sessionId, patch) || updated;
            }
            upsertOrderReport(session.sessionId, patch, { preserveTimestamps: true, skipSync: true });
            return updated;
        }
        if (tempMusicSessions.has(session.sessionId)) {
            upsertTempMusicSession(session.sessionId, { kieRecoveryAttemptedAt: nowMs }, { preserveTimestamps: true });
        }
    } catch (err) {
        console.warn(`[kie-recovery] error for ${session.sessionId}:`, err.message);
    }
    return getPaidMusicSession(session.sessionId) || tempMusicSessions.get(session.sessionId) || session;
}

async function recoverRecentMissingAudioOrders(limit = 8) {
    if (!KIE_SUNO_API_KEY) return 0;
    const candidates = [];
    for (const s of tempMusicSessions.values()) {
        if (s?.sessionId && (!s.downloadUrl1 || !s.downloadUrl2) && (s.sunoTaskId || s.conversionId1)) {
            candidates.push(s);
        }
    }
    for (const ps of paidMusicSessions.values()) {
        if (ps?.sessionId && (!ps.downloadUrl1 || !ps.downloadUrl2) && (ps.sunoTaskId || ps.conversionId1)) {
            if (!candidates.some((c) => c.sessionId === ps.sessionId)) candidates.push(ps);
        }
    }
    for (const rep of orderReports.values()) {
        if (rep?.sessionId && (!rep.downloadUrl1 || !rep.downloadUrl2) && (rep.sunoTaskId || rep.conversionId1)) {
            if (!candidates.some((c) => c.sessionId === rep.sessionId)) candidates.push(rep);
        }
    }
    candidates.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    let recovered = 0;
    for (const item of candidates.slice(0, limit)) {
        const after = await tryRecoverSunoTracksForSession(item);
        if (after?.downloadUrl1 && after?.downloadUrl2) recovered++;
    }
    return recovered;
}

function hasCustomerPaidRecently(emailNorm, nowMs) {
    const WINDOW_MS = 48 * 60 * 60 * 1000;
    for (const ps of paidMusicSessions.values()) {
        if (!ps?.paid) continue;
        if (normalizeEmailAddress(ps.customerEmail || "") !== emailNorm) continue;
        const t = new Date(ps.paidAt || ps.updatedAt || ps.createdAt || 0).getTime();
        if (!t || nowMs - t <= WINDOW_MS) return true;
    }
    for (const rep of orderReports.values()) {
        if (!rep?.paid && rep?.orderStatus !== "pago") continue;
        if (normalizeEmailAddress(rep.customerEmail || "") !== emailNorm) continue;
        const t = new Date(rep.paidAt || rep.updatedAt || rep.createdAt || 0).getTime();
        if (!t || nowMs - t <= WINDOW_MS) return true;
    }
    return false;
}

function hasCustomerReceivedRecentReminder(emailNorm, excludeSessionId, nowMs) {
    const COOLDOWN_MS = 12 * 60 * 60 * 1000;
    for (const ts of tempMusicSessions.values()) {
        if (!ts || ts.sessionId === excludeSessionId) continue;
        if (normalizeEmailAddress(ts.customerEmail || "") !== emailNorm) continue;
        const stamp = ts.quickReminderSentAt || ts.adminEmailSentAt || "";
        if (!stamp || String(stamp).startsWith("skipped_")) continue;
        const t = new Date(stamp).getTime();
        if (t && !Number.isNaN(t) && nowMs - t <= COOLDOWN_MS) return true;
    }
    return false;
}

async function sendQuickPendingReminders() {
    if (!RESEND_API_KEY || !RESEND_FROM_EMAIL) return;
    const now = Date.now();
    const MIN_AGE_MS = 20 * 60 * 1000;       // 20 minutes after starting song generation
    const MAX_AGE_MS = 6 * 60 * 60 * 1000;   // Only fresh sessions (up to 6 hours old)
    let sent = 0;

    for (let s of Array.from(tempMusicSessions.values())) {
        if (!s || !s.sessionId) continue;
        if (s.paid || paidSessions.get(s.sessionId)?.paid || getPaidMusicSession(s.sessionId)?.paid) continue;
        if (s.quickReminderSentAt || s.adminEmailSentAt || s.lastDayReminderSentAt) continue;

        const createdMs = s.createdAt ? new Date(s.createdAt).getTime() : 0;
        if (!createdMs || Number.isNaN(createdMs)) continue;
        const ageMs = now - createdMs;
        if (ageMs < MIN_AGE_MS || ageMs > MAX_AGE_MS) continue;

        const email = normalizeEmailAddress(s.customerEmail || "");
        if (!isValidEmailAddress(email)) continue;

        if (hasCustomerPaidRecently(email, now)) {
            upsertTempMusicSession(s.sessionId, { quickReminderSentAt: "skipped_already_paid" });
            continue;
        }
        if (hasCustomerReceivedRecentReminder(email, s.sessionId, now)) {
            upsertTempMusicSession(s.sessionId, { quickReminderSentAt: "skipped_duplicate_email" });
            continue;
        }

        if (!s.downloadUrl1 || !s.downloadUrl2) {
            s = await tryRecoverSunoTracksForSession(s);
        }
        if (!s?.downloadUrl1 || !s?.downloadUrl2) continue;

        try {
            const html = buildPendingReminderEmailHtml(s);
            const payload = {
                from: RESEND_FROM_EMAIL,
                to: [email],
                reply_to: getAlignedReplyTo(),
                subject: "Your personalised Memory Tune songs are ready",
                html,
                text: htmlToPlainText(html),
                headers: { "X-Entity-Ref-ID": `quick-${s.sessionId}` },
            };

            const resp = await fetch("https://api.resend.com/emails", {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${RESEND_API_KEY}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(payload),
            });

            if (resp.ok) {
                const resendResult = await resp.json().catch(() => ({}));
                const nowIso = new Date().toISOString();
                const mark = {
                    quickReminderSentAt: nowIso,
                    adminEmailSentAt: nowIso,
                    adminEmailKind: "reminder",
                    adminEmailResendId: resendResult?.id || null,
                };
                upsertTempMusicSession(s.sessionId, mark);
                const rep = orderReports.get(s.sessionId);
                if (rep) {
                    orderReports.set(s.sessionId, { ...rep, ...mark });
                    persistOrderReports(s.sessionId);
                }
                sent++;
            } else {
                const errText = await resp.text().catch(() => "");
                console.warn(`[quick-reminder] failed for ${s.sessionId}: ${resp.status} ${errText}`);
            }
        } catch (err) {
            console.warn(`[quick-reminder] error for ${s.sessionId}:`, err.message);
        }
    }

    if (sent > 0) {
        console.log(`[quick-reminder] sent ${sent} automatic 20-minute reminder email(s).`);
    }
}

setTimeout(() => sendQuickPendingReminders().catch((err) => console.error("[quick-reminder]", err)), 90 * 1000).unref();
setInterval(() => sendQuickPendingReminders().catch((err) => console.error("[quick-reminder]", err)), 5 * 60 * 1000).unref();

function buildGiftEmailHtml(gift, session) {
    const recipient = escapeHtml(gift.recipientName || "there");
    const sender = escapeHtml(gift.senderName || session.clientName || "Someone special");
    const title = escapeHtml(session.title || "A personalised song just for you");
    const messageHtml = gift.message
        ? `<div style="background-color:#faf7f2;border-left:3px solid #c47c3e;padding:16px 20px;border-radius:10px;margin:0 0 22px;color:#1f1916;font-size:15px;line-height:1.65;font-style:italic;">&ldquo;${escapeHtml(gift.message).replace(/\n/g, "<br>")}&rdquo;<br><span style="display:inline-block;margin-top:8px;font-style:normal;color:#9a6533;font-weight:700;">&mdash; ${sender}</span></div>`
        : "";
    const dl1 = escapeHtml(`${GLOBAL_BASE_URL}/api/download?url=${encodeURIComponent(session.downloadUrl1)}`);
    const dl2 = escapeHtml(`${GLOBAL_BASE_URL}/api/download?url=${encodeURIComponent(session.downloadUrl2)}`);
    const myUrl = escapeHtml(`${GLOBAL_BASE_URL}/my-songs?session_id=${encodeURIComponent(session.sessionId || "")}`);

    return emailShell(`
        <p style="margin:0 0 12px;font-size:16px;color:#1f1916;">Hello ${recipient},</p>
        <h1 style="margin:0 0 12px;font-size:24px;line-height:1.3;color:#1f1916;">A special musical gift for you</h1>
        <p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#3d3530;"><strong>${sender}</strong> had a personalised song created especially for you on Memory Tune:</p>
        <p style="margin:0 0 20px;font-size:18px;font-weight:700;color:#9a6533;">${title}</p>
        ${messageHtml}
        <div style="background-color:#faf7f2;border:1px solid #e6dccb;padding:22px;border-radius:14px;margin:0 0 22px;text-align:center;">
            <h3 style="margin:0 0 16px;font-size:16px;color:#1f1916;">Listen &amp; download your two versions</h3>
            <p style="margin:0 0 12px;">
                <a href="${dl1}" style="display:inline-block;background-color:#c47c3e;color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;padding:12px 24px;border-radius:28px;">Download Version 1</a>
            </p>
            <p style="margin:0 0 16px;">
                <a href="${dl2}" style="display:inline-block;background-color:#c47c3e;color:#ffffff;font-weight:700;font-size:15px;text-decoration:none;padding:12px 24px;border-radius:28px;">Download Version 2</a>
            </p>
            <p style="margin:0;font-size:13px;line-height:1.55;color:#5c534d;">Please save both tracks to your device so you can keep them forever. Download links stay available for up to <strong>14 days</strong> from when the song was created.</p>
        </div>
        <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#3d3530;">You can also listen online and view the lyrics here:</p>
        <p style="margin:0;"><a href="${myUrl}" style="display:inline-block;background-color:#ffffff;border:1px solid #c47c3e;color:#9a6533;font-weight:700;font-size:14px;text-decoration:none;padding:10px 20px;border-radius:28px;">Open My Songs</a></p>
    `, "A personalised song created for you");
}

app.post("/api/support/contact", aiRateLimit, async (req, res) => {
    try {
        if (!RESEND_API_KEY || !RESEND_FROM_EMAIL) {
            return res.status(503).json({ error: "Email service is temporarily unavailable. Please email info@memorytune.co.uk directly." });
        }
        const name = String(req.body?.name || "").trim().slice(0, 100);
        const replyEmail = normalizeEmailAddress(req.body?.email || "");
        const searchedEmail = normalizeEmailAddress(req.body?.searched_email || "");
        const message = String(req.body?.message || "").trim().slice(0, 1500);

        if (!isValidEmailAddress(replyEmail)) {
            return res.status(400).json({ error: "Please enter a valid email address so we can reply to you." });
        }
        if (!message) {
            return res.status(400).json({ error: "Please tell us a few details (such as the name in your song) so we can find it." });
        }

        const supportTo = OFFICIAL_SUPPORT_EMAIL;
        const html = `
            <div style="font-family:Arial,Helvetica,sans-serif;background:#f7f5f0;color:#1f1916;padding:24px;">
                <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e5dec9;border-radius:16px;padding:28px;">
                    <h2 style="margin:0 0 16px;color:#1f1916;">Help finding a song (My Songs page)</h2>
                    <p style="margin:0 0 8px;"><strong>Customer name:</strong> ${escapeHtml(name || "Not provided")}</p>
                    <p style="margin:0 0 8px;"><strong>Reply-to email:</strong> <a href="mailto:${escapeHtml(replyEmail)}">${escapeHtml(replyEmail)}</a></p>
                    ${searchedEmail && searchedEmail !== replyEmail ? `<p style="margin:0 0 8px;"><strong>Searched email:</strong> ${escapeHtml(searchedEmail)}</p>` : ""}
                    <div style="margin-top:16px;padding:16px;background:#faf8f4;border-left:3px solid #c47c3e;border-radius:8px;white-space:pre-wrap;line-height:1.55;">${escapeHtml(message)}</div>
                    <p style="margin:18px 0 0;font-size:13px;color:#6b625c;">Simply click Reply in your email client to respond directly to ${escapeHtml(replyEmail)}.</p>
                </div>
            </div>
        `;

        const resp = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
                Authorization: `Bearer ${RESEND_API_KEY}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                from: RESEND_FROM_EMAIL,
                to: [supportTo],
                reply_to: replyEmail,
                subject: `[Memory Tune Support] Help finding song — ${name || replyEmail}`,
                html,
            }),
        });

        if (!resp.ok) {
            const errText = await resp.text().catch(() => "");
            console.error("[support-contact] Resend error:", resp.status, errText);
            return res.status(502).json({ error: "Could not send your message right now. Please email info@memorytune.co.uk." });
        }

        return res.json({ ok: true });
    } catch (err) {
        console.error("[support-contact] Exception:", err);
        return res.status(500).json({ error: "Could not send your message right now." });
    }
});

async function deliverGiftEmailNow(session, gift) {
    if (!RESEND_API_KEY || !RESEND_FROM_EMAIL) {
        throw new Error("Email service is not configured.");
    }
    const html = buildGiftEmailHtml(gift, session);
    const payload = {
        from: RESEND_FROM_EMAIL,
        to: [normalizeEmailAddress(gift.recipientEmail)],
        reply_to: getAlignedReplyTo(),
        subject: `A personalised song created for you by ${gift.senderName || session.clientName || "someone special"}`,
        html,
        text: htmlToPlainText(html),
        headers: { "X-Entity-Ref-ID": `gift-${session.sessionId}-${Date.now()}` },
    };

    const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${RESEND_API_KEY}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
    });

    if (!resp.ok) {
        const errText = await resp.text().catch(() => "");
        throw new Error(errText || "Could not send gift email right now.");
    }
    const resendData = await resp.json().catch(() => ({}));
    const updatedGift = {
        ...gift,
        sentAt: new Date().toISOString(),
        resendId: resendData?.id || null,
    };
    upsertPaidMusicSession(session.sessionId, { giftSchedule: updatedGift });
    const rep = orderReports.get(session.sessionId);
    if (rep) {
        orderReports.set(session.sessionId, { ...rep, giftSchedule: updatedGift });
        persistOrderReports(session.sessionId);
    }
    return updatedGift;
}

app.post("/api/gift-email/schedule", async (req, res) => {
    try {
        const sessionId = String(req.body?.session_id || "").trim();
        const recipientEmail = normalizeEmailAddress(req.body?.recipient_email || "");
        const recipientName = String(req.body?.recipient_name || "").trim().slice(0, 80);
        const senderName = String(req.body?.sender_name || "").trim().slice(0, 80);
        const message = String(req.body?.message || "").trim().slice(0, 600);
        const sendAtRaw = String(req.body?.send_at || "").trim();
        const sendNowFlag = Boolean(req.body?.send_now);

        if (!sessionId) return res.status(400).json({ error: "session_id is required." });
        const session = getPaidMusicSession(sessionId) || (paidSessions.get(sessionId)?.paid ? getTempMusicSession(sessionId) : null);
        if (!session || !session.paid) {
            return res.status(404).json({ error: "Paid order not found." });
        }
        if (!session.downloadUrl1 || !session.downloadUrl2) {
            return res.status(400).json({ error: "Your song files are not ready yet." });
        }
        if (!isValidEmailAddress(recipientEmail)) {
            return res.status(400).json({ error: "Please enter a valid recipient email address." });
        }

        const now = Date.now();
        const sendAtMs = sendAtRaw ? Date.parse(sendAtRaw) : 0;
        const shouldSendImmediately = sendNowFlag || (sendAtMs > 0 && sendAtMs <= now + 2 * 60 * 1000);

        if (shouldSendImmediately) {
            const baseGift = {
                recipientEmail,
                recipientName,
                senderName: senderName || session.clientName || "",
                message,
                sendAt: new Date(now).toISOString(),
                scheduledAt: new Date(now).toISOString(),
                sentAt: null,
            };
            const deliveredGift = await deliverGiftEmailNow({ ...session, sessionId }, baseGift);
            return res.json({ ok: true, sent_now: true, gift_schedule: deliveredGift });
        }

        if (!sendAtMs || Number.isNaN(sendAtMs)) {
            return res.status(400).json({ error: "Please choose a valid delivery date and time (or click Send gift now)." });
        }
        const MAX_WINDOW_MS = 13 * 24 * 60 * 60 * 1000;
        if (sendAtMs > now + MAX_WINDOW_MS) {
            return res.status(400).json({ error: "Scheduled delivery is currently available up to 13 days ahead." });
        }

        const giftSchedule = {
            recipientEmail,
            recipientName,
            senderName: senderName || session.clientName || "",
            message,
            sendAt: new Date(sendAtMs).toISOString(),
            scheduledAt: new Date(now).toISOString(),
            sentAt: null,
        };

        upsertPaidMusicSession(sessionId, { giftSchedule });
        const rep = orderReports.get(sessionId);
        if (rep) {
            orderReports.set(sessionId, { ...rep, giftSchedule });
            persistOrderReports(sessionId);
        }
        return res.json({ ok: true, sent_now: false, gift_schedule: giftSchedule });
    } catch (err) {
        console.error("[gift-email] schedule/send error:", err.message);
        return res.status(500).json({ error: err.message || "Could not process gift email." });
    }
});

app.post("/api/admin/orders/send-gift", requireAdminAuth, async (req, res) => {
    try {
        const sessionId = String(req.body?.session_id || "").trim();
        if (!sessionId) return res.status(400).json({ error: "session_id is required." });

        const session = {
            ...(orderReports.get(sessionId) || {}),
            ...(getTempMusicSession(sessionId) || {}),
            ...(getPaidMusicSession(sessionId) || {}),
            sessionId,
        };
        if (!session.downloadUrl1 || !session.downloadUrl2) {
            return res.status(400).json({ error: "This order does not have audio files available." });
        }

        const existingGift = session.giftSchedule || {};
        const recipientEmail = normalizeEmailAddress(req.body?.recipient_email || existingGift.recipientEmail || "");
        if (!isValidEmailAddress(recipientEmail)) {
            return res.status(400).json({ error: "Please enter a valid recipient email address." });
        }
        const gift = {
            recipientEmail,
            recipientName: String(req.body?.recipient_name ?? existingGift.recipientName ?? "").trim().slice(0, 80),
            senderName: String(req.body?.sender_name ?? existingGift.senderName ?? session.clientName ?? "").trim().slice(0, 80),
            message: String(req.body?.message ?? existingGift.message ?? "").trim().slice(0, 600),
            sendAt: existingGift.sendAt || new Date().toISOString(),
            scheduledAt: existingGift.scheduledAt || new Date().toISOString(),
            sentAt: null,
        };

        const delivered = await deliverGiftEmailNow(session, gift);
        return res.json({ ok: true, to: recipientEmail, gift_schedule: delivered });
    } catch (err) {
        return res.status(500).json({ error: err.message || "Could not send gift email." });
    }
});

async function processScheduledGiftEmails() {
    if (!RESEND_API_KEY || !RESEND_FROM_EMAIL) return;
    const now = Date.now();
    let sent = 0;

    for (const s of paidMusicSessions.values()) {
        if (!s || !s.sessionId || !s.paid) continue;
        const gift = s.giftSchedule;
        if (!gift || gift.sentAt || !gift.sendAt || !gift.recipientEmail) continue;
        if (!s.downloadUrl1 || !s.downloadUrl2) continue;

        const sendAtMs = Date.parse(gift.sendAt);
        if (!sendAtMs || Number.isNaN(sendAtMs) || sendAtMs > now) continue;

        try {
            await deliverGiftEmailNow(s, gift);
            sent++;
        } catch (err) {
            console.warn(`[gift-email] error for ${s.sessionId}:`, err.message);
        }
    }

    if (sent > 0) {
        console.log(`[gift-email] sent ${sent} scheduled gift email(s).`);
    }
}

setTimeout(() => processScheduledGiftEmails().catch((err) => console.error("[gift-email]", err)), 60 * 1000).unref();
setInterval(() => processScheduledGiftEmails().catch((err) => console.error("[gift-email]", err)), 5 * 60 * 1000).unref();

app.post("/api/admin/orders/update-email", requireAdminAuth, (req, res) => {
    const sessionId = String(req.body?.session_id || "").trim();
    const newEmail = normalizeEmailAddress(req.body?.customer_email || "");
    if (!sessionId) return res.status(400).json({ error: "session_id is required." });
    if (!isValidEmailAddress(newEmail)) return res.status(400).json({ error: "Please enter a valid email address." });

    const payload = { customerEmail: newEmail };
    if (tempMusicSessions.has(sessionId)) upsertTempMusicSession(sessionId, payload);
    if (paidMusicSessions.has(sessionId)) upsertPaidMusicSession(sessionId, payload);
    const report = orderReports.get(sessionId);
    if (report) {
        orderReports.set(sessionId, { ...report, customerEmail: newEmail, updatedAt: new Date().toISOString() });
        persistOrderReports(sessionId);
    }
    return res.json({ ok: true, customer_email: newEmail });
});

app.post("/api/admin/orders/send-email", requireAdminAuth, async (req, res) => {
    try {
        if (!RESEND_API_KEY || !RESEND_FROM_EMAIL) {
            return res.status(400).json({ error: "E-mail sending is not configured (RESEND_API_KEY / RESEND_FROM_EMAIL)." });
        }
        const sessionId = String(req.body?.session_id || "").trim();
        if (!sessionId) return res.status(400).json({ error: "session_id is required." });

        const requestedKind = String(req.body?.kind || "").trim();
        const session = {
            ...(orderReports.get(sessionId) || {}),
            ...(getTempMusicSession(sessionId) || {}),
            ...(getPaidMusicSession(sessionId) || {}),
            sessionId,
        };
        const isPaid = Boolean(session.paid || paidSessions.get(sessionId)?.paid);
        const isDisputeSupport = requestedKind === "dispute_support";

        if (!isValidEmailAddress(session.customerEmail)) {
            return res.status(400).json({ error: "This order has no valid customer e-mail." });
        }
        if (!isDisputeSupport && (!session.downloadUrl1 || !session.downloadUrl2)) {
            return res.status(400).json({ error: "The songs for this order are not available (not generated or expired)." });
        }

        const to = normalizeEmailAddress(session.customerEmail);
        let subject;
        let html;
        if (isDisputeSupport) {
            subject = "Checking in regarding your Memory Tune order";
            html = buildDisputeSupportEmailHtml(session);
        } else if (isPaid) {
            subject = "Your Memory Tune songs are ready to download";
            html = buildPaidThankYouEmailHtml(session);
        } else {
            subject = "Your personalised Memory Tune songs are ready";
            html = buildPendingReminderEmailHtml(session);
        }

        const response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
            body: JSON.stringify({
                from: RESEND_FROM_EMAIL,
                to: [to],
                reply_to: getAlignedReplyTo(),
                subject,
                html,
                text: htmlToPlainText(html),
                headers: { "X-Entity-Ref-ID": `${sessionId}-${Date.now()}` },
            }),
        });
        if (!response.ok) {
            const errorText = await response.text().catch(() => "");
            return res.status(502).json({ error: errorText || "Resend rejected the e-mail." });
        }
        const resendResult = await response.json().catch(() => ({}));
        const nowIso = new Date().toISOString();

        if (isDisputeSupport) {
            const supportMark = { supportEmailSentAt: nowIso };
            if (tempMusicSessions.has(sessionId)) upsertTempMusicSession(sessionId, supportMark);
            if (paidMusicSessions.has(sessionId)) upsertPaidMusicSession(sessionId, supportMark);
            const rep = orderReports.get(sessionId);
            if (rep) {
                orderReports.set(sessionId, { ...rep, ...supportMark });
                persistOrderReports(sessionId);
            }
            return res.json({ ok: true, kind: "dispute_support", to, resend_id: resendResult?.id || null });
        }

        const mark = {
            adminEmailSentAt: nowIso,
            adminEmailKind: isPaid ? "thank_you" : "reminder",
            adminEmailResendId: resendResult?.id || null,
        };
        if (tempMusicSessions.has(sessionId)) upsertTempMusicSession(sessionId, mark);
        if (isPaid && paidMusicSessions.has(sessionId)) upsertPaidMusicSession(sessionId, mark);
        const rep = orderReports.get(sessionId);
        if (rep) {
            orderReports.set(sessionId, { ...rep, ...mark });
            persistOrderReports(sessionId);
        }

        return res.json({ ok: true, kind: mark.adminEmailKind, to, resend_id: resendResult?.id || null });
    } catch (error) {
        return res.status(500).json({ error: error.message || "Could not send e-mail." });
    }
});

function buildSunoVoiceDirectives(voiceGender, style) {
    const normalizedVoiceGender = normalizeVoiceGender(voiceGender);
    if (!normalizedVoiceGender) {
        return { style, negativeTags: [] };
    }

    const normalizedStyle = String(style || "").trim();
    const adaptedStyle = normalizedVoiceGender === "female"
        ? normalizedStyle.replace(/\braw British male vocals\b/gi, "raw British female vocals")
        : normalizedStyle;
    if (normalizedVoiceGender === "male") {
        return {
            style: adaptedStyle ? `${adaptedStyle}, male vocals, male singer` : "male vocals, male singer",
            negativeTags: ["female vocal", "woman singing", "feminine voice", "soprano", "alto female", "duet", "multiple voices"],
        };
    }

    return {
        style: adaptedStyle ? `${adaptedStyle}, female vocals, female singer` : "female vocals, female singer",
        negativeTags: ["male vocal", "man singing", "masculine voice", "baritone", "deep male voice", "duet", "multiple voices"],
    };
}

function normalizeVoiceGender(value = "") {
    const normalized = String(value || "").trim().toLowerCase();
    if (["male", "masculina", "masculine", "man"].includes(normalized)) return "male";
    if (["female", "feminina", "feminine", "woman"].includes(normalized)) return "female";
    return "";
}
const ipRateLimits = new Map();
function aiRateLimit(req, res, next) {
    const ip = req.headers['x-forwarded-for'] || req.connection.remoteAddress || req.ip;
    const now = Date.now();
    const windowMs = 60 * 60 * 1000; 
    const max = 10;
    
    const record = ipRateLimits.get(ip) || { count: 0, resetAt: now + windowMs };
    if (now > record.resetAt) {
        record.count = 0;
        record.resetAt = now + windowMs;
    }
    
    record.count++;
    ipRateLimits.set(ip, record);
    
    if (record.count > max) {
        return res.status(429).json({ error: "Too many requests. Please try again later." });
    }
    next();
}

app.post("/api/generate-lyrics", aiRateLimit, async (req, res) => {
    try {
        if (!GEMINI_API_KEY) {
            return res.status(400).json({ error: "GEMINI_API_KEY is not configured in the .env file." });
        }

        const { occasionLabel, style, fields } = req.body || {};

        if (!occasionLabel || !fields || typeof fields !== "object") {
            return res.status(400).json({ error: "Questionnaire data is incomplete." });
        }

        const prompt = buildPrompt({ occasionLabel, style, fields });

        const result = await generateWithRetries(prompt);

        if (result?.error) {
            const message = String(result.error);
            if (message.toLowerCase().includes("high demand")) {
                return res.status(503).json({
                    error: "The AI is under high demand right now. Please try again in a few minutes.",
                });
            }
            return res.status(result.status || 503).json({ error: message });
        }

        const text = result?.data?.candidates?.[0]?.content?.parts
            ?.map((part) => part.text || "")
            .join("\n")
            .trim();

        if (!text) {
            return res.status(502).json({ error: "Gemini did not return usable lyric text." });
        }

        return res.json({
            text,
            blocks: parseLyrics(text, occasionLabel),
        });
    } catch (error) {
        return res.status(500).json({ error: error.message || "Internal error while generating lyrics." });
    }
});





app.post("/api/music/create", aiRateLimit, async (req, res) => {
    let consumedQuotaKeys = [];
    let consumedQuotaStamp = 0;
    let shouldRefundCredit = false;
    try {
        if (!KIE_SUNO_API_KEY) {
            return res.status(400).json({ error: "KIE_SUNO_API_KEY is not configured in the .env file." });
        }

        const {
            session_id: sessionId,
            client_name: clientName,
            lyrics,
            music_style: musicStyle,
            output_length: outputLength,
            make_instrumental: makeInstrumental,
            voice_gender: voiceGender,
            occasion,
            customer_phone: customerPhone,
            customer_email: customerEmail,
        } = req.body || {};

        if (!lyrics || typeof lyrics !== "string") {
            return res.status(400).json({ error: "Invalid lyrics for song generation." });
        }
        const isReadyLyricsOccasion = String(occasion || "").trim().toLowerCase() === "ready lyrics";
        if (isReadyLyricsOccasion && lyrics.trim().length > 3000) {
            return res.status(400).json({
                code: "LYRICS_CHAR_LIMIT_EXCEEDED",
                error: "Character limit exceeded. Custom lyrics cannot exceed 3,000 characters — please go back and shorten your lyrics.",
            });
        }

        const normalizedPhone = normalizeWhatsAppNumber(customerPhone);
        const normalizedEmail = normalizeEmailAddress(customerEmail);
        const clientIp = extractClientIp(req);
        const testMode = isPreviewTestMode(req);
        const whitelisted = isPreviewEmailWhitelisted(normalizedEmail) || (normalizedPhone && normalizedPhone !== "440000000000" && isPreviewPhoneWhitelisted(normalizedPhone));
        const paidSession = sessionId ? paidSessions.get(sessionId) || getPaidMusicSession(sessionId) || getTempMusicSession(sessionId) : null;
        const paidSessionAlreadyGenerated = Boolean(paidSession?.downloadUrl1 && paidSession?.downloadUrl2);
        if (paidSession?.paid && (paidSession?.paidGenerationUsed || paidSessionAlreadyGenerated)) {
            return res.status(409).json({
                code: "PAID_SESSION_ALREADY_USED",
                error: "This payment has already been used for a song. To create another song, start a new payment.",
            });
        }

        const hasPaidGeneration = Boolean(paidSession?.paid);
        let creditsRemaining = null;

        if (!testMode && !whitelisted && !hasPaidGeneration) {
            if (!isValidEmailAddress(normalizedEmail)) {
                return res.status(400).json({ error: "Please enter a valid email address to generate your song preview." });
            }

            const quotaKeys = [`email:${normalizedEmail}`];
            if (clientIp && clientIp !== "127.0.0.1" && clientIp !== "::1") {
                quotaKeys.push(`ip:${clientIp}`);
            }

            const quotaResult = checkAndConsumeDailyPreviewQuota(quotaKeys);
            if (!quotaResult.ok) {
                const waitLabel = formatDurationUntilRenewal(quotaResult.renewsInMs);
                return res.status(429).json({
                    code: "PREVIEW_LIMIT_REACHED",
                    renews_at: quotaResult.renewsAt,
                    renews_in_ms: quotaResult.renewsInMs,
                    error: `You have reached your limit of ${INITIAL_PREVIEW_CREDITS} complimentary song previews in 24 hours (renews in ${waitLabel}). Open "My songs" to listen to and unlock the songs you have already created — completing an order also unlocks ${INITIAL_PREVIEW_CREDITS} new previews straight away!`,
                });
            }

            consumedQuotaKeys = quotaResult.consumedKeys;
            consumedQuotaStamp = quotaResult.stampMs;
            creditsRemaining = quotaResult.credits;
            shouldRefundCredit = true;
        }

        const baseUrl = getBaseUrl(req);
        const callbackUrl = KIE_SUNO_CALLBACK_URL || (baseUrl + "/api/kie/suno/callback");
        const KIE_STYLE_PROMPTS = {
            "Modern emotional pop": "Contemporary acoustic pop, intimate singer-songwriter atmosphere, warm fingerpicked acoustic guitar, rhythmic percussive guitar strumming, subtle modern electronic beats, deep warm bass, organic percussion, catchy melodic hooks, emotional storytelling, expressive and heartfelt vocal performance, layered vocal harmonies, gradually building arrangement, powerful and uplifting chorus, modern polished pop production, romantic and deeply emotional mood, dynamic transitions, memorable melody, professional international radio-ready sound.",
            "UK pop ballad": "Elegant contemporary British pop ballad with expressive soulful lead vocals, sophisticated melodic phrasing and emotionally detailed songwriting. Begin with intimate grand piano and close, vulnerable vocals, gradually introducing cinematic strings, atmospheric electric guitars, warm bass and restrained live drums. Build through spacious verses into a dramatic, expansive melodic chorus with carefully layered vocal harmonies. Rich emotional crescendos, tasteful instrumental counter-melodies, a powerful bridge and an uplifting final chorus. Refined British pop aesthetics, organic orchestral textures, wide cinematic stereo image and polished premium studio production.",
            "Acoustic folk": "Authentic contemporary acoustic folk, intimate organic lead vocals with natural emotional expression. Fingerpicked acoustic guitar, warm strummed acoustic layers, subtle mandolin, delicate piano, organic percussion, upright bass and tasteful fiddle textures. Storytelling-driven songwriting with natural melodic phrasing, intimate verses and beautifully uplifting choruses. Organic instrumental dynamics, subtle harmonies, warm room ambience and authentic live performance feeling. Earthy acoustic textures, natural dynamics, detailed recording, warm analog character and professional organic mixing.",
            "Indie pop": "Contemporary alternative indie pop with dreamy expressive vocals, distinctive melodic hooks and a colorful atmospheric identity. Bright clean electric guitars with chorus and delay effects, shimmering analog synthesizers, melodic bass guitar, punchy live indie drums and subtle electronic percussion. Conversational vocal verses with understated emotional delivery, evolving into catchy melodic choruses with tasteful vocal doubles and airy harmonies. Creative instrumental textures, unexpected melodic details, dynamic transitions and a memorable alternative pop arrangement. Characterful modern production with controlled imperfections, atmospheric depth and polished independent music aesthetics.",
            "R&B": "Contemporary R&B with a smooth, sophisticated and sensual atmosphere. Deep groovy bass, tight modern drums, syncopated rhythms, warm electric piano, atmospheric synths and subtle guitar textures. Expressive soulful lead vocals with smooth phrasing, tasteful vocal runs, falsetto and layered harmonies. Catchy melodic hooks, intimate verses and a powerful emotional chorus. Modern, polished production with a deep groove, rich textures and a luxurious late-night vibe. Professional studio quality.",
            "Soul": "Authentic Classic Soul with a deeply emotional and timeless sound. Powerful, expressive lead vocals full of feeling, rich vocal harmonies, gospel-inspired backing vocals and passionate vocal improvisations. Organic live instrumentation featuring warm Hammond organ, vintage electric piano, melodic bass, live drums, expressive electric guitar and a rich brass section. Strong emotional melodies, dynamic arrangements and an unforgettable chorus. Inspired by the golden era of 60s and 70s Soul, with warm analog textures and exceptional musicality.",
            "Neo Soul": "Sophisticated Neo Soul with a warm, organic and deeply soulful atmosphere. Rich expressive vocals, smooth melodic phrasing, tasteful vocal runs, intimate harmonies and emotional delivery. Deep melodic basslines, laid-back live drums, syncopated grooves, vintage Rhodes electric piano, Hammond organ, jazzy guitar chords and subtle atmospheric textures. Blend 1970s classic Soul with modern R&B influences and contemporary Neo Soul aesthetics. Elegant chord progressions, rich musical arrangements, dynamic verses and a captivating emotional chorus. Warm analog sound, authentic live instrumentation, sophisticated harmonies and a deep irresistible groove. Timeless, intimate and musically rich. Professional studio production.",
            "Piano cinematic": "Powerful emotional piano-driven ballad with intimate expressive lead vocals and deeply moving melodic storytelling. Begin with delicate solo grand piano and vulnerable close-miked vocals, gradually introducing warm strings, subtle atmospheric pads, gentle bass and restrained live drums. Build emotional intensity through each section, leading to a soaring powerful chorus with rich backing harmonies and cinematic orchestral depth. Dynamic vocal performance, beautiful melodic development, emotional bridge and a memorable final chorus. Elegant piano tone, natural dynamics, cinematic production and pristine mastering.",
            "Rock": "Classic melodic soft rock with expressive warm lead vocals and memorable melodic songwriting. Clean electric guitars, tasteful melodic guitar fills, warm acoustic guitar layers, rich bass guitar, organic live drum kit, subtle piano and atmospheric keyboard textures. Smooth verses building into strong melodic choruses, beautiful vocal harmonies and emotional guitar solos. Balanced instrumentation, tasteful dynamics, authentic live band performance and sophisticated arrangements. Warm analog studio character, polished rock production, excellent instrument separation and professional mastering.",
            "70s Arena Rock": "Grand theatrical arena rock with powerful charismatic lead vocals, dramatic melodic delivery and spectacular multi-layered vocal harmonies. Driving live drums, massive electric guitar riffs, intricate piano arrangements, melodic bass guitar and expansive guitar solos. Bold dynamic transitions, dramatic pauses, explosive stadium-sized choruses and elaborate vocal counterpoint. Rich stacked backing vocals, operatic choral sections and expressive guitar orchestration. Monumental rock energy, sophisticated musicianship, vintage analog recording character and powerful stadium-rock production with modern clarity.",
            "60s British Beat": "Timeless melodic British rock with charming expressive vocals, sophisticated vocal harmonies and memorable songwriting. Vintage electric guitars, jangly twelve-string guitar textures, warm bass guitar, organic vintage drum kit, acoustic guitar and melodic piano. Catchy chord progressions, inventive melodic hooks, beautifully arranged harmonies and playful instrumental details. Organic live band performance, vintage studio character, warm tape saturation, natural dynamics and classic analog production. Nostalgic yet timeless, melodic, sophisticated and musically rich.",
            "90s Britpop": "1990s British Britpop, anthemic alternative rock, powerful layered electric guitars, crunchy overdriven guitar riffs, melodic acoustic guitar, driving bass guitar, energetic live rock drums, tambourine accents, raw British male vocals with a distinctive Manchester accent, slightly nasal vocal delivery, emotional and rebellious attitude, massive stadium-sized singalong chorus, memorable melodic hooks, nostalgic atmosphere, dynamic verses building into explosive choruses, authentic vintage 90s analogue rock production, warm guitar distortion, timeless British rock sound.",
            "80s Synth-Pop": "Authentic 1980s-inspired synth-pop with catchy melodic lead vocals and nostalgic electronic atmosphere. Vintage analog synthesizers, lush polyphonic synth pads, punchy electronic drum machines, sequenced synth bass, shimmering arpeggios, gated electronic percussion and atmospheric keyboard melodies. Strong melodic hooks, emotional verses, huge uplifting choruses and sophisticated retro electronic arrangements. Glossy synth textures, tasteful reverb, rich chorus effects and dramatic transitions. Classic 80s electronic aesthetic combined with modern high-definition production, powerful low end and pristine mastering.",
            "Dark Synth-Pop / Modern R&B": "Dark atmospheric synth-pop, modern alternative R&B, seductive and emotional vocal performance, retro 1980s-inspired synthesizers, pulsing analog bass, deep electronic bassline, atmospheric pads, crisp electronic drums, punchy gated snare, infectious rhythmic groove, dreamy arpeggiated synths, haunting melodic hooks, layered vocal harmonies, spacious reverb, cinematic transitions, dramatic build-ups, powerful catchy chorus, polished contemporary production, moody nocturnal atmosphere, melancholic yet danceable, sophisticated electronic sound.",
            "Country": "Modern heartfelt country music with authentic storytelling, warm expressive lead vocals and natural melodic phrasing. Acoustic steel-string guitar, melodic pedal steel guitar, fiddle, warm electric guitar, country piano, rounded bass guitar and organic live drums. A steady country groove with natural rhythmic movement and tasteful instrumental fills between vocal phrases. Intimate narrative verses develop into memorable melodic choruses with beautiful country vocal harmonies. Expressive slide guitar passages, traditional country melodic vocabulary and authentic Nashville-inspired arrangements. Organic live instrumentation, warm studio character, natural dynamics and polished contemporary country production.",
            "Country Soul / Southern Blues": "Authentic modern country soul, southern blues rock, heartfelt and powerful vocal performance, rich soulful vocal tone, gritty expressive delivery, warm acoustic guitar, soulful electric guitar with expressive blues bends, vintage tube amplifier tone, deep organic bass, live acoustic drums, subtle Hammond B3 organ, emotional guitar solos, organic live band arrangement, dynamic instrumentation, intimate verses, explosive powerful chorus, raw emotional storytelling, rootsy Americana atmosphere, warm analog recording texture, vintage country production, passionate and timeless sound.",
            "Electronic Dance": "High-energy modern electronic dance music with powerful melodic vocals and infectious hooks. Driving four-on-the-floor kick drums, punchy electronic percussion, deep sidechained synth bass, bright synthesizer leads, energetic arpeggios, atmospheric breakdowns and explosive melodic drops. Strong rhythmic momentum, uplifting chord progressions, catchy vocal toplines and dynamic builds leading into massive dancefloor choruses. Sophisticated electronic sound design, tight low-end control, crisp percussion, wide stereo synths and powerful club-ready professional mastering.",
            "Smooth Jazz": "Elegant sophisticated jazz with expressive intimate lead vocals, natural phrasing and subtle improvisational character. Warm acoustic piano, upright double bass, brushed jazz drums, mellow saxophone, muted trumpet and delicate jazz guitar. Rich extended harmonies, sophisticated chord substitutions, swinging rhythmic feel and tasteful instrumental solos. Intimate lounge atmosphere, beautifully balanced arrangements, natural musical interaction and expressive dynamics. Warm vintage recording character, detailed acoustic instrumentation, spacious mix and refined professional jazz production.",
            "Soulful Blues": "Authentic soulful blues with expressive gritty lead vocals, emotional phrasing and powerful musical storytelling. Warm overdriven electric guitar, expressive blues guitar bends, Hammond organ, deep electric bass, organic live drums and subtle piano. Strong blues groove, soulful rhythmic phrasing, memorable guitar responses and passionate instrumental solos. Dynamic vocal performance with authentic emotional intensity, tasteful guitar improvisation and organic live band interaction. Warm vintage analog tone, natural saturation, spacious studio sound and professional blues-rock mixing.",
            "Lovers Rock Reggae": "Smooth melodic reggae and lovers rock with warm romantic lead vocals, relaxed expressive phrasing and beautiful vocal harmonies. Deep rounded reggae basslines, authentic one-drop drum groove, clean offbeat skank guitar, warm vintage organ bubble, subtle piano, gentle percussion and atmospheric melodic guitar fills. Relaxed rhythmic pocket, soulful chorus melodies and intimate romantic verses. Rich backing vocals, smooth instrumental transitions and laid-back uplifting atmosphere. Authentic Jamaican reggae influences, warm analog textures, organic instrumentation and polished professional production.",
            "UK Afrobeats": "Contemporary Afrobeats and Afroswing fusion with smooth melodic lead vocals, rhythmic vocal phrasing and infectious catchy hooks. Syncopated Afro-inspired percussion, organic hand drums, punchy kick patterns, deep melodic bass, bright plucked guitar melodies, warm marimba-inspired textures and subtle atmospheric synthesizers. Bouncy rhythmic grooves, danceable percussion patterns, smooth melodic verses and uplifting infectious choruses. Sophisticated rhythmic layering, tasteful vocal harmonies, modern Afro-pop sound design, clean punchy production and professional international pop mastering.",
            "Gospel Soul Choir": "Powerful inspirational gospel and soulful contemporary music with passionate expressive lead vocals and an emotionally rich choir. Grand piano, Hammond organ, warm bass guitar, organic live drums, uplifting strings and beautifully arranged gospel harmonies. Begin with intimate piano and vulnerable vocals, gradually building into powerful choir-backed choruses with rich call-and-response arrangements. Emotional vocal crescendos, layered harmonies, spontaneous gospel ad-libs and uplifting musical dynamics. Grand cinematic atmosphere, authentic live choir feeling, natural vocal expression and pristine professional production.",
            "Celtic Folk": "Cinematic Celtic folk inspired by traditional Irish and Scottish musical heritage, emotional expressive lead vocals and evocative storytelling. Traditional fiddle melodies, Irish tin whistle, Celtic flute, acoustic guitar, bouzouki, bodhran percussion, warm strings and subtle orchestral textures. Flowing folk rhythms, beautiful modal melodies, enchanting instrumental passages and emotionally uplifting choruses. Organic acoustic arrangements, rich layered folk harmonies and cinematic musical development. Authentic traditional instrumentation blended with elegant modern production, atmospheric depth and natural acoustic warmth.",
            "Lo-fi emotional": "Dreamy chill lo-fi with intimate soft lead vocals, mellow melodic phrasing and a nostalgic atmospheric mood. Dusty vintage drum breaks, soft hip-hop-inspired percussion, warm Rhodes electric piano, mellow jazz guitar, rounded bass, subtle vinyl textures and dreamy ambient synthesizers. Relaxed laid-back groove, delicate melodic hooks, understated vocal harmonies and smooth emotional transitions. Soft transients, gentle tape saturation, subtle background imperfections, warm analog textures and spacious atmospheric production. Intimate, nostalgic, calming and beautifully balanced modern lo-fi sound."
        };
        const baseStyle = KIE_STYLE_PROMPTS[musicStyle] || musicStyle || "Cinematic Pop";
        const voiceDirectives = buildSunoVoiceDirectives(makeInstrumental ? "" : voiceGender, baseStyle);
        const style = voiceDirectives.style || baseStyle;
        const sanitizedLyrics = normalizeBracketSectionHeadings(lyrics, occasion);
        const normalizedVoiceGender = normalizeVoiceGender(voiceGender);
        const negativeTags = [];
        if (KIE_SUNO_NEGATIVE_TAGS) {
            negativeTags.push(KIE_SUNO_NEGATIVE_TAGS);
        }
        if (voiceDirectives.negativeTags?.length) {
            negativeTags.push(...voiceDirectives.negativeTags);
        }

        const inputPayload = {
            custom_mode: true,
            instrumental: Boolean(makeInstrumental),
            model: KIE_SUNO_MODEL,
            title: buildSunoTitle({ occasion, style }).slice(0, 80),
            style: String(style || "").slice(0, 1000),
            lyrics: String(sanitizedLyrics || "").slice(0, 5000),
            variety: 4,
            weirdness_constraint: 0.55,
            style_weight: 0.55,
        };

        if (normalizedVoiceGender && !makeInstrumental) {
            inputPayload.vocal_gender = normalizedVoiceGender === "male" ? "m" : "f";
        }
        if (negativeTags.length) {
            inputPayload.negative_tags = negativeTags.join(", ");
        }

        const payload = {
            model: "ai-music-api/generate",
            callBackUrl: callbackUrl,
            input: inputPayload,
        };

        if (sessionId) {
            upsertTempMusicSession(sessionId, {
                clientName: String(clientName || "").trim().slice(0, 80),
                customerPhone: normalizedPhone,
                customerEmail: normalizedEmail,
                clientIp,
                occasion,
                style: STYLE_DISPLAY_NAMES[musicStyle] || musicStyle || baseStyle,
                voiceGender: normalizedVoiceGender || "female",
                lyrics,
            });
        }

        const response = await fetch("https://api.kie.ai/api/v1/jobs/createTask", {
            method: "POST",
            headers: {
                Authorization: "Bearer " + KIE_SUNO_API_KEY,
                "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
        });

        const data = await response.json();

        if (!response.ok || data?.code !== 200) {
            if (shouldRefundCredit) {
                refundDailyPreviewQuota(consumedQuotaKeys, consumedQuotaStamp);
                shouldRefundCredit = false;
            }
            return res.status(response.ok ? 502 : response.status).json({ error: data?.msg || data?.message || "Failed to start music generation." });
        }

        const taskId = data?.data?.taskId || data?.taskId;
        if (!taskId) {
            if (shouldRefundCredit) {
                refundDailyPreviewQuota(consumedQuotaKeys, consumedQuotaStamp);
                shouldRefundCredit = false;
            }
            return res.status(502).json({ error: "Kie AI did not return a valid taskId." });
        }

        const conversionId1 = buildSunoVariantId(taskId, 0);
        const conversionId2 = buildSunoVariantId(taskId, 1);

        if (sessionId) {
            upsertTempMusicSession(sessionId, {
                sunoTaskId: taskId,
                conversionId1,
                conversionId2,
            });
        }

        return res.json({
            task_id: taskId,
            conversion_id_1: conversionId1,
            conversion_id_2: conversionId2,
            eta: data?.data?.estimatedTime || data?.estimatedTime || 180,
            credits_remaining: testMode || whitelisted || hasPaidGeneration ? null : creditsRemaining,
            preview_access: true,
            test_mode: testMode,
            whitelisted,
            paid_generation: hasPaidGeneration,
            provider: "kie-suno",
        });
    } catch (error) {
        if (shouldRefundCredit) {
            refundDailyPreviewQuota(consumedQuotaKeys, consumedQuotaStamp);
        }
        return res.status(500).json({ error: error.message || "Internal error while starting music generation." });
    }
});

app.get("/api/music/status", async (req, res) => {
    try {
        if (!KIE_SUNO_API_KEY) {
            return res.status(400).json({ error: "KIE_SUNO_API_KEY is not configured in the .env file." });
        }

        const conversionId = req.query.conversion_id;
        if (!conversionId) {
            return res.status(400).json({ error: "conversion_id is required." });
        }

        const parsed = parseSunoVariantId(conversionId);
        const response = await fetch("https://api.kie.ai/api/v1/jobs/recordInfo?taskId=" + encodeURIComponent(parsed.taskId), {
            method: "GET",
            headers: {
                Authorization: "Bearer " + KIE_SUNO_API_KEY,
                "Content-Type": "application/json",
            },
        });

        const data = await response.json();

        if (!response.ok || data?.code !== 200) {
            return res.status(response.ok ? 502 : response.status).json({ error: data?.msg || data?.message || "Failed to check music generation status." });
        }

        const taskPayload = data?.data || data;
        const rawStatus = normalizeSunoStatus(taskPayload);
        const actualAudioUrl = resolveSunoAudioUrl(taskPayload, conversionId);
        const safeStatus = actualAudioUrl ? "COMPLETED" : rawStatus;
        const adminToken = req.headers["authorization"]?.replace("Bearer ", "") || req.query.admin_secret;
        const debug = req.query.debug === "1" && Boolean(ADMIN_SECRET && adminToken === ADMIN_SECRET);

        const sessionId = req.query.session_id || "";
        const paidSession = sessionId ? (getPaidMusicSession(sessionId) || getTempMusicSession(sessionId)) : null;
        const isPaid = Boolean(paidSession?.paid);

        // Persist the real audio URL in the session so paid customers can download (My Songs + e-mails)
        if (sessionId && actualAudioUrl) {
            const urlPayload = parsed.index === 0
                ? { downloadUrl1: actualAudioUrl, conversionId1: conversionId }
                : { downloadUrl2: actualAudioUrl, conversionId2: conversionId };
            upsertTempMusicSession(sessionId, urlPayload);
            if (getPaidMusicSession(sessionId)?.paid) {
                upsertPaidMusicSession(sessionId, urlPayload);
            }
        }

        // ALWAYS mask the actual Suno URL via proxy to prevent direct download bypassing.
        const proxiedAudioUrl = actualAudioUrl ? `/api/music/proxy-preview?conversion_id=${encodeURIComponent(conversionId)}&session_id=${encodeURIComponent(sessionId)}` : "";

        return res.json({
            status: safeStatus,
            audio_url: proxiedAudioUrl || "",
            source_status: rawStatus,
            raw: debug ? taskPayload : undefined,
            provider: "kie-suno",
        });
    } catch (error) {
        return res.status(500).json({ error: error.message || "Internal error while checking music generation status." });
    }
});

app.get("/api/music/proxy-preview", async (req, res) => {
    try {
        const sessionId = String(req.query.session_id || "").trim();
        const version = Number(req.query.version || 1) === 2 ? 2 : 1;
        const storedSession = sessionId ? (getPaidMusicSession(sessionId) || getTempMusicSession(sessionId)) : null;
        const conversionId = String(
            req.query.conversion_id ||
            (version === 2 ? storedSession?.conversionId2 : storedSession?.conversionId1) ||
            ""
        ).trim();

        let audioUrl = "";
        let trackDuration = 0;

        if (conversionId) {
            const parsed = parseSunoVariantId(conversionId);
            const response = await fetch("https://api.kie.ai/api/v1/jobs/recordInfo?taskId=" + encodeURIComponent(parsed.taskId), {
                headers: { Authorization: "Bearer " + KIE_SUNO_API_KEY }
            });
            const data = await response.json().catch(() => ({}));
            const taskPayload = data?.data || data;
            audioUrl = resolveSunoAudioUrl(taskPayload, conversionId) || "";
            const previewTrack = extractSunoTracks(taskPayload)[parsed.index] || extractSunoTracks(taskPayload)[0] || {};
            trackDuration = Number(previewTrack.duration || 0);
        }

        if (!audioUrl && storedSession) {
            audioUrl = (version === 2 ? storedSession.downloadUrl2 : storedSession.downloadUrl1) || "";
        }

        if (!audioUrl) return res.status(404).json({ error: "Audio not ready" });

        const isPaid = Boolean(storedSession?.paid || (sessionId && paidSessions.get(sessionId)?.paid));

        const isHttps = audioUrl.startsWith('https');
        const getLib = isHttps ? require('https') : require('http');
        getLib.get(audioUrl, (proxyRes) => {
            if (proxyRes.statusCode !== 200) {
                return res.status(proxyRes.statusCode).end();
            }
            
            res.setHeader('Content-Type', 'audio/mpeg');
            res.setHeader('Accept-Ranges', 'none'); 

            if (isPaid) {
                proxyRes.pipe(res);
            } else {
                const contentLength = Number(proxyRes.headers['content-length'] || 0);
                const PREVIEW_SECONDS_LIMIT = 62;
                const MAX_BYTES = (contentLength > 0 && trackDuration > PREVIEW_SECONDS_LIMIT)
                    ? Math.floor(contentLength * (PREVIEW_SECONDS_LIMIT / trackDuration))
                    : 1450000;
                let downloaded = 0;
                
                proxyRes.on('data', (chunk) => {
                    if (downloaded >= MAX_BYTES) return;
                    
                    if (downloaded + chunk.length > MAX_BYTES) {
                        res.write(chunk.slice(0, MAX_BYTES - downloaded));
                        downloaded = MAX_BYTES;
                        res.end();
                        proxyRes.destroy(); 
                    } else {
                        res.write(chunk);
                        downloaded += chunk.length;
                    }
                });
                proxyRes.on('end', () => { if (!res.writableEnded) res.end(); });
                proxyRes.on('error', () => { if (!res.writableEnded) res.end(); });
            }
        }).on('error', () => res.status(500).end());
    } catch (e) {
        res.status(500).end();
    }
});

app.post("/api/kie/suno/callback", (req, res) => {
    try {
        const body = req.body || {};
        const dataObj = body.data || body;
        const parsedResult = safeParseJsonObject(dataObj.resultJson) || safeParseJsonObject(body.resultJson);
        const incomingTaskId = String(
            dataObj.task_id ||
            dataObj.taskId ||
            body.taskId ||
            dataObj?.response?.resultObject?.taskId ||
            parsedResult?.resultObject?.taskId ||
            ""
        ).trim();
        const c1 = incomingTaskId ? buildSunoVariantId(incomingTaskId, 0) : "";
        const c2 = incomingTaskId ? buildSunoVariantId(incomingTaskId, 1) : "";
        const u1 = incomingTaskId ? resolveSunoAudioUrl(dataObj, c1) || resolveSunoAudioUrl(body, c1) : "";
        const u2 = incomingTaskId ? resolveSunoAudioUrl(dataObj, c2) || resolveSunoAudioUrl(body, c2) : "";
        if (incomingTaskId && u1 && u2) {
            let matchedSessionId = "";
            for (const s of tempMusicSessions.values()) {
                const sTask = s?.sunoTaskId || (s?.conversionId1 ? parseSunoVariantId(s.conversionId1).taskId : "");
                if (sTask === incomingTaskId) {
                    matchedSessionId = s.sessionId;
                    break;
                }
            }
            if (!matchedSessionId) {
                for (const ps of paidMusicSessions.values()) {
                    const pTask = ps?.sunoTaskId || (ps?.conversionId1 ? parseSunoVariantId(ps.conversionId1).taskId : "");
                    if (pTask === incomingTaskId) {
                        matchedSessionId = ps.sessionId;
                        break;
                    }
                }
            }
            if (matchedSessionId) {
                const patch = {
                    sunoTaskId: incomingTaskId,
                    downloadUrl1: u1,
                    downloadUrl2: u2,
                    conversionId1: c1,
                    conversionId2: c2,
                };
                if (tempMusicSessions.has(matchedSessionId) || !getPaidMusicSession(matchedSessionId)?.paid) {
                    upsertTempMusicSession(matchedSessionId, patch, { preserveTimestamps: true });
                }
                if (getPaidMusicSession(matchedSessionId)?.paid) {
                    upsertPaidMusicSession(matchedSessionId, patch);
                    const baseUrl = getBaseUrl(req);
                    setTimeout(() => sendMusicReadyEmailIfEligible(matchedSessionId, baseUrl).catch(console.error), 0);
                }
            }
        }
    } catch (err) {
        console.warn("[suno-callback] error:", err.message);
    }
    return res.status(200).json({ ok: true });
});

app.post("/api/kie/suno/video-callback", (req, res) => {
    try {
        const payload = req.body;
        console.log("[Video Callback] Received payload:", JSON.stringify(payload));

        if (!payload || !payload.taskId) {
            return res.status(400).json({ ok: false, error: "Missing taskId" });
        }

        const videoTaskId = payload.taskId;
        const status = (payload.successFlag || payload.status || "").toUpperCase();
        const videoUrl = payload.response?.videoUrl || payload.response?.video_url || payload.video_url || payload.url;

        // Find which session this belongs to and save the video URL
        for (const [sessionId, session] of paidMusicSessions.entries()) {
            if (session.videoTaskId1 === videoTaskId) {
                if ((status === "SUCCESS" || status === "SUCCESSFUL") && videoUrl) {
                    session.videoUrl1 = videoUrl;
                    paidMusicSessions.set(sessionId, session);
                    persistPaidMusicSessions(sessionId);
                    // Send email notification (async, don't block response)
                    const baseUrl = req.protocol + "://" + req.get("host");
                    sendVideoReadyEmailIfEligible(sessionId, baseUrl).catch(console.error);
                }
                break;
            } else if (session.videoTaskId2 === videoTaskId) {
                if ((status === "SUCCESS" || status === "SUCCESSFUL") && videoUrl) {
                    session.videoUrl2 = videoUrl;
                    paidMusicSessions.set(sessionId, session);
                    persistPaidMusicSessions(sessionId);
                    // Send email notification (async, don't block response)
                    const baseUrl = req.protocol + "://" + req.get("host");
                    sendVideoReadyEmailIfEligible(sessionId, baseUrl).catch(console.error);
                }
                break;
            }
        }

        return res.status(200).json({ ok: true });
    } catch (e) {
        console.error("[Video Callback Error]", e);
        return res.status(500).json({ ok: false, error: e.message });
    }
});

app.post("/api/music/create-video", aiRateLimit, async (req, res) => {
    try {
        if (!KIE_SUNO_API_KEY) {
            return res.status(400).json({ error: "API Key not configured." });
        }
        const { sessionId, version } = req.body;
        if (!sessionId || !version) {
            return res.status(400).json({ error: "sessionId and version are required." });
        }
        const session = getPaidMusicSession(sessionId);
        if (!session || !session.paid) {
            return res.status(403).json({ error: "Only unlocked/paid songs can generate music videos." });
        }

        const variantId = version === 1 
            ? (session.conversion_id_1 || session.conversionId1) 
            : (session.conversion_id_2 || session.conversionId2);
            
        if (!variantId) {
            return res.status(400).json({ error: "No generated song found for this version." });
        }
        
        const { taskId, index } = parseSunoVariantId(variantId);
        
        // Fetch the track info from Kie to get the specific audioId
        const statusResponse = await fetch("https://api.kie.ai/api/v1/jobs/recordInfo?taskId=" + encodeURIComponent(taskId), {
            method: "GET",
            headers: {
                Authorization: "Bearer " + KIE_SUNO_API_KEY,
                "Content-Type": "application/json",
            },
        });
        
        let statusData;
        try {
            statusData = await statusResponse.json();
        } catch (e) {
            return res.status(502).json({ error: "Failed to parse response from Kie AI while fetching track info." });
        }
        
        const taskPayload = statusData?.data || statusData;
        const tracks = extractSunoTracks(taskPayload);
        const track = tracks[index] || tracks[0];
        
        if (!track || !track.id) {
            return res.status(404).json({ error: "Could not find the audio track to generate the video." });
        }
        
        // Now call the mp4 generate API
        const videoResponse = await fetch("https://api.kie.ai/api/v1/mp4/generate", {
            method: "POST",
            headers: {
                Authorization: "Bearer " + KIE_SUNO_API_KEY,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                taskId: taskId,
                audioId: track.id,
                callBackUrl: getBaseUrl(req) + "/api/kie/suno/video-callback",
                author: "Memory Tune",
                domainName: "memorytune.co.uk"
            })
        });
        
        let videoData;
        try {
            videoData = await videoResponse.json();
        } catch (e) {
            return res.status(502).json({ error: "Failed to parse response from Kie AI while generating video." });
        }
        
        if (!videoResponse.ok || videoData?.code !== 200) {
            return res.status(videoResponse.status).json({ error: videoData?.msg || videoData?.message || "Failed to start video generation." });
        }
        
        const videoTaskId = videoData?.data?.taskId || videoData?.data?.task_id || videoData?.taskId || videoData?.task_id;
        
        if (!videoTaskId) {
            console.error("[create-video] Kie response missing taskId:", JSON.stringify(videoData));
            return res.status(502).json({ error: "Kie AI did not return a video task ID. Response: " + JSON.stringify(videoData) });
        }
        
        const v = Number(version);
        if (v === 1) {
            upsertPaidMusicSession(sessionId, { videoTaskId1: videoTaskId });
        } else {
            upsertPaidMusicSession(sessionId, { videoTaskId2: videoTaskId });
        }
        
        return res.json({ success: true, videoTaskId });
        
    } catch (error) {
        return res.status(500).json({ error: error.message });
    }
});

// Proxy endpoint to force-download cross-origin audio/video files
app.get("/api/music/download", async (req, res) => {
    const { url, filename } = req.query;
    if (!url) return res.status(400).json({ error: "url is required" });
    
    // Only allow trusted domains (shared with /api/download)
    let hostname;
    try {
        hostname = new URL(url).hostname;
    } catch {
        return res.status(400).json({ error: "Invalid URL" });
    }
    if (!DOWNLOAD_PROXY_ALLOWED_DOMAINS.some(d => hostname === d || hostname.endsWith("." + d))) {
        return res.status(403).json({ error: "Domain not allowed for download proxy." });
    }
    
    try {
        const upstream = await fetch(url);
        if (!upstream.ok) return res.status(502).json({ error: "Failed to fetch file from source." });
        
        const contentType = upstream.headers.get("content-type") || "audio/mpeg";
        const safeFilename = (filename || "memorytune-song").replace(/[^a-zA-Z0-9 ._-]/g, "_");
        const ext = contentType.includes("mp4") || safeFilename.endsWith(".mp4") ? ".mp4" : ".mp3";
        
        res.setHeader("Content-Type", contentType);
        res.setHeader("Content-Disposition", `attachment; filename="${safeFilename}${safeFilename.endsWith(ext) ? "" : ext}"`);
        res.setHeader("Cache-Control", "no-cache");
        if (upstream.headers.get("content-length")) {
            res.setHeader("Content-Length", upstream.headers.get("content-length"));
        }
        
        const reader = upstream.body.getReader();
        const pump = async () => {
            const { done, value } = await reader.read();
            if (done) { res.end(); return; }
            res.write(Buffer.from(value));
            return pump();
        };
        await pump();
    } catch (err) {
        if (!res.headersSent) res.status(500).json({ error: err.message });
    }
});

app.get("/api/music/video-status", async (req, res) => {
    try {
        const { videoTaskId, sessionId, version } = req.query;
        if (!videoTaskId || !sessionId || !version) {
            return res.status(400).json({ error: "videoTaskId, sessionId, and version are required." });
        }
        
        // Fast path: check if webhook already saved it
        const session = paidMusicSessions.get(sessionId);
        if (session) {
            const v = Number(version);
            if (v === 1 && session.videoUrl1) {
                return res.json({ status: "SUCCESS", videoUrl: session.videoUrl1 });
            }
            if (v === 2 && session.videoUrl2) {
                return res.json({ status: "SUCCESS", videoUrl: session.videoUrl2 });
            }
        }

        const response = await fetch("https://api.kie.ai/api/v1/mp4/record-info?taskId=" + encodeURIComponent(videoTaskId), {
            method: "GET",
            headers: {
                Authorization: "Bearer " + KIE_SUNO_API_KEY,
                "Content-Type": "application/json",
            },
        });
        
        let data;
        try {
            data = await response.json();
        } catch (e) {
            return res.status(502).json({ error: "Failed to parse response from Kie AI while checking video status." });
        }
        
        const payload = data?.data || data;
        const status = (payload?.status || payload?.successFlag || "").toUpperCase();
        const finalUrl = payload?.response?.videoUrl || payload?.response?.video_url || payload?.video_url || payload?.videoUrl || payload?.url || payload?.file_url;
        
        if ((status === "SUCCESS" || status === "SUCCESSFUL") && finalUrl) {
            const v = Number(version);
            if (v === 1) {
                upsertPaidMusicSession(sessionId, { videoUrl1: finalUrl });
            } else if (v === 2) {
                upsertPaidMusicSession(sessionId, { videoUrl2: finalUrl });
            }
            return res.json({ status: "SUCCESS", videoUrl: finalUrl });
        } else if (status === "FAILED" || status === "ERROR" || status === "CREATE_TASK_FAILED" || status === "GENERATE_MP4_FAILED") {
            return res.json({ status: "FAILED", error: payload?.msg || "Video generation failed." });
        } else if (status === "SUCCESS" || status === "SUCCESSFUL") {
            // It says SUCCESS but missing url, maybe still processing? Wait for it.
            return res.json({ status: "PENDING" });
        } else {
            return res.json({ status: "PENDING" });
        }
        
    } catch (error) {
        return res.status(500).json({ error: error.message });
    }
});

function generateEmotionalCouponCode() {
    const prefixes = ["MEMORIES", "STORY", "MOMENT", "LOVE", "FOREVER", "SPECIAL", "HEART", "TUNES"];
    const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
    const randomChars = crypto.randomBytes(2).toString("hex").toUpperCase();
    return `${prefix}-${randomChars}`;
}

function markPaid(sessionId, payload = {}) {
    if (!sessionId) return;
    const paidAt = new Date().toISOString();
    const tempSession = tempMusicSessions.get(sessionId) || orderReports.get(sessionId) || {};
    const existingPaidSession = paidMusicSessions.get(sessionId) || {};
    const alreadyRewarded = Boolean(tempSession.creditRewarded || existingPaidSession.creditRewarded);
    const customerEmail = normalizeEmailAddress(tempSession.customerEmail || existingPaidSession.customerEmail || "");
    const savedIp = String(tempSession.clientIp || existingPaidSession.clientIp || "").trim();
    let rewardedWallet = null;
    if (!alreadyRewarded) {
        if (customerEmail) rewardedWallet = rewardPreviewCredit(`email:${customerEmail}`);
        if (savedIp) rewardPreviewCredit(`ip:${savedIp}`);
    }
    const alreadyGeneratedMusic = Boolean(
        (tempSession.downloadUrl1 && tempSession.downloadUrl2) ||
        (existingPaidSession.downloadUrl1 && existingPaidSession.downloadUrl2)
    );
    
    // Check if an existing dynamic coupon was used
    const appliedCouponCode = tempSession.appliedCoupon || existingPaidSession.appliedCoupon;
    if (appliedCouponCode) {
        const dyn = dynamicCoupons.get(appliedCouponCode.trim().toUpperCase());
        if (dyn) {
            upsertDynamicCoupon(dyn.code, { used: true, usedAt: paidAt, usedBySession: sessionId });
        }
    }

    // Generate new coupon for next purchase
    let nextPurchaseCoupon = tempSession.nextPurchaseCoupon || existingPaidSession.nextPurchaseCoupon;
    if (!nextPurchaseCoupon) {
        nextPurchaseCoupon = generateEmotionalCouponCode();
        upsertDynamicCoupon(nextPurchaseCoupon, {
            type: "fixed",
            value: 10,
            expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000,
            used: false,
            createdAt: paidAt,
            generatedForSession: sessionId
        });
    }

    const paidPayload = {
        paid: true,
        at: paidAt,
        paymentId: payload.paymentId || null,
        status: payload.status || null,
        creditRewarded: Boolean(alreadyRewarded || rewardedWallet),
        paidGenerationUsed: alreadyGeneratedMusic,
        nextPurchaseCoupon,
    };
    paidSessions.set(sessionId, paidPayload);
    const savedTempSession = upsertTempMusicSession(sessionId, { ...paidPayload, paidAt });
    upsertPaidMusicSession(sessionId, {
        ...savedTempSession,
        ...paidPayload,
        paidAt,
        paymentId: paidPayload.paymentId,
        status: paidPayload.status,
        creditRewarded: paidPayload.creditRewarded,
    });
}

async function syncPayPalOrderForSession(sessionId, req) {
    if (!sessionId) return null;

    const session = getTempMusicSession(sessionId) || getPaidMusicSession(sessionId);
    if (!session || session.paid || !session.paypalOrderId) {
        return session;
    }

    const accessToken = await getPayPalAccessToken();
    const orderResponse = await fetch(`${getPayPalBaseUrl()}/v2/checkout/orders/${encodeURIComponent(session.paypalOrderId)}`, {
        method: "GET",
        headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
        },
    });

    const orderData = await orderResponse.json();
    if (!orderResponse.ok) {
        throw new Error(orderData?.message || orderData?.details?.[0]?.description || "Could not read PayPal order status.");
    }

    upsertTempMusicSession(sessionId, {
        paypalOrderId: session.paypalOrderId,
        paypalOrderStatus: orderData?.status || session.paypalOrderStatus || null,
    });

    if (orderData?.status === "COMPLETED") {
        const captureId = orderData?.purchase_units?.[0]?.payments?.captures?.[0]?.id || session.paypalOrderId;
        markPaid(sessionId, { paymentId: captureId, status: orderData.status });
    } else if (PAYPAL_ENV === "sandbox" && orderData?.status === "APPROVED") {
        // Sandbox frequently leaves approved orders without a final completed capture.
        // For local testing only, treat APPROVED as paid so the release flow can be verified.
        markPaid(sessionId, { paymentId: session.paypalOrderId, status: "APPROVED_SANDBOX" });
    }

    const latest = getPaidMusicSession(sessionId) || getTempMusicSession(sessionId);
    if (latest?.paid) {
        const baseUrl = getBaseUrl(req);
        setTimeout(() => {
            sendMusicReadyEmailIfEligible(sessionId, baseUrl).catch((error) => {
                console.error("Error sending automatic music-ready email after PayPal sync", error);
            });
        }, 0);
    }

    return latest;
}

async function syncStripeCheckoutForSession(sessionId, req, providedStripeSessionId = "") {
    if (!STRIPE_SECRET_KEY || !sessionId) return null;

    const existingSession = getTempMusicSession(sessionId) || getPaidMusicSession(sessionId);
    const stripeSessionId = String(providedStripeSessionId || existingSession?.stripeCheckoutSessionId || "").trim();
    if (!existingSession || existingSession.paid || !stripeSessionId) {
        return existingSession || null;
    }

    const stripe = getStripeClient();
    const checkoutSession = await stripe.checkout.sessions.retrieve(stripeSessionId, {
        expand: ["payment_intent"],
    });
    return applyStripeCheckoutSuccess(sessionId, checkoutSession, req);
}

app.post("/api/music-session/save", (req, res) => {
    try {
        const {
            session_id: sessionId,
            customer_key: customerKey,
            client_name: clientName,
            customer_phone: customerPhone,
            customer_email: customerEmail,
            occasion,
            style,
            voice_gender: voiceGender,
            lyrics,
            title,
            subtitle,
            badge,
            download_url_1: downloadUrl1,
            download_url_2: downloadUrl2,
            conversion_id_1: conversionId1,
            conversion_id_2: conversionId2,
            preview_locked: previewLocked,
            traffic_source: trafficSource,
        } = req.body || {};

        if (!sessionId || !downloadUrl1 || !downloadUrl2) {
            return res.status(400).json({ error: "session_id and music links are required." });
        }

        const existingPaid = getPaidMusicSession(sessionId);
        if (existingPaid?.paid && (existingPaid.downloadUrl1 || existingPaid.downloadUrl2)) {
            return res.status(403).json({ error: "Cannot modify a paid and completed session." });
        }

        const saved = upsertTempMusicSession(sessionId, {
            customerKey: customerKey || "",
            clientName: clientName || "",
            customerPhone: normalizeWhatsAppNumber(customerPhone) || "",
            customerEmail: normalizeEmailAddress(customerEmail) || "",
            occasion: occasion || "",
            style: style || "",
            voiceGender: normalizeVoiceGender(voiceGender) || "female",
            lyrics: lyrics || "",
            title: title || "Your song is ready",
            subtitle: subtitle || "We found your temporary session.",
            badge: badge || "Song ready",
            downloadUrl1,
            downloadUrl2,
            conversionId1: conversionId1 || "",
            conversionId2: conversionId2 || "",
            previewLocked: Boolean(previewLocked),
            trafficSource: normalizeTrafficSource(trafficSource),
        });

        if (saved?.paid || paidSessions.get(sessionId)?.paid) {
            upsertPaidMusicSession(sessionId, {
                ...saved,
                paid: true,
                paidAt: saved.paidAt || paidSessions.get(sessionId)?.at || new Date().toISOString(),
                paymentId: saved.paymentId || paidSessions.get(sessionId)?.paymentId || null,
                status: saved.status || paidSessions.get(sessionId)?.status || "approved",
                creditRewarded: saved.creditRewarded || paidSessions.get(sessionId)?.creditRewarded || false,
            });
            markPaidGenerationUsed(sessionId);
        }

        const baseUrl = getBaseUrl(req);
        setTimeout(() => {
            sendMusicReadyEmailIfEligible(sessionId, baseUrl).catch((error) => {
                console.error("Erro ao enviar e-mail automatico da musica pronta", error);
            });
        }, 0);

        return res.json({
            ok: true,
            expires_at: saved.expiresAt,
        });
    } catch (error) {
        return res.status(500).json({ error: error.message || "We could not save the temporary song session." });
    }
});

app.get("/api/music-session", async (req, res) => {
    const sessionId = req.query.session_id;
    if (!sessionId) {
        return res.status(400).json({ error: "session_id is required." });
    }

    let session = getTempMusicSession(sessionId) || getPaidMusicSession(sessionId);
    if (!session) {
        return res.status(404).json({ error: "Temporary session not found or expired." });
    }
    if ((!session.downloadUrl1 || !session.downloadUrl2) && (session.sunoTaskId || session.conversionId1)) {
        session = await tryRecoverSunoTracksForSession(session);
    }

    return res.json(serializeMusicSession(session, sessionId));
});

app.get("/api/music-library", async (req, res) => {
    let customerKey = String(req.query.customer_key || "").trim();
    let customerPhone = normalizeWhatsAppNumber(req.query.customer_phone || "");
    let customerEmail = normalizeEmailAddress(req.query.customer_email || "");
    const sessionId = String(req.query.session_id || "").trim();

    if (!customerKey && !customerPhone && !customerEmail && !sessionId) {
        return res.status(400).json({ error: "customer_email, customer_key, customer_phone or session_id is required." });
    }

    pruneExpiredTempMusicSessions();
    pruneExpiredPaidMusicSessions();

    const allSessions = [...tempMusicSessions.values(), ...paidMusicSessions.values()];
    const secureMatches = new Set();
    
    allSessions.forEach(session => {
        if (!session) return;
        const sessionKey = String(session.customerKey || "").trim();
        const sessionEmail = normalizeEmailAddress(session.customerEmail || "");
        if (sessionId && session.sessionId === sessionId) secureMatches.add(session);
        if (customerKey && sessionKey === customerKey && customerKey.length > 10) secureMatches.add(session);
        if (customerEmail && sessionEmail && sessionEmail === customerEmail) secureMatches.add(session);
    });

    for (const matched of Array.from(secureMatches)) {
        if (matched && (!matched.downloadUrl1 || !matched.downloadUrl2) && (matched.sunoTaskId || matched.conversionId1)) {
            const refreshed = await tryRecoverSunoTracksForSession(matched);
            if (refreshed && refreshed !== matched) {
                secureMatches.delete(matched);
                secureMatches.add(refreshed);
            }
        }
    }

    let triggeredEmail = false;
    let missingEmailCount = 0;
    
    if (customerPhone) {
        const phoneMatches = allSessions.filter(s => normalizeWhatsAppNumber(s.customerPhone) === customerPhone);
        const insecurePhoneMatches = phoneMatches.filter(s => !secureMatches.has(s));
        
        if (insecurePhoneMatches.length > 0) {
            const withEmail = insecurePhoneMatches.filter(s => s.customerEmail).sort((a,b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime());
            if (withEmail.length > 0) {
                const latest = withEmail[0];
                const baseUrl = getBaseUrl(req);
                sendMusicReadyEmailIfEligible(latest.sessionId, baseUrl, true).catch(console.error);
                triggeredEmail = true;
            } else {
                missingEmailCount = insecurePhoneMatches.length;
            }
        }
    }

    if (triggeredEmail && secureMatches.size === 0 && !customerEmail) {
        return res.status(403).json({ error: "For your security, we just sent a magic link to your email to access your older songs." });
    }
    if (missingEmailCount > 0 && secureMatches.size === 0 && !customerEmail) {
        return res.status(403).json({ error: "We found your songs, but we need your unique session link to show them. Please check the email we sent you when your song was ready." });
    }

    const itemsMap = new Map();
    Array.from(secureMatches).forEach((session) => {
        const item = serializeMusicSession(session, session.sessionId);
        const existing = itemsMap.get(item.session_id) || {};
        itemsMap.set(item.session_id, {
            ...existing,
            ...item,
            paid: Boolean(item.paid || existing.paid),
            is_permanent: Boolean(item.is_permanent || existing.is_permanent),
            expires_at: item.expires_at || existing.expires_at || null,
            paid_at: item.paid_at || existing.paid_at || null,
        });
    });

    return res.json({
        customer_key: customerKey || null,
        customer_phone: customerPhone || null,
        items: Array.from(itemsMap.values())
            .sort((left, right) => new Date(right.updated_at || 0).getTime() - new Date(left.updated_at || 0).getTime()),
    });
});

function requireAdminAuth(req, res, next) {
    if (!ADMIN_SECRET) {
        // If no secret is configured, block access entirely
        return res.status(403).json({ error: "Admin access is not configured." });
    }
    const token = req.headers["authorization"]?.replace("Bearer ", "") || req.query.admin_secret;
    if (!token || token !== ADMIN_SECRET) {
        return res.status(401).json({ error: "Unauthorized." });
    }
    next();
}

app.get("/api/admin/music-archive", requireAdminAuth, (req, res) => {
    pruneExpiredPaidMusicSessions();

    const query = String(req.query.q || "").trim().toLowerCase();
    const items = Array.from(paidMusicSessions.values())
        .map((session) => ({
            ...serializeMusicSession(session, session.sessionId),
            archive_type: "paid",
        }))
        .filter((item) => {
            if (!query) return true;
            const haystack = [
                item.session_id,
                item.customer_key,
                item.client_name,
                item.customer_phone,
                item.occasion,
                item.style,
                item.voice_gender,
                item.title,
                item.subtitle,
                item.payment_id,
                item.payment_status,
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();
            return haystack.includes(query);
        })
        .sort((left, right) => new Date(right.paid_at || right.updated_at || 0).getTime() - new Date(left.paid_at || left.updated_at || 0).getTime());

    return res.json({
        items,
        count: items.length,
    });
});
let lastStripeDisputeSyncMs = 0;

function findOrderSessionIdForStripeEvent(paymentIntentId, chargeEmail) {
    if (paymentIntentId) {
        for (const [sid, rep] of orderReports.entries()) {
            if (rep?.paymentId === paymentIntentId) return sid;
        }
        for (const [sid, ps] of paidMusicSessions.entries()) {
            if (ps?.paymentId === paymentIntentId) return sid;
        }
    }
    const normEmail = normalizeEmailAddress(chargeEmail || "");
    if (normEmail) {
        let bestSid = null;
        let bestTime = -1;
        for (const [sid, rep] of orderReports.entries()) {
            if (rep?.paid && normalizeEmailAddress(rep.customerEmail || "") === normEmail) {
                const t = new Date(rep.paidAt || rep.createdAt || 0).getTime();
                if (t > bestTime) {
                    bestTime = t;
                    bestSid = sid;
                }
            }
        }
        if (bestSid) return bestSid;
    }
    return null;
}

function attachStripeIssueToOrder({ paymentIntentId, chargeObj, disputeInfo, refundInfo }) {
    const chargeEmail = normalizeEmailAddress(
        chargeObj?.billing_details?.email || chargeObj?.receipt_email || ""
    );
    const chargeName = String(chargeObj?.billing_details?.name || "").trim();
    const chargePhone = String(chargeObj?.billing_details?.phone || "").trim();
    const chargeCreatedIso = chargeObj?.created
        ? new Date(chargeObj.created * 1000).toISOString()
        : new Date().toISOString();

    let sid = findOrderSessionIdForStripeEvent(paymentIntentId, chargeEmail);
    if (!sid) {
        const fallbackKey = paymentIntentId || chargeObj?.id;
        if (!fallbackKey) return;
        sid = `stripe_${fallbackKey}`;
        const existing = orderReports.get(sid) || {};
        orderReports.set(sid, {
            sessionId: sid,
            clientName: existing.clientName || chargeName || "Stripe Customer",
            customerEmail: existing.customerEmail || chargeEmail || "",
            customerPhone: existing.customerPhone || chargePhone || "",
            occasion: existing.occasion || "Stripe Payment",
            style: existing.style || "",
            voiceGender: existing.voiceGender || "",
            paid: true,
            orderStatus: disputeInfo ? "contestado" : "reembolsado",
            amountBrl: existing.amountBrl || (chargeObj?.amount ? chargeObj.amount / 100 : 2.99),
            paymentId: paymentIntentId || chargeObj?.id || "",
            paymentStatus: disputeInfo ? `DISPUTE_${String(disputeInfo.status || "").toUpperCase()}` : "REFUNDED",
            createdAt: existing.createdAt || chargeCreatedIso,
            paidAt: existing.paidAt || chargeCreatedIso,
            updatedAt: existing.updatedAt || chargeCreatedIso,
            ...(disputeInfo ? { disputeInfo } : {}),
            ...(refundInfo ? { refundInfo } : {}),
        });
        persistOrderReports(sid);
        return;
    }

    const rep = orderReports.get(sid) || {};
    const patch = {};
    if (disputeInfo) patch.disputeInfo = disputeInfo;
    if (refundInfo) patch.refundInfo = refundInfo;
    if (!rep.customerEmail && chargeEmail) patch.customerEmail = chargeEmail;
    if (!rep.clientName && chargeName) patch.clientName = chargeName;

    orderReports.set(sid, {
        ...rep,
        ...patch,
        sessionId: sid,
    });
    persistOrderReports(sid);

    if (paidMusicSessions.has(sid)) {
        upsertPaidMusicSession(sid, patch);
    }
}

async function syncStripeDisputesAndRefunds(force = false) {
    if (!STRIPE_SECRET_KEY) return { skipped: true };
    const now = Date.now();
    if (!force && now - lastStripeDisputeSyncMs < 60 * 1000) {
        return { cached: true };
    }
    lastStripeDisputeSyncMs = now;

    try {
        const stripe = getStripeClient();
        const [disputesRes, refundsRes] = await Promise.all([
            stripe.disputes.list({ limit: 100, expand: ["data.charge"] }),
            stripe.refunds.list({ limit: 100, expand: ["data.charge"] }),
        ]);

        for (const d of disputesRes?.data || []) {
            const chargeObj = typeof d.charge === "object" && d.charge ? d.charge : null;
            const pi = typeof d.payment_intent === "string"
                ? d.payment_intent
                : (d.payment_intent?.id || (typeof chargeObj?.payment_intent === "string" ? chargeObj.payment_intent : ""));
            attachStripeIssueToOrder({
                paymentIntentId: pi,
                chargeObj,
                disputeInfo: {
                    id: d.id,
                    status: d.status || "needs_response",
                    reason: d.reason || "general",
                    amount: d.amount ? d.amount / 100 : 2.99,
                    currency: String(d.currency || "gbp").toUpperCase(),
                    created_at: d.created ? new Date(d.created * 1000).toISOString() : null,
                    due_by: d.evidence_details?.due_by ? new Date(d.evidence_details.due_by * 1000).toISOString() : null,
                },
            });
        }

        for (const r of refundsRes?.data || []) {
            if (r.status === "failed" || r.status === "canceled") continue;
            const chargeObj = typeof r.charge === "object" && r.charge ? r.charge : null;
            const pi = typeof r.payment_intent === "string"
                ? r.payment_intent
                : (r.payment_intent?.id || (typeof chargeObj?.payment_intent === "string" ? chargeObj.payment_intent : ""));
            attachStripeIssueToOrder({
                paymentIntentId: pi,
                chargeObj,
                refundInfo: {
                    id: r.id,
                    status: r.status || "succeeded",
                    reason: r.reason || "requested_by_customer",
                    amount: r.amount ? r.amount / 100 : 2.99,
                    currency: String(r.currency || "gbp").toUpperCase(),
                    created_at: r.created ? new Date(r.created * 1000).toISOString() : null,
                },
            });
        }
        return {
            ok: true,
            disputes: (disputesRes?.data || []).length,
            refunds: (refundsRes?.data || []).length,
        };
    } catch (err) {
        console.error("[stripe-sync] Error syncing disputes/refunds:", err.message);
        return { ok: false, error: err.message };
    }
}

app.get("/api/admin/orders-report", requireAdminAuth, async (req, res) => {
    await Promise.all([
        syncStripeDisputesAndRefunds(req.query.sync === "1"),
        recoverRecentMissingAudioOrders(10),
    ]);
    return res.json({
        items: getSortedOrderReports(),
        count: orderReports.size,
    });
});

app.get("/api/admin/orders-report.csv", requireAdminAuth, (req, res) => {
    const csv = buildOrdersCsv();
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", "attachment; filename=\"pedidos-musicas.csv\"");
    return res.send(`\uFEFF${csv}`);
});

app.post("/api/admin/orders-report/sync-sheets", requireAdminAuth, async (req, res) => {
    if (!GOOGLE_SHEETS_WEBHOOK_URL) {
        return res.status(400).json({ error: "GOOGLE_SHEETS_WEBHOOK_URL nao configurado." });
    }
    const result = await syncAllOrderReportsToGoogleSheets();
    if (!result.ok) {
        return res.status(502).json(result);
    }
    return res.json({
        ok: true,
        count: result.count,
        synced: result.synced,
    });
});

app.post("/api/payment/create", async (req, res) => {
    try {
        if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
            return res.status(400).json({ error: "PayPal credentials are not configured in the environment." });
        }
        if (!PAYPAL_PRICE_GBP || Number.isNaN(PAYPAL_PRICE_GBP)) {
            return res.status(400).json({ error: "PAYPAL_PRICE_GBP is not configured in the environment." });
        }

        const {
            session_id: sessionId,
            customer_key: customerKey,
            client_name: clientName,
            customer_phone: customerPhone,
            customer_email: customerEmail,
            traffic_source: trafficSource,
            coupon_code: couponCode,
        } = req.body || {};
        if (!sessionId) {
            return res.status(400).json({ error: "session_id is required." });
        }

        upsertTempMusicSession(sessionId, {
            customerKey: customerKey || "",
            clientName: clientName || "",
            customerPhone: normalizeWhatsAppNumber(customerPhone) || "",
            customerEmail: normalizeEmailAddress(customerEmail) || "",
            title: PAYPAL_TITLE,
            subtitle: "Payment started to unlock song production.",
            badge: "Payment started",
            trafficSource: normalizeTrafficSource(trafficSource),
            appliedCoupon: couponCode || null,
        });

        const coupon = resolveCoupon(couponCode);
        const finalPrice = Math.max(0.30, calculateDiscountedPrice(PAYPAL_PRICE_GBP, coupon));

        const accessToken = await getPayPalAccessToken();
        const orderPayload = {
            intent: "CAPTURE",
            purchase_units: [
                {
                    reference_id: sessionId,
                    custom_id: sessionId,
                    description: PAYPAL_TITLE,
                    amount: {
                        currency_code: PAYPAL_CURRENCY,
                        value: finalPrice.toFixed(2),
                    },
                },
            ],
        };

        const response = await fetch(`${getPayPalBaseUrl()}/v2/checkout/orders`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify(orderPayload),
        });

        const data = await response.json();
        if (!response.ok) {
            return res.status(response.status).json({
                error: data?.message || data?.details?.[0]?.description || "Failed to create payment in PayPal.",
            });
        }

        upsertTempMusicSession(sessionId, {
            paypalOrderId: data?.id || null,
            paypalOrderStatus: data?.status || null,
        });

        return res.json({ order_id: data?.id || null });
    } catch (error) {
        return res.status(500).json({ error: error.message || "Internal error while creating payment." });
    }
});

function resolveCoupon(code) {
    if (!code || typeof code !== "string") return null;
    const upperCode = code.trim().toUpperCase();
    if (VALID_COUPONS[upperCode]) {
        return { code: upperCode, ...VALID_COUPONS[upperCode] };
    }
    return null;
}

function calculateDiscountedPrice(basePrice, coupon) {
    if (!coupon) return basePrice;
    let finalPrice = basePrice;
    if (coupon.type === "percent") {
        finalPrice = finalPrice - (finalPrice * (coupon.value / 100));
    } else if (coupon.type === "fixed") {
        finalPrice = finalPrice - coupon.value;
    }
    return finalPrice > 0 ? finalPrice : 0;
}

// Validate Coupon Endpoint
app.post("/api/coupon/validate", (req, res) => {
    try {
        const { code } = req.body;
        const coupon = resolveCoupon(code);
        
        if (coupon) {
            return res.json({ 
                valid: true, 
                code: coupon.code, 
                type: coupon.type, 
                value: coupon.value,
                message: "Coupon applied successfully!"
            });
        } else {
            return res.status(404).json({ valid: false, error: "Invalid, used, or expired coupon." });
        }
    } catch (error) {
        return res.status(500).json({ valid: false, error: "Error validating coupon." });
    }
});

app.post("/api/payment/stripe/create", async (req, res) => {
    try {
        if (!STRIPE_SECRET_KEY) {
            return res.status(400).json({ error: "Stripe is not configured in the environment." });
        }
        if (!getCheckoutPriceGbp() || Number.isNaN(getCheckoutPriceGbp())) {
            return res.status(400).json({ error: "Price configuration error." });
        }

        const {
            session_id: sessionId,
            customer_key: customerKey,
            client_name: clientName,
            customer_phone: customerPhone,
            customer_email: customerEmail,
            traffic_source: trafficSource,
            coupon_code: couponCode,
        } = req.body || {};

        if (!sessionId) {
            return res.status(400).json({ error: "session_id is required." });
        }

        const normalizedPhone = normalizeWhatsAppNumber(customerPhone) || "";
        const normalizedEmail = normalizeEmailAddress(customerEmail) || "";

        upsertTempMusicSession(sessionId, {
            customerKey: customerKey || "",
            clientName: clientName || "",
            customerPhone: normalizedPhone,
            customerEmail: normalizedEmail,
            title: CHECKOUT_TITLE,
            subtitle: "Card checkout started to unlock song production.",
            badge: "Card checkout started",
            trafficSource: normalizeTrafficSource(trafficSource),
            appliedCoupon: couponCode || null,
        });

        // Apply discount if a valid coupon was provided
        let finalPrice = getCheckoutPriceGbp();
        const coupon = resolveCoupon(couponCode);
        finalPrice = calculateDiscountedPrice(finalPrice, coupon);

        sendFacebookCapiEvent("InitiateCheckout", req, {
            email: normalizedEmail,
            phone: normalizedPhone,
            name: clientName
        }, {
            value: finalPrice,
            currency: STRIPE_CURRENCY.toUpperCase(),
            content_name: CHECKOUT_TITLE,
            num_items: 1
        });

        const baseUrl = getBaseUrl(req);

        // Ensure price never drops below £0.30 (no £0 free bypass without verified payment)
        if (finalPrice < 0.30) finalPrice = 0.30;

        const stripe = getStripeClient();
        const checkoutParams = {
            mode: "payment",
            success_url: `${baseUrl}/my-songs?session_id=${encodeURIComponent(sessionId)}&stripe_session_id={CHECKOUT_SESSION_ID}&payment=stripe_success`,
            cancel_url: `${baseUrl}/my-songs?session_id=${encodeURIComponent(sessionId)}&payment=stripe_cancel`,
            billing_address_collection: "auto",
            customer_email: normalizedEmail || undefined,
            line_items: [
                {
                    quantity: 1,
                    price_data: {
                        currency: STRIPE_CURRENCY,
                        unit_amount: Math.round(finalPrice * 100),
                        product_data: {
                            name: CHECKOUT_TITLE,
                            description: "Single one-off payment — no subscription or recurring charges. Instant unlock of both full-length Hi-Fi songs & Lyrics PDF.",
                        },
                    },
                },
            ],
            metadata: {
                session_id: sessionId,
                customer_key: customerKey || "",
                customer_phone: normalizedPhone,
                client_name: clientName || "",
            },
        };

        let checkoutSession;
        try {
            checkoutSession = await stripe.checkout.sessions.create(checkoutParams);
        } catch (stripeErr) {
            if (String(stripeErr?.message || "").includes("payment_method_types")) {
                checkoutSession = await stripe.checkout.sessions.create({
                    ...checkoutParams,
                    payment_method_types: ["card"],
                });
            } else {
                throw stripeErr;
            }
        }

        upsertTempMusicSession(sessionId, {
            stripeCheckoutSessionId: checkoutSession.id,
            stripeCheckoutStatus: checkoutSession.status || null,
            stripePaymentStatus: checkoutSession.payment_status || null,
        });

        return res.json({
            provider: "stripe",
            checkout_url: checkoutSession.url || null,
            stripe_session_id: checkoutSession.id,
        });
    } catch (error) {
        return res.status(500).json({ error: error.message || "Internal error while creating Stripe checkout." });
    }
});

app.post("/api/payment/stripe/confirm", async (req, res) => {
    try {
        if (!STRIPE_SECRET_KEY) {
            return res.status(400).json({ error: "Stripe is not configured in the environment." });
        }

        const {
            session_id: requestedSessionId,
            stripe_session_id: providedStripeSessionId,
        } = req.body || {};

        const existingSession = (requestedSessionId && (getTempMusicSession(requestedSessionId) || getPaidMusicSession(requestedSessionId))) || null;
        const stripeSessionId = String(providedStripeSessionId || existingSession?.stripeCheckoutSessionId || "").trim();
        if (!stripeSessionId) {
            return res.status(400).json({ error: "stripe_session_id is required." });
        }

        const stripe = getStripeClient();
        const checkoutSession = await stripe.checkout.sessions.retrieve(stripeSessionId, {
            expand: ["payment_intent"],
        });

        const sessionId = String(
            requestedSessionId ||
            checkoutSession.metadata?.session_id ||
            existingSession?.sessionId ||
            ""
        ).trim();

        if (!sessionId) {
            return res.status(400).json({ error: "session_id is required to confirm Stripe payment." });
        }

        await applyStripeCheckoutSuccess(sessionId, checkoutSession, req);

        const paid = paidSessions.get(sessionId);
        const tempSession = getTempMusicSession(sessionId);
        const paidSession = getPaidMusicSession(sessionId);
        const session = paidSession || tempSession;
        const isPaid = Boolean(paid?.paid || paidSession?.paid || tempSession?.paid);
        const phone = session?.customerPhone || tempSession?.customerPhone || "";
        const wallet = phone ? previewCreditWallets.get(phone) : null;

        const confirmedAmount = checkoutSession.amount_total ? (checkoutSession.amount_total / 100) : getCheckoutPriceGbp();

        return res.json({
            paid: isPaid,
            amount: confirmedAmount,
            payment_id: session?.paymentId || null,
            payment_status: session?.status || checkoutSession.payment_status || null,
            credits_remaining: wallet ? wallet.credits : null,
            credit_rewarded: Boolean(session?.creditRewarded || paid?.creditRewarded),
            download_url_1: isPaid ? (paidSession?.downloadUrl1 || tempSession?.downloadUrl1 || "") : "",
            download_url_2: isPaid ? (paidSession?.downloadUrl2 || tempSession?.downloadUrl2 || "") : "",
            stripe_session_id: checkoutSession.id,
            stripe_checkout_status: checkoutSession.status || null,
            stripe_payment_status: checkoutSession.payment_status || null,
        });
    } catch (error) {
        return res.status(500).json({ error: error.message || "Internal error while confirming Stripe payment." });
    }
});

app.post("/api/payment/process", async (req, res) => {
    try {
        if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
            return res.status(400).json({ error: "PayPal credentials are not configured in the environment." });
        }
        if (!PAYPAL_PRICE_GBP || Number.isNaN(PAYPAL_PRICE_GBP)) {
            return res.status(400).json({ error: "PAYPAL_PRICE_GBP is not configured in the environment." });
        }

        const {
            session_id: sessionId,
            customer_key: customerKey,
            client_name: clientName,
            customer_phone: customerPhone,
            customer_email: customerEmail,
            order_id: orderId,
            capture_data: captureData,
        } = req.body || {};

        if (!sessionId) {
            return res.status(400).json({ error: "session_id is required." });
        }

        if (!orderId) {
            return res.status(400).json({ error: "order_id is required." });
        }

        const existing = getTempMusicSession(sessionId) || getPaidMusicSession(sessionId) || {};
        const normalizedPhone = normalizeWhatsAppNumber(customerPhone || existing.customerPhone || "") || "";
        const normalizedEmail = normalizeEmailAddress(customerEmail || existing.customerEmail || "");

        upsertTempMusicSession(sessionId, {
            customerKey: customerKey || existing.customerKey || "",
            clientName: clientName || existing.clientName || "",
            customerPhone: normalizedPhone,
            customerEmail: normalizedEmail,
            title: existing.title || PAYPAL_TITLE,
            subtitle: "Payment started to unlock song production.",
            badge: "Payment started",
            trafficSource: existing.trafficSource || null,
            paypalOrderId: orderId,
            paypalOrderStatus: existing.paypalOrderStatus || null,
        });

        const accessToken = await getPayPalAccessToken();
        const orderResponse = await fetch(`${getPayPalBaseUrl()}/v2/checkout/orders/${orderId}`, {
            method: "GET",
            headers: {
                Authorization: `Bearer ${accessToken}`,
                "Content-Type": "application/json",
            },
        });
        const orderData = await orderResponse.json();

        if (!orderResponse.ok) {
            return res.status(400).json({ error: "Could not verify order with PayPal." });
        }

        const status = orderData.status || "";
        const captureId = orderData.purchase_units?.[0]?.payments?.captures?.[0]?.id || orderId;
        const isPaid = status === "COMPLETED" || (PAYPAL_ENV === "sandbox" && status === "APPROVED");

        if (isPaid) {
            markPaid(sessionId, { paymentId: captureId, status: status === "APPROVED" ? "APPROVED_SANDBOX" : status });
        }

        upsertTempMusicSession(sessionId, {
            paypalOrderId: orderId,
            paypalOrderStatus: status || null,
        });

        return res.json({
            payment_id: captureId,
            status,
            status_detail: orderData.purchase_units?.[0]?.payments?.captures?.[0]?.status_details?.reason || null,
            paid: isPaid,
        });
    } catch (error) {
        return res.status(500).json({ error: error.message || "Internal error while processing payment." });
    }
});

app.get("/api/payment/status", async (req, res) => {
    const sessionId = req.query.session_id;
    const stripeSessionId = String(req.query.stripe_session_id || "").trim();
    if (!sessionId) {
        return res.status(400).json({ error: "session_id is required." });
    }
    try {
        await syncPayPalOrderForSession(sessionId, req);
    } catch (error) {
        console.error("Error while syncing PayPal payment status", error);
    }
    try {
        await syncStripeCheckoutForSession(sessionId, req, stripeSessionId);
    } catch (error) {
        console.error("Error while syncing Stripe payment status", error);
    }

    const paid = paidSessions.get(sessionId);
    const tempSession = getTempMusicSession(sessionId);
    const paidSession = getPaidMusicSession(sessionId);
    const session = paidSession || tempSession;
    const isPaid = Boolean(paid?.paid || paidSession?.paid || tempSession?.paid);
    const phone = session?.customerPhone || tempSession?.customerPhone || "";
    const downloadUrl1 = paidSession?.downloadUrl1 || tempSession?.downloadUrl1 || "";
    const downloadUrl2 = paidSession?.downloadUrl2 || tempSession?.downloadUrl2 || "";
    const wallet = phone ? previewCreditWallets.get(phone) : null;
    if (isPaid) {
        const baseUrl = getBaseUrl(req);
        setTimeout(() => {
            sendMusicReadyEmailIfEligible(sessionId, baseUrl).catch((error) => {
                console.error("Erro ao enviar e-mail automatico apos consulta de pagamento", error);
            });
        }, 0);
    }
    return res.json({
        paid: isPaid,
        is_permanent: Boolean(session && !session.expiresAt),
        credits_remaining: wallet ? wallet.credits : null,
        credit_rewarded: Boolean(session?.creditRewarded || paid?.creditRewarded),
        download_url_1: isPaid ? downloadUrl1 : "",
        download_url_2: isPaid ? downloadUrl2 : "",
        paypal_order_id: session?.paypalOrderId || null,
        paypal_order_status: session?.paypalOrderStatus || null,
        stripe_checkout_session_id: session?.stripeCheckoutSessionId || null,
        stripe_checkout_status: session?.stripeCheckoutStatus || null,
        stripe_payment_status: session?.stripePaymentStatus || null,
    });
});

app.get("/api/admin/storage-stats", requireAdminAuth, async (req, res) => {
    let database = { enabled: false };
    try {
        database = await storage.healthCheck();
    } catch (error) {
        database = { enabled: true, ok: false, error: error.message };
    }
    const memory = process.memoryUsage();
    return res.json({
        mode: storage.enabled() ? "postgresql" : "json-files",
        database,
        queue: storage.getStats(),
        records: {
            temp_sessions: tempMusicSessions.size,
            paid_sessions: paidMusicSessions.size,
            credit_wallets: previewCreditWallets.size,
            order_reports: orderReports.size,
            coupons: dynamicCoupons.size,
        },
        process: {
            uptime_s: Math.round(process.uptime()),
            rss_mb: Number((memory.rss / 1048576).toFixed(1)),
            heap_used_mb: Number((memory.heapUsed / 1048576).toFixed(1)),
        },
    });
});

async function gracefulShutdown(signal) {
    console.log(`[shutdown] ${signal} received, flushing pending writes...`);
    try {
        await storage.close();
    } catch (error) {
        console.error("[shutdown] storage close error:", error.message);
    } finally {
        process.exit(0);
    }
}

if (storage.enabled()) {
    process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
    process.on("SIGINT", () => gracefulShutdown("SIGINT"));
}

storageReady
    .then(() => {
        app.listen(PORT, () => {
            console.log(`Memory Tune running at http://localhost:${PORT}${storage.enabled() ? " (storage: PostgreSQL)" : " (storage: JSON files)"}`);
        });
    })
    .catch((error) => {
        console.error("[storage] FATAL: could not initialise persistence layer:", error);
        process.exit(1);
    });
