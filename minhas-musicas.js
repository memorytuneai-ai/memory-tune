const libraryGrid = document.getElementById("libraryGrid");
const libraryEmpty = document.getElementById("libraryEmpty");
const libraryStatus = document.getElementById("libraryStatus");
const libraryIntro = document.getElementById("libraryIntro");
const libraryRecoveryForm = document.getElementById("libraryRecoveryForm");
const libraryRecoveryPhone = document.getElementById("libraryRecoveryPhone");
const LOCAL_LIBRARY_KEY = "ss_music_library_cache";
const CUSTOMER_LIBRARY_KEY_STORAGE = "ss_customer_library_key";
const CUSTOMER_PHONE_STORAGE_KEY = "ss_customer_phone";
const CURRENT_SESSION_KEY = "ss_current_music_session";
const PREVIEW_SECONDS = 60;
let stripeCheckoutEnabled = false;
let currentCheckoutPriceGbp = 2.99;

function getDisplayPriceGbp() {
    const val = Number(currentCheckoutPriceGbp);
    if (Number.isFinite(val) && val > 0) return val;
    return 2.99;
}

function escapeHtml(str) {
    return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}


function trackPixel(eventName, data, options) {
    if (typeof window.fbq !== "function") return;
    if (options && typeof options === "object") {
        window.fbq("track", eventName, data || {}, options);
    } else {
        window.fbq("track", eventName, data || {});
    }
}

function trackGa(eventName, params) {
    if (typeof window.gtag !== "function") return;
    window.gtag("event", eventName, params || {});
}

function normalizeVoiceGender(value = "") {
    const normalized = String(value || "").trim().toLowerCase();
    if (["male", "masculina", "masculine", "man"].includes(normalized)) return "Male";
    if (["female", "feminina", "feminine", "woman"].includes(normalized)) return "Female";
    return "Female";
}

function getApiBaseUrl() {
    const { protocol, hostname, port, origin } = window.location;
    const isLocalHost = hostname === "localhost" || hostname === "127.0.0.1";
    const isFileProtocol = protocol === "file:";

    if (isFileProtocol || (isLocalHost && port && port !== "3000")) {
        return "http://localhost:3000";
    }

    return origin;
}

function apiUrl(path) {
    return `${getApiBaseUrl()}${path}`;
}

function delay(ms) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function getQueryValue(name) {
    return new URLSearchParams(window.location.search).get(name) || "";
}

function normalizeCustomerPhone(value) {
    const digits = String(value || "").replace(/\D/g, "");
    return digits.slice(0, 15);
}

function rememberCustomerLibraryKey(value) {
    const normalized = String(value || "").trim();
    if (!normalized) return "";
    localStorage.setItem(CUSTOMER_LIBRARY_KEY_STORAGE, normalized);
    return normalized;
}

function rememberCustomerPhone(value) {
    const normalized = normalizeCustomerPhone(value);
    if (!normalized) return "";
    localStorage.setItem(CUSTOMER_PHONE_STORAGE_KEY, normalized);
    return normalized;
}

function getCurrentSessionSnapshot() {
    try {
        const raw = localStorage.getItem(CURRENT_SESSION_KEY);
        if (!raw) return null;
        if (raw.trim().startsWith("{")) {
            return JSON.parse(raw);
        }
        return { session_id: raw, sessionId: raw };
    } catch (error) {
        return null;
    }
}

function getCustomerLibraryKey() {
    const queryValue = String(getQueryValue("customer_key") || "").trim();
    if (queryValue) {
        return rememberCustomerLibraryKey(queryValue);
    }

    const existing = String(localStorage.getItem(CUSTOMER_LIBRARY_KEY_STORAGE) || "").trim();
    if (existing) return existing;

    const session = getCurrentSessionSnapshot();
    const sessionKey = String(session?.customer_key || session?.customerKey || "").trim();
    if (sessionKey) {
        return rememberCustomerLibraryKey(sessionKey);
    }

    try {
        const raw = localStorage.getItem(LOCAL_LIBRARY_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) {
            const itemWithKey = parsed.find((item) => String(item?.customer_key || "").trim());
            if (itemWithKey?.customer_key) {
                return rememberCustomerLibraryKey(itemWithKey.customer_key);
            }
        }
    } catch (error) {}

    return "";
}

function getCustomerPhone() {
    const queryValue = rememberCustomerPhone(getQueryValue("customer_phone"));
    if (queryValue) return queryValue;

    const existing = rememberCustomerPhone(localStorage.getItem(CUSTOMER_PHONE_STORAGE_KEY) || "");
    if (existing) return existing;

    const session = getCurrentSessionSnapshot();
    const sessionPhone = rememberCustomerPhone(session?.customer_phone || session?.customerPhone || "");
    if (sessionPhone) return sessionPhone;

    try {
        const raw = localStorage.getItem(LOCAL_LIBRARY_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) {
            const itemWithPhone = parsed.find((item) => normalizeCustomerPhone(item?.customer_phone));
            if (itemWithPhone?.customer_phone) {
                return rememberCustomerPhone(itemWithPhone.customer_phone);
            }
        }
    } catch (error) {}

    return "";
}

function getRequestedRecoveryPhone() {
    return normalizeCustomerPhone(libraryRecoveryPhone?.value || "");
}

function getLocalLibraryItems(customerKey, customerPhone) {
    try {
        const raw = localStorage.getItem(LOCAL_LIBRARY_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(parsed)) return [];

        const now = Date.now();
        const validItems = parsed.filter((item) => {
            const expiresAt = new Date(item?.expires_at || 0).getTime();
            return item?.session_id && expiresAt > now;
        });

        if (validItems.length !== parsed.length) {
            localStorage.setItem(LOCAL_LIBRARY_KEY, JSON.stringify(validItems));
        }

        if (!customerKey && !customerPhone) return validItems;

        return validItems.filter((item) => {
            const itemKey = String(item?.customer_key || "").trim();
            const itemPhone = normalizeCustomerPhone(item?.customer_phone || "");
            if (customerKey && itemKey === customerKey) return true;
            if (customerPhone && itemPhone === customerPhone) return true;
            return false;
        });
    } catch (error) {
        return [];
    }
}

function saveLocalLibraryItems(items) {
    try {
        const raw = localStorage.getItem(LOCAL_LIBRARY_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        const preserved = Array.isArray(parsed)
            ? parsed.filter((entry) => !items.some((item) => item?.session_id === entry?.session_id))
            : [];
        localStorage.setItem(LOCAL_LIBRARY_KEY, JSON.stringify([...items, ...preserved]));
    } catch (error) {
        localStorage.setItem(LOCAL_LIBRARY_KEY, JSON.stringify(items));
    }
}

function mergeLibraryItems(serverItems, localItems) {
    const merged = new Map();

    localItems.forEach((item) => {
        if (!item?.session_id) return;
        merged.set(item.session_id, {
            ...item,
            paid: Boolean(item.paid),
            download_url_1: item.paid ? item.download_url_1 || "" : "",
            download_url_2: item.paid ? item.download_url_2 || "" : "",
            preview_url_1: item.preview_url_1 || item.download_url_1 || "",
            preview_url_2: item.preview_url_2 || item.download_url_2 || "",
        });
    });

    serverItems.forEach((item) => {
        if (!item?.session_id) return;
        const existing = merged.get(item.session_id) || {};
        const isPaid = Boolean(item.paid || existing.paid);
        merged.set(item.session_id, {
            ...existing,
            ...item,
            paid: isPaid,
            download_url_1: isPaid ? item.download_url_1 || existing.download_url_1 || "" : "",
            download_url_2: isPaid ? item.download_url_2 || existing.download_url_2 || "" : "",
            preview_url_1: item.preview_url_1 || existing.preview_url_1 || item.download_url_1 || "",
            preview_url_2: item.preview_url_2 || existing.preview_url_2 || item.download_url_2 || "",
        });
    });

    return Array.from(merged.values()).sort(
        (left, right) => new Date(right.updated_at || right.created_at || 0).getTime() - new Date(left.updated_at || left.created_at || 0).getTime()
    );
}

function upsertLocalLibraryItem(item) {
    if (!item?.session_id) return;
    const customerKey = item.customer_key || getCustomerLibraryKey();
    const customerPhone = normalizeCustomerPhone(item.customer_phone || getCustomerPhone());
    if (customerKey) rememberCustomerLibraryKey(customerKey);
    if (customerPhone) rememberCustomerPhone(customerPhone);
    const existingItems = getLocalLibraryItems("", "");
    const existing = existingItems.find((entry) => entry.session_id === item.session_id) || {};
    const nextItems = [
        {
            ...existing,
            ...item,
            paid: Boolean(item.paid),
            download_url_1: item.paid ? item.download_url_1 || existing.download_url_1 || "" : "",
            download_url_2: item.paid ? item.download_url_2 || existing.download_url_2 || "" : "",
            preview_url_1: item.preview_url_1 || item.download_url_1 || existing.preview_url_1 || existing.download_url_1 || "",
            preview_url_2: item.preview_url_2 || item.download_url_2 || existing.preview_url_2 || existing.download_url_2 || "",
            updated_at: item.updated_at || new Date().toISOString(),
        },
        ...existingItems.filter((entry) => entry.session_id !== item.session_id),
    ];
    saveLocalLibraryItems(nextItems);
}

function setLibraryStatus(message, isError = false) {
    if (!libraryStatus) return;
    if (!message) {
        libraryStatus.hidden = true;
        libraryStatus.textContent = "";
        libraryStatus.classList.remove("is-error");
        return;
    }

    libraryStatus.hidden = false;
    libraryStatus.textContent = message;
    libraryStatus.classList.toggle("is-error", isError);
}

function formatDate(dateText) {
    if (!dateText) return "Date unavailable";
    const date = new Date(dateText);
    if (Number.isNaN(date.getTime())) return "Date unavailable";
    return new Intl.DateTimeFormat("en-GB", {
        dateStyle: "short",
        timeStyle: "short",
    }).format(date);
}

function buildProxyDownloadUrl(url, filename) {
    if (!url) return url;
    // If it's already our own server, use as-is
    if (url.startsWith("/") || url.includes(window.location.hostname)) return url;
    const params = new URLSearchParams({ url, filename: filename || "memorytune-song" });
    return apiUrl("/api/music/download?" + params.toString());
}

function triggerDownload(url, filename) {
    const proxyUrl = buildProxyDownloadUrl(url, filename);
    const link = document.createElement("a");
    link.href = proxyUrl;
    link.rel = "noopener";
    link.download = filename || "memorytune-song";
    document.body.appendChild(link);
    link.click();
    link.remove();
}

function attachPreviewLimiter(audioEl) {
    if (!audioEl) return;
    audioEl.removeEventListener("timeupdate", audioEl.__limitHandler || (() => {}));
    audioEl.removeEventListener("play", audioEl.__resetHandler || (() => {}));
    audioEl.removeEventListener("ended", audioEl.__endedHandler || (() => {}));
    audioEl.removeEventListener("contextmenu", audioEl.__contextHandler || (() => {}));

    const FADE_START = PREVIEW_SECONDS - 4;
    const noticeEl = audioEl.closest(".library-audio-card")?.querySelector(".preview-ended-notice");

    const limitHandler = () => {
        if (Number.isNaN(audioEl.currentTime)) return;
        const cur = audioEl.currentTime;
        if (cur >= FADE_START && cur < PREVIEW_SECONDS) {
            try { audioEl.volume = Math.max(0.05, (PREVIEW_SECONDS - cur) / 4); } catch {}
        } else if (cur < FADE_START) {
            try { if (audioEl.volume !== 1) audioEl.volume = 1; } catch {}
        }
        if (cur >= PREVIEW_SECONDS) {
            audioEl.pause();
            try { audioEl.volume = 1; } catch {}
            if (noticeEl) noticeEl.hidden = false;
        }
    };

    const resetHandler = () => {
        if (audioEl.currentTime >= PREVIEW_SECONDS - 0.5) {
            audioEl.currentTime = 0;
        }
        try { audioEl.volume = 1; } catch {}
    };

    const endedHandler = () => {
        try { audioEl.volume = 1; } catch {}
        if (noticeEl) noticeEl.hidden = false;
    };

    const contextHandler = (event) => {
        event.preventDefault();
    };

    audioEl.__limitHandler = limitHandler;
    audioEl.__resetHandler = resetHandler;
    audioEl.__endedHandler = endedHandler;
    audioEl.__contextHandler = contextHandler;
    audioEl.addEventListener("timeupdate", limitHandler);
    audioEl.addEventListener("play", resetHandler);
    audioEl.addEventListener("ended", endedHandler);
    audioEl.addEventListener("contextmenu", contextHandler);
}

async function createPayment(sessionId) {
    const item = currentLibraryItems.find((entry) => entry.session_id === sessionId) || {};
    const response = await fetch(apiUrl("/api/payment/create"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            session_id: sessionId,
            customer_key: item.customer_key || getCustomerLibraryKey(),
            traffic_source: item.traffic_source || {},
            client_name: item.client_name || "",
            customer_phone: item.customer_phone || "",
        }),
    });
    const data = await response.json();
    if (!response.ok) {
        throw new Error(data?.error || "We could not start the payment.");
    }
    return data;
}

async function createStripeCheckout(sessionId) {
    const item = currentLibraryItems.find((entry) => entry.session_id === sessionId) || {};
    const response = await fetch(apiUrl("/api/payment/stripe/create"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            session_id: sessionId,
            customer_key: item.customer_key || getCustomerLibraryKey(),
            traffic_source: item.traffic_source || {},
            client_name: item.client_name || "",
            customer_phone: item.customer_phone || "",
            customer_email: item.customer_email || "",
        }),
    });
    const data = await response.json();
    if (!response.ok) {
        throw new Error(data?.error || "We could not start the Stripe checkout.");
    }
    return data;
}

async function startCheckoutForLibraryItem(sessionId, item) {
    const payment = await createPayment(sessionId);
    const embeddedOpened = await openEmbeddedCheckout(
        payment,
        sessionId,
        item,
        async (status) => {
            upsertLocalLibraryItem({
                ...item,
                paid: true,
                download_url_1: status.download_url_1 || "",
                download_url_2: status.download_url_2 || "",
            });
            await loadLibrary();
            setLibraryStatus("Payment confirmed. Your library has been updated.");
        }
    ).catch(() => false);

    if (!embeddedOpened) {
        openEmbeddedPaymentModal();
        setEmbeddedPaymentStatus("We could not open the PayPal checkout from the library right now. Please refresh the page and try again.", true);
        throw new Error("We could not open the PayPal checkout from the library right now. Please refresh the page and try again.");
    }

    return payment;
}

async function startStripeCheckoutForLibraryItem(sessionId) {
    const checkout = await createStripeCheckout(sessionId);
    if (!checkout?.checkout_url) {
        throw new Error("We could not generate the Stripe checkout link.");
    }
    window.location.assign(checkout.checkout_url);
    return checkout;
}

let paymentConfigPromise = null;
let embeddedPaymentModal = null;
let embeddedPayPalButtonsController = null;

function getEmbeddedPaymentModal() {
    if (embeddedPaymentModal) return embeddedPaymentModal;

    const overlay = document.createElement("div");
    overlay.className = "payment-modal-overlay";
    overlay.hidden = true;
    overlay.innerHTML = `
        <div class="payment-modal-backdrop" data-close-payment-modal></div>
        <div class="payment-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="libraryPaymentModalTitle">
            <button type="button" class="payment-modal-close" aria-label="Close payment" data-close-payment-modal>
                <i class="fa-solid fa-xmark"></i>
            </button>
            <div class="payment-modal-head">
                <span class="mini-label">Payment</span>
                <h3 id="libraryPaymentModalTitle">Complete your song without leaving the site</h3>
                <p id="libraryPaymentModalSubtitle">Secure payment via PayPal. Release remains automatic.</p>
            </div>
            <p id="libraryPaymentModalStatus" class="builder-status payment-modal-status" hidden></p>
            <div id="libraryPaymentModalBrick" class="payment-modal-brick"></div>
            <div id="libraryPaymentModalResult" class="payment-modal-result" hidden></div>
        </div>
    `;
    document.body.appendChild(overlay);

    overlay.querySelectorAll("[data-close-payment-modal]").forEach((element) => {
        element.addEventListener("click", () => closeEmbeddedPaymentModal());
    });

    embeddedPaymentModal = {
        overlay,
        status: overlay.querySelector("#libraryPaymentModalStatus"),
        brick: overlay.querySelector("#libraryPaymentModalBrick"),
        result: overlay.querySelector("#libraryPaymentModalResult"),
        subtitle: overlay.querySelector("#libraryPaymentModalSubtitle"),
    };

    return embeddedPaymentModal;
}

function setEmbeddedPaymentStatus(message, isError = false) {
    const modal = getEmbeddedPaymentModal();
    if (!message) {
        modal.status.hidden = true;
        modal.status.textContent = "";
        modal.status.classList.remove("is-error");
        return;
    }

    modal.status.hidden = false;
    modal.status.textContent = message;
    modal.status.classList.toggle("is-error", isError);
}

async function destroyEmbeddedPaymentBrick() {
    if (!embeddedPayPalButtonsController?.close) {
        const modal = embeddedPaymentModal;
        if (modal?.brick) modal.brick.innerHTML = "";
        embeddedPayPalButtonsController = null;
        return;
    }
    try {
        embeddedPayPalButtonsController.close();
    } catch (error) {
        console.error("We could not dispose the current PayPal checkout.", error);
    } finally {
        const modal = embeddedPaymentModal;
        if (modal?.brick) modal.brick.innerHTML = "";
        embeddedPayPalButtonsController = null;
    }
}

function closeEmbeddedPaymentModal() {
    const modal = getEmbeddedPaymentModal();
    modal.overlay.hidden = true;
    document.body.classList.remove("payment-modal-open");
}

function openEmbeddedPaymentModal() {
    const modal = getEmbeddedPaymentModal();
    modal.overlay.hidden = false;
    modal.result.hidden = true;
    modal.result.innerHTML = "";
    modal.brick.hidden = false;
    modal.brick.innerHTML = "";
    modal.subtitle.textContent = "Secure payment via PayPal. Release remains automatic.";
    setEmbeddedPaymentStatus("Loading payment options...");
    document.body.classList.add("payment-modal-open");
}

function renderEmbeddedPaymentResult(result) {
    const modal = getEmbeddedPaymentModal();
    modal.brick.hidden = true;
    modal.result.hidden = false;

    if (result?.paid) {
        modal.subtitle.textContent = "Payment approved. We are releasing your music now.";
        modal.result.innerHTML = `
            <div class="payment-result-card is-success">
                <strong>Payment approved</strong>
                <p>Your song is being released automatically. You can close this window or wait a moment while the library updates.</p>
            </div>
        `;
        return;
    }

    modal.subtitle.textContent = "Payment received. We are confirming it with PayPal.";
    modal.result.innerHTML = `
        <div class="payment-result-card">
            <strong>Payment pending</strong>
            <p>We are tracking the confirmation. As soon as PayPal approves it, your library will update.</p>
        </div>
    `;
}

async function fetchPaymentConfig() {
    if (!paymentConfigPromise) {
        paymentConfigPromise = fetch(apiUrl("/api/payment/config"))
            .then(async (response) => {
                const data = await response.json();
                if (!response.ok) {
                    throw new Error(data?.error || "We could not load the payment configuration.");
                }
                return data;
            })
            .catch((error) => {
                paymentConfigPromise = null;
                throw error;
            });
    }
    return paymentConfigPromise;
}

async function loadPayPalSdk(config) {
    if (window.paypal) return window.paypal;
    await new Promise((resolve, reject) => {
        const existing = document.querySelector('script[data-paypal-sdk="true"]');
        if (existing) {
            existing.addEventListener("load", resolve, { once: true });
            existing.addEventListener("error", reject, { once: true });
            return;
        }

        const script = document.createElement("script");
        const clientId = encodeURIComponent(config?.client_id || "");
        const currency = encodeURIComponent(config?.currency || "GBP");
        script.src = `https://www.paypal.com/sdk/js?client-id=${clientId}&currency=${currency}&intent=capture&components=buttons&locale=en_GB&commit=true`;
        script.async = true;
        script.dataset.paypalSdk = "true";
        script.addEventListener("load", resolve, { once: true });
        script.addEventListener("error", reject, { once: true });
        document.head.appendChild(script);
    });

    return window.paypal;
}

async function processEmbeddedPayment(sessionId, item, orderId, captureData) {
    const response = await fetch(apiUrl("/api/payment/process"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            session_id: sessionId,
            customer_key: item.customer_key || getCustomerLibraryKey(),
            traffic_source: item.traffic_source || {},
            client_name: item.client_name || "",
            customer_phone: item.customer_phone || "",
            customer_email: item.customer_email || "",
            order_id: orderId,
            capture_data: captureData,
        }),
    });

    const data = await response.json();
    if (!response.ok) {
        throw new Error(data?.error || "We could not process the payment.");
    }

    return data;
}

async function openEmbeddedCheckout(payment, sessionId, item, onApproved) {
    const config = await fetchPaymentConfig().catch(() => null);
    if (config?.provider !== "paypal" || !config?.client_id || !payment?.order_id) {
        return false;
    }

    try {
        await loadPayPalSdk(config);
    } catch (error) {
        console.error("We could not load the PayPal SDK.", error);
        return false;
    }

    openEmbeddedPaymentModal();
    await destroyEmbeddedPaymentBrick();

    const modal = getEmbeddedPaymentModal();
    modal.subtitle.textContent = "Pay with PayPal without leaving this page. Your music will be released automatically after approval.";

    const container = document.createElement("div");
    container.className = "paypal-buttons-wrap";
    modal.brick.appendChild(container);

    const buttons = window.paypal.Buttons({
        style: {
            layout: "vertical",
            shape: "rect",
            label: "paypal",
            tagline: false,
        },
        createOrder: async () => payment.order_id,
        onInit: () => {
            setEmbeddedPaymentStatus("");
        },
        onApprove: async (data, actions) => {
            setEmbeddedPaymentStatus("Confirming payment...");
            try {
                const captureData = await actions.order.capture();
                const result = await processEmbeddedPayment(sessionId, item, data.orderID || payment.order_id, captureData);
                renderEmbeddedPaymentResult(result);
                const status = await fetchPaymentStatus(sessionId);
                if (status?.paid) {
                    setEmbeddedPaymentStatus("Payment approved. Updating your library...");
                    await onApproved(status);
                    window.setTimeout(() => {
                        closeEmbeddedPaymentModal();
                    }, 1200);
                } else {
                    setEmbeddedPaymentStatus("Payment started. As soon as approval happens, your library will update.");
                }
            } catch (error) {
                setEmbeddedPaymentStatus(error.message || "We could not process the payment.", true);
                throw error;
            }
        },
        onError: (error) => {
            console.error("PayPal checkout error", error);
            setEmbeddedPaymentStatus("We could not load the embedded PayPal checkout right now.", true);
        },
        onCancel: () => {
            setEmbeddedPaymentStatus("Payment was cancelled. You can try again whenever you are ready.", true);
        },
    });

    if (!buttons?.isEligible || !buttons.isEligible()) {
        setEmbeddedPaymentStatus("PayPal checkout is not available right now.", true);
        return false;
    }

    await buttons.render(container);
    embeddedPayPalButtonsController = buttons;

    return true;
}

async function fetchPaymentStatus(sessionId) {
    const response = await fetch(apiUrl(`/api/payment/status?session_id=${encodeURIComponent(sessionId)}`));
    const data = await response.json();
    if (!response.ok) {
        throw new Error(data?.error || "We could not check the payment.");
    }
    return data;
}

async function confirmStripePayment(sessionId, stripeSessionId) {
    const response = await fetch(apiUrl("/api/payment/stripe/confirm"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            session_id: sessionId,
            stripe_session_id: stripeSessionId,
        }),
    });
    const data = await response.json();
    if (!response.ok) {
        throw new Error(data?.error || "We could not confirm the Stripe payment.");
    }
    return data;
}

async function getApprovedDownloadUrl(sessionId, version) {
    const status = await fetchPaymentStatus(sessionId);
    const url = version === 1
        ? status?.download_url_1 || ""
        : status?.download_url_2 || "";

    if (!status?.paid || !url) {
        throw new Error(`The version ${version} download will be released after payment confirmation.`);
    }

    return url;
}

async function fetchLibraryItems({ customerKey = "", customerPhone = "", sessionId = "" } = {}) {
    const params = new URLSearchParams();
    if (customerKey) params.set("customer_key", customerKey);
    if (customerPhone) params.set("customer_phone", customerPhone);
    if (sessionId) params.set("session_id", sessionId);
    const response = await fetch(apiUrl(`/api/music-library?${params.toString()}`));
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data?.error || "We could not load the library.");
    }
    if (data?.customer_key) rememberCustomerLibraryKey(data.customer_key);
    if (data?.customer_phone) rememberCustomerPhone(data.customer_phone);
    return data.items || [];
}

async function resolveSessionIdentifiers(sessionId, customerKey, customerPhone) {
    if (!sessionId || (customerKey && customerPhone)) {
        return { customerKey, customerPhone };
    }

    try {
        const response = await fetch(apiUrl(`/api/music-session?session_id=${encodeURIComponent(sessionId)}`));
        const sessionData = await response.json().catch(() => ({}));
        if (response.ok) {
            const nextCustomerKey = customerKey || rememberCustomerLibraryKey(sessionData.customer_key || "");
            const nextCustomerPhone = customerPhone || rememberCustomerPhone(sessionData.customer_phone || "");
            if (sessionData?.session_id) {
                upsertLocalLibraryItem(sessionData);
            }
            return { customerKey: nextCustomerKey, customerPhone: nextCustomerPhone };
        }
    } catch (error) {}

    return { customerKey, customerPhone };
}

function shortStyle(style) {
    const s = String(style || "").trim();
    if (!s) return "Style not provided";
    if (s.length <= 40) return s;
    const map = [
        ["Romantic contemporary pop", "Romantic Pop"],
        ["Modern British pop ballad", "UK Pop Ballad"],
        ["Contemporary acoustic folk", "Acoustic Folk"],
        ["Modern indie pop", "Indie Pop"],
        ["Contemporary R&B", "R&B & Soul"],
        ["Emotional piano-driven ballad", "Piano Ballad"],
        ["Melodic soft rock", "Soft Rock"],
        ["Chill lo-fi", "Chill Lo-Fi"],
        ["Pop romântico contemporâneo", "Romantic Pop"],
        ["Folk acústico contemporâneo", "Acoustic Folk"],
        ["Lo-fi relaxante", "Chill Lo-Fi"],
    ];
    const hit = map.find(([p]) => s.toLowerCase().startsWith(p.toLowerCase()));
    return hit ? hit[1] : s.slice(0, 32) + "…";
}

function renderLibraryItem(item) {
    const statusPillHtml = item.paid
        ? `<span style="display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:999px;font-size:0.76rem;font-weight:700;background:#dcfce7;border:1px solid #86efac;color:#166534;white-space:nowrap;flex-shrink:0;">
               <span style="width:6px;height:6px;border-radius:50%;background:#16a34a;display:inline-block;"></span>
               <span>Paid &amp; Unlocked</span>
           </span>`
        : `<span style="display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:999px;font-size:0.76rem;font-weight:700;background:#fef3c7;border:1px solid #f59e0b;color:#92400e;white-space:nowrap;flex-shrink:0;">
               <span style="width:6px;height:6px;border-radius:50%;background:#d97706;display:inline-block;"></span>
               <span>Payment pending</span>
           </span>`;
    const voiceLabel = `${normalizeVoiceGender(item.voice_gender)} Voice`;
    const previewUrl1 = item.preview_url_1 || item.download_url_1 || "";
    const previewUrl2 = item.preview_url_2 || item.download_url_2 || "";
    const priceStr = `£${getDisplayPriceGbp().toFixed(2)}`;
    const paymentButton = item.paid
        ? ""
        : `${stripeCheckoutEnabled ? `<button type="button" class="btn btn-primary" data-action="primary" style="white-space:nowrap;font-size:0.9rem;padding:13px 18px;">Complete payment &bull; ${priceStr}</button>` : ""}`;
    const getVideoButton = (version, videoUrl, videoTaskId) => {
        if (videoUrl) {
            return `<button type="button" class="btn btn-outline btn-video is-ready" data-action="download-video-${version}" data-url="${videoUrl}">Download Video ${version}</button>`;
        }
        if (videoTaskId) {
            return `<button type="button" class="btn btn-outline btn-video" data-action="status-video-${version}" data-task="${videoTaskId}" disabled>Generating Video ${version}...</button>`;
        }
        return `<button type="button" class="btn btn-outline btn-video" data-action="generate-video-${version}">Generate Video ${version}</button>`;
    };

    const gs = item.gift_schedule || null;
    const gsFormatted = gs?.sendAt
        ? new Date(gs.sendAt).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
        : "";
    const gsSentFormatted = gs?.sentAt
        ? new Date(gs.sentAt).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
        : "";
    const giftBannerHtml = gs
        ? `<div class="gift-scheduled-banner" style="margin-top:14px;padding:12px 16px;border-radius:12px;background:#edf9f0;border:1px solid #86efac;color:#14532d;font-size:0.88rem;line-height:1.45;">
                ${gs.sentAt
                    ? `<strong>✓ Gift email sent</strong> to <strong>${escapeHtml(gs.recipientEmail || "")}</strong> (${escapeHtml(gsSentFormatted)}). Ask them to check Junk/Spam if needed, or click &ldquo;🎁 Send / edit gift email&rdquo; to resend.`
                    : `<strong>✓ Gift email scheduled</strong> for <strong>${escapeHtml(gsFormatted)}</strong> → ${escapeHtml(gs.recipientEmail || "")}. You're all set — or open below if you want to send it right now!`}
           </div>`
        : `<div class="gift-scheduled-banner" hidden style="margin-top:14px;padding:12px 16px;border-radius:12px;background:#edf9f0;border:1px solid #86efac;color:#14532d;font-size:0.88rem;line-height:1.45;"></div>`;

    const paidDownloadButtons = item.paid
        ? `
                <button type="button" class="btn btn-outline" data-action="download-1">Download version 1 (Hi-Fi)</button>
                <button type="button" class="btn btn-outline" data-action="download-2">Download version 2 (Hi-Fi)</button>
                ${getVideoButton(1, item.video_url_1, item.video_task_id_1)}
                ${getVideoButton(2, item.video_url_2, item.video_task_id_2)}
                <button type="button" class="btn btn-outline" data-action="download-lyrics-pdf"><i class="fa-solid fa-file-pdf"></i> Download Lyrics (PDF)</button>
                <button type="button" class="btn btn-outline" data-action="toggle-gift-form">${gs ? "🎁 Send / edit gift email" : "🎁 Send or schedule as a gift"}</button>
          `
        : (item.lyrics ? `<button type="button" class="btn btn-outline" data-action="download-lyrics-pdf"><i class="fa-solid fa-file-pdf"></i> View Lyrics (PDF)</button>` : "");

    const giftSchedulePanel = item.paid
        ? `
            ${giftBannerHtml}
            <div class="gift-schedule-panel" hidden style="margin-top:16px;padding:18px;border-radius:14px;background:#fcf8f2;border:1px solid #dfc5a6;color:#2c211b;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
                    <strong style="color:#8a4f21;font-size:0.95rem;">🎁 Send or schedule gift email</strong>
                    <span style="font-size:0.75rem;color:#6e5b4e;font-weight:600;">Send immediately or schedule up to 13 days ahead</span>
                </div>
                <form class="gift-schedule-form" autocomplete="off" style="display:grid;gap:10px;">
                    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;">
                        <label style="display:grid;gap:4px;">
                            <span style="font-size:0.76rem;color:#3d2f27;font-weight:700;">Who is receiving this gift? (Their name)</span>
                            <input type="text" name="recipient_name" autocomplete="off" data-lpignore="true" data-form-type="other" placeholder="e.g. Sarah" value="${escapeHtml(gs?.recipientName || "")}" required
                                style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid #d7c4af;background:#ffffff;color:#1f1916;font-size:0.88rem;box-sizing:border-box;">
                        </label>
                        <label style="display:grid;gap:4px;">
                            <span style="font-size:0.76rem;color:#3d2f27;font-weight:700;">Recipient's email address (Their email, not yours)</span>
                            <input type="email" name="recipient_email" autocomplete="off" data-lpignore="true" data-form-type="other" placeholder="e.g. sarah@example.co.uk" value="${escapeHtml(gs?.recipientEmail || "")}" required
                                style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid #d7c4af;background:#ffffff;color:#1f1916;font-size:0.88rem;box-sizing:border-box;">
                        </label>
                    </div>
                    <div class="gift-self-email-warning" hidden style="padding:10px 12px;border-radius:10px;background:#fef3c7;border:1px solid #f59e0b;color:#78350f;font-size:0.81rem;line-height:1.45;">
                        ⚠️ <strong>Heads up:</strong> this matches <strong>your own order email address</strong>. Make sure to enter the <strong>gift recipient's email</strong> above (unless you are sending a test copy to yourself).
                    </div>
                    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;">
                        <label style="display:grid;gap:4px;">
                            <span style="font-size:0.76rem;color:#3d2f27;font-weight:700;">From (Your name)</span>
                            <input type="text" name="sender_name" autocomplete="off" placeholder="Your name" value="${escapeHtml(gs?.senderName || item.client_name || "")}"
                                style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid #d7c4af;background:#ffffff;color:#1f1916;font-size:0.88rem;box-sizing:border-box;">
                        </label>
                        <label style="display:grid;gap:4px;">
                            <span style="font-size:0.76rem;color:#3d2f27;font-weight:700;">Delivery date &amp; time (optional if sending now)</span>
                            <input type="datetime-local" name="send_at"
                                style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid #d7c4af;background:#ffffff;color:#1f1916;font-size:0.88rem;box-sizing:border-box;">
                        </label>
                    </div>
                    <textarea name="message" rows="2" maxlength="600" placeholder="Add a personal message (optional, e.g. Happy Anniversary!)"
                        style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid #d7c4af;background:#ffffff;color:#1f1916;font-size:0.88rem;resize:vertical;box-sizing:border-box;">${escapeHtml(gs?.message || "")}</textarea>
                    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                        <button type="button" class="btn btn-primary" data-gift-mode="now" style="padding:10px 18px;font-size:0.86rem;">⚡ Send gift right now</button>
                        <button type="submit" class="btn btn-outline" data-gift-mode="schedule" style="padding:10px 18px;font-size:0.86rem;">🕒 Schedule for chosen date/time</button>
                        <span class="gift-schedule-status" style="font-size:0.84rem;font-weight:600;color:#5a4638;"></span>
                    </div>
                </form>
            </div>
          `
        : "";

    const toInlineAudioSrc = (rawUrl) => {
        if (!rawUrl || !item.paid) return rawUrl;
        if (rawUrl.startsWith("/") || rawUrl.includes(window.location.hostname)) return rawUrl;
        return apiUrl(`/api/download?url=${encodeURIComponent(rawUrl)}&inline=1`);
    };
    const audioSrc1 = toInlineAudioSrc(previewUrl1);
    const audioSrc2 = toInlineAudioSrc(previewUrl2);
    const trackLabel1 = item.paid ? "Full Song • Version 1" : "Version 1 • 1-min preview";
    const trackLabel2 = item.paid ? "Full Song • Version 2" : "Version 2 • 1-min preview";
    const unpaidPreviewBanner = item.paid
        ? ""
        : `<div style="margin: 12px 0 6px; padding: 11px 14px; border-radius: 12px; background: #fbf2e6; border: 1px solid #dfbe99; color: #3b2a1e; font-size: 0.84rem; line-height: 1.5;">
                🎧 <strong style="color:#8a4f21;">1-minute preview:</strong> unlock both full ~3-minute Hi-Fi songs below for a <strong style="color:#1f1916;">single one-off payment of ${priceStr}</strong> (no subscription or recurring charges).
           </div>`;
    const previewEndedHtml = item.paid
        ? ""
        : `<div class="preview-ended-notice" hidden style="margin-top:8px; padding:8px 11px; border-radius:9px; background:#fef3c7; border:1px solid #f59e0b; color:#78350f; font-weight:600; font-size:0.79rem; line-height:1.4;">
                🔒 1-minute preview ended — tap Complete payment below to hear the full song!
           </div>`;

    const audioControlsAttrs = item.paid ? "" : 'controlsList="nodownload noplaybackrate" disablePictureInPicture';

    return `
        <article class="library-card" data-session-id="${escapeHtml(item.session_id)}" data-paid="${item.paid ? "true" : "false"}" data-order-email="${escapeHtml((item.customer_email || "").toLowerCase())}">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px;">
                <span style="color:#9b5c36;font-size:0.72rem;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;">
                    ${escapeHtml(item.badge) || "Song Studio"}
                </span>
                ${statusPillHtml}
            </div>
            <div style="margin-bottom:12px;">
                <h3 style="margin:0 0 3px;font-size:1.35rem;line-height:1.18;color:#241b17;">${escapeHtml(item.title) || "Your personalised song"}</h3>
                ${item.subtitle ? `<p style="margin:0;font-size:0.84rem;line-height:1.4;color:#6e5b4e;">${escapeHtml(item.subtitle)}</p>` : ""}
            </div>
            <div style="background:#faf6f0;border:1px solid #ebe1d4;border-radius:13px;padding:10px 13px;margin-bottom:4px;font-size:0.8rem;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                    <span style="color:#3d2f27;font-weight:700;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                        <i class="fa-solid fa-music" style="color:#9b5c36;margin-right:5px;"></i>${escapeHtml(shortStyle(item.style))}
                    </span>
                    <span style="color:#7c6a5c;font-weight:600;flex-shrink:0;">
                        <i class="fa-solid fa-microphone-lines" style="color:#9b5c36;margin-right:4px;"></i>${escapeHtml(voiceLabel)}
                    </span>
                </div>
                <div style="border-top:1px dashed #e5d8c7;margin-top:7px;padding-top:7px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                    <span style="color:#6b584b;font-weight:500;">Occasion: <strong style="color:#3d2f27;">${escapeHtml(item.occasion) || "Special occasion"}</strong></span>
                    <span style="color:#8c7b6d;font-size:0.76rem;">${formatDate(item.created_at || item.updated_at)}</span>
                </div>
            </div>
            ${unpaidPreviewBanner}
            <div class="library-audios">
                <div class="library-audio-card">
                    <strong>${trackLabel1}</strong>
                    <audio controls ${audioControlsAttrs} src="${escapeHtml(audioSrc1)}"></audio>
                    ${previewEndedHtml}
                </div>
                <div class="library-audio-card">
                    <strong>${trackLabel2}</strong>
                    <audio controls ${audioControlsAttrs} src="${escapeHtml(audioSrc2)}"></audio>
                    ${previewEndedHtml}
                </div>
            </div>
            <div class="library-card-actions">
                ${paymentButton}
                ${paidDownloadButtons}
                <a href="/ocasioes" class="btn btn-outline">Create another song</a>
            </div>
            ${giftSchedulePanel}
        </article>
    `;
}

function bindLibraryActions() {
    libraryGrid.querySelectorAll(".library-card").forEach((card) => {
        const sessionId = card.dataset.sessionId;
        const button = card.querySelector('[data-action="primary"]');
        const download1Btn = card.querySelector('[data-action="download-1"]');
        const download2Btn = card.querySelector('[data-action="download-2"]');
        const toggleGiftBtn = card.querySelector('[data-action="toggle-gift-form"]');
        const giftPanel = card.querySelector(".gift-schedule-panel");
        const giftForm = card.querySelector(".gift-schedule-form");
        const giftStatus = card.querySelector(".gift-schedule-status");
        const selfEmailWarn = card.querySelector(".gift-self-email-warning");
        const recipientEmailField = giftForm?.querySelector('input[name="recipient_email"]');
        const orderEmailNorm = String(card.dataset.orderEmail || localStorage.getItem("ss_customer_email") || "").trim().toLowerCase();
        const audios = card.querySelectorAll("audio");

        const checkSelfEmailWarning = () => {
            if (!selfEmailWarn || !recipientEmailField || !orderEmailNorm) return;
            const val = String(recipientEmailField.value || "").trim().toLowerCase();
            selfEmailWarn.hidden = !(val && val === orderEmailNorm);
        };
        recipientEmailField?.addEventListener("input", checkSelfEmailWarning);
        recipientEmailField?.addEventListener("change", checkSelfEmailWarning);

        toggleGiftBtn?.addEventListener("click", () => {
            if (!giftPanel) return;
            giftPanel.hidden = !giftPanel.hidden;
            if (!giftPanel.hidden) checkSelfEmailWarning();
        });

        const submitGiftRequest = async (sendNow) => {
            if (!giftForm || !giftStatus) return;
            const nowBtn = giftForm.querySelector('[data-gift-mode="now"]');
            const schedBtn = giftForm.querySelector('[data-gift-mode="schedule"]');
            const fd = new FormData(giftForm);
            const recipientName = String(fd.get("recipient_name") || "").trim();
            const recipientEmail = String(fd.get("recipient_email") || "").trim();
            const senderName = String(fd.get("sender_name") || "").trim();
            const message = String(fd.get("message") || "").trim();
            const rawSendAt = String(fd.get("send_at") || "").trim();

            if (!recipientName || !recipientEmail || !recipientEmail.includes("@")) {
                giftStatus.style.color = "#b91c1c";
                giftStatus.textContent = "Please enter the recipient's name and valid email address.";
                return;
            }

            if (orderEmailNorm && recipientEmail.toLowerCase() === orderEmailNorm) {
                const okSelf = window.confirm(
                    `Heads up: "${recipientEmail}" is your own order email address!\n\n` +
                    `Click "Cancel" to enter the gift recipient's email address instead, or "OK" if you want to send a test copy to yourself.`
                );
                if (!okSelf) {
                    recipientEmailField?.focus();
                    recipientEmailField?.select?.();
                    return;
                }
            }

            let sendAtDate = rawSendAt ? new Date(rawSendAt) : null;
            if (!sendNow && (!sendAtDate || Number.isNaN(sendAtDate.getTime()))) {
                giftStatus.style.color = "#b91c1c";
                giftStatus.textContent = "Please pick a date and time (or click 'Send gift right now').";
                return;
            }

            if (nowBtn) nowBtn.disabled = true;
            if (schedBtn) schedBtn.disabled = true;
            giftStatus.style.color = "#5a4638";
            giftStatus.textContent = sendNow ? "Sending gift email right now..." : "Scheduling...";

            try {
                const resp = await fetch(apiUrl("/api/gift-email/schedule"), {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        session_id: sessionId,
                        recipient_name: recipientName,
                        recipient_email: recipientEmail,
                        sender_name: senderName,
                        message,
                        send_now: sendNow,
                        send_at: sendAtDate && !Number.isNaN(sendAtDate.getTime()) ? sendAtDate.toISOString() : "",
                    }),
                });
                const data = await resp.json().catch(() => ({}));
                if (!resp.ok) throw new Error(data.error || "Could not process gift email.");

                const banner = card.querySelector(".gift-scheduled-banner");
                if (data.sent_now) {
                    if (banner) {
                        banner.innerHTML = `<strong>✓ Gift email sent right now</strong> to <strong>${escapeHtml(recipientEmail)}</strong>! Ask them to check their Junk/Spam folder just in case.`;
                        banner.hidden = false;
                    }
                    giftStatus.style.color = "#15803d";
                    giftStatus.textContent = `✓ Sent to ${recipientEmail}!`;
                } else {
                    const formatted = sendAtDate.toLocaleString("en-GB", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                    });
                    if (banner) {
                        banner.innerHTML = `<strong>✓ Gift email scheduled</strong> for <strong>${escapeHtml(formatted)}</strong> → ${escapeHtml(recipientEmail)}. You're all set!`;
                        banner.hidden = false;
                    }
                    giftStatus.style.color = "#15803d";
                    giftStatus.textContent = `✓ Scheduled for ${formatted}.`;
                }
                if (giftPanel) giftPanel.hidden = true;
                if (toggleGiftBtn) toggleGiftBtn.textContent = "🎁 Send / edit gift email";
            } catch (err) {
                giftStatus.style.color = "#b91c1c";
                giftStatus.textContent = err.message || "Something went wrong.";
            } finally {
                if (nowBtn) nowBtn.disabled = false;
                if (schedBtn) schedBtn.disabled = false;
            }
        };

        giftForm?.querySelector('[data-gift-mode="now"]')?.addEventListener("click", () => {
            submitGiftRequest(true);
        });

        giftForm?.addEventListener("submit", async (event) => {
            event.preventDefault();
            submitGiftRequest(false);
        });

        const isCardPaid = card.dataset.paid === "true";
        audios.forEach((audio) => {
            if (!isCardPaid) {
                attachPreviewLimiter(audio);
            }
            audio.addEventListener("play", () => {
                audios.forEach((otherAudio) => {
                    if (otherAudio === audio) return;
                    otherAudio.pause();
                });
            });
        });

        button?.addEventListener("click", async () => {
            const item = currentLibraryItems.find((entry) => entry.session_id === sessionId);
            if (!item || item.paid) return;

            const originalText = button.textContent;
            button.disabled = true;
            button.textContent = "Redirecting to checkout...";
            try {
                setLibraryStatus("Redirecting you to the secure card checkout...");
                await startStripeCheckoutForLibraryItem(sessionId);
            } catch (error) {
                const msg = error.message || "We could not continue the payment.";
                setLibraryStatus(msg, true);
                alert(msg);
                button.textContent = originalText;
                button.disabled = false;
            }
        });

        download1Btn?.addEventListener("click", async () => {
            download1Btn.disabled = true;
            try {
                const url = await getApprovedDownloadUrl(sessionId, 1);
                triggerDownload(url, `memorytune-version-1.mp3`);
            } catch (error) {
                setLibraryStatus(error.message || "The version 1 download will be released after payment confirmation.", true);
                await loadLibrary();
            } finally {
                download1Btn.disabled = false;
            }
        });

        download2Btn?.addEventListener("click", async () => {
            download2Btn.disabled = true;
            try {
                const url = await getApprovedDownloadUrl(sessionId, 2);
                triggerDownload(url, `memorytune-version-2.mp3`);
            } catch (error) {
                setLibraryStatus(error.message || "The version 2 download will be released after payment confirmation.", true);
                await loadLibrary();
            } finally {
                download2Btn.disabled = false;
            }
        });

        const lyricsBtn = card.querySelector('[data-action="download-lyrics-pdf"]');
        lyricsBtn?.addEventListener("click", () => {
            const item = currentLibraryItems.find((entry) => entry.session_id === sessionId);
            if (item) printLyricsPdf(item);
        });

        const setupVideoActions = (version) => {
            const genBtn = card.querySelector(`[data-action="generate-video-${version}"]`);
            const dlBtn = card.querySelector(`[data-action="download-video-${version}"]`);
            const statusBtn = card.querySelector(`[data-action="status-video-${version}"]`);

            if (genBtn) {
                genBtn.addEventListener("click", async () => {
                    genBtn.disabled = true;
                    genBtn.textContent = "Requesting Video...";
                    try {
                        const response = await fetch(apiUrl("/api/music/create-video"), {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ sessionId, version })
                        });
                        const data = await response.json();
                        if (!response.ok) throw new Error(data.error || "Failed to generate video");
                        
                        genBtn.textContent = `Generating Video ${version}...`;
                        genBtn.classList.add("is-waiting");
                        
                        pollVideoStatus(sessionId, version, data.videoTaskId, genBtn);
                    } catch (err) {
                        setLibraryStatus(err.message, true);
                        genBtn.disabled = false;
                        genBtn.textContent = `Generate Video ${version}`;
                    }
                });
            }

            if (dlBtn) {
                dlBtn.addEventListener("click", () => {
                    triggerDownload(dlBtn.dataset.url);
                });
            }

            if (statusBtn) {
                pollVideoStatus(sessionId, version, statusBtn.dataset.task, statusBtn);
            }
        };

        setupVideoActions(1);
        setupVideoActions(2);
    });
}

async function pollVideoStatus(sessionId, version, videoTaskId, btnElement) {
    if (!videoTaskId) return;
    try {
        const response = await fetch(apiUrl(`/api/music/video-status?videoTaskId=${encodeURIComponent(videoTaskId)}&sessionId=${encodeURIComponent(sessionId)}&version=${version}`));
        const data = await response.json();

        if (data.status === "SUCCESS" && data.videoUrl) {
            btnElement.textContent = `Download Video ${version}`;
            btnElement.classList.remove("is-waiting");
            btnElement.classList.add("is-ready");
            btnElement.disabled = false;
            // Overwrite click event to trigger download
            btnElement.replaceWith(btnElement.cloneNode(true));
            const newBtn = document.querySelector(`[data-action="status-video-${version}"], [data-action="generate-video-${version}"]`);
            if (newBtn) {
                newBtn.dataset.action = `download-video-${version}`;
                newBtn.dataset.url = data.videoUrl;
                newBtn.classList.add("is-ready");
                newBtn.addEventListener("click", () => triggerDownload(data.videoUrl, `memorytune-video-${version}.mp4`));
            }
            return;
        } else if (data.status === "FAILED") {
            btnElement.textContent = `Video ${version} Failed`;
            btnElement.classList.remove("is-waiting");
            setLibraryStatus(data.error || "Video generation failed.", true);
            return;
        }
        
        // Still pending, poll again in 10 seconds
        setTimeout(() => pollVideoStatus(sessionId, version, videoTaskId, btnElement), 10000);
    } catch (err) {
        console.error("Polling error:", err);
        setTimeout(() => pollVideoStatus(sessionId, version, videoTaskId, btnElement), 10000);
    }
}

function printLyricsPdf(item) {
    const printWindow = window.open("", "_blank", "width=860,height=1040");
    if (!printWindow) {
        alert("Please allow popups to download your lyrics PDF.");
        return;
    }

    const title = escapeHtml(item.title || "Personalised Song");
    const occasion = escapeHtml(item.occasion || "Special Occasion");
    const clientName = escapeHtml(item.client_name || "");
    const style = escapeHtml(shortStyle(item.style));
    const date = formatDate(item.created_at || new Date().toISOString());
    const logoUrl = `${window.location.origin}/logo.png`;

    // Group lyrics into logical stanzas so multi-column mode never splits a verse awkwardly
    const rawLines = String(item.lyrics || "").replace(/\r/g, "").split("\n");
    const stanzas = [];
    let currentStanza = [];
    rawLines.forEach((line) => {
        const trimmed = line.trim();
        if (!trimmed) {
            if (currentStanza.length) {
                stanzas.push(currentStanza);
                currentStanza = [];
            }
            return;
        }
        if (trimmed.startsWith("[") && trimmed.endsWith("]") && currentStanza.length) {
            stanzas.push(currentStanza);
            currentStanza = [];
        }
        currentStanza.push(trimmed);
    });
    if (currentStanza.length) stanzas.push(currentStanza);

    const lyricsHtml = stanzas
        .map((stanzaLines) => {
            const inner = stanzaLines
                .map((trimmed) => {
                    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
                        return `<h3 class="section-label">${escapeHtml(trimmed.slice(1, -1))}</h3>`;
                    }
                    return `<p class="lyric-line">${escapeHtml(trimmed)}</p>`;
                })
                .join("");
            return `<div class="stanza-block">${inner}</div>`;
        })
        .join("");

    printWindow.document.write(`
        <!DOCTYPE html>
        <html lang="en-GB">
        <head>
            <meta charset="UTF-8">
            <title>${title} - Memory Tune</title>
            <link rel="preconnect" href="https://fonts.googleapis.com">
            <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500&family=Manrope:wght@400;600;700&display=swap" rel="stylesheet">
            <style>
                @page { size: A4 portrait; margin: 10mm; }
                * { box-sizing: border-box; }
                html, body {
                    margin: 0;
                    padding: 0;
                    font-family: 'Cormorant Garamond', Georgia, serif;
                    color: #1f1916;
                    -webkit-print-color-adjust: exact;
                    print-color-adjust: exact;
                }
                body {
                    background: #f5efe6;
                    padding: 16px;
                    display: flex;
                    justify-content: center;
                }
                /* Exact A4 printable area: 210mm - 20mm = 190mm wide; 297mm - 20mm = 277mm tall */
                .a4-sheet {
                    width: 190mm;
                    height: 276mm;
                    background: #fdfbf7;
                    border: 2px solid #c9a270;
                    padding: 2.8mm;
                    display: flex;
                    flex-direction: column;
                    overflow: hidden;
                    page-break-inside: avoid;
                    break-inside: avoid;
                }
                .inner-frame {
                    flex: 1;
                    min-height: 0;
                    border: 1px solid #e2cfa9;
                    padding: 7mm 10mm 6mm;
                    display: flex;
                    flex-direction: column;
                    justify-content: space-between;
                    text-align: center;
                }
                .cert-header {
                    flex-shrink: 0;
                }
                .logo-img {
                    height: 15mm;
                    width: auto;
                    object-fit: contain;
                    margin-bottom: 1.5mm;
                }
                .brand-kicker {
                    font-family: 'Manrope', sans-serif;
                    font-size: 8.5pt;
                    letter-spacing: 0.24em;
                    text-transform: uppercase;
                    color: #9e6b3b;
                    font-weight: 700;
                    margin-bottom: 2mm;
                }
                h1 {
                    font-size: 22pt;
                    line-height: 1.12;
                    margin: 0 0 1.8mm;
                    color: #1f1916;
                    font-weight: 700;
                }
                .meta {
                    font-family: 'Manrope', sans-serif;
                    font-size: 8.2pt;
                    color: #7c6f64;
                    letter-spacing: 0.04em;
                }
                .divider {
                    width: 24mm;
                    height: 1px;
                    background: #c9a270;
                    margin: 3.5mm auto 0;
                }
                .lyrics-stage {
                    flex: 1;
                    min-height: 0;
                    display: flex;
                    flex-direction: column;
                    justify-content: center;
                    padding: 3mm 0;
                    overflow: hidden;
                }
                .lyrics-body {
                    text-align: center;
                    --lyric-size: 12.5pt;
                    --lyric-lh: 1.42;
                    --stanza-gap: 3.8mm;
                    --label-size: 7.6pt;
                }
                .lyrics-body.is-two-col {
                    column-count: 2;
                    column-gap: 8mm;
                    column-rule: 1px solid rgba(201, 162, 112, 0.28);
                    text-align: left;
                }
                .stanza-block {
                    margin-bottom: var(--stanza-gap);
                    break-inside: avoid;
                    page-break-inside: avoid;
                }
                .stanza-block:last-child {
                    margin-bottom: 0;
                }
                .section-label {
                    font-family: 'Manrope', sans-serif;
                    font-size: var(--label-size);
                    letter-spacing: 0.18em;
                    text-transform: uppercase;
                    color: #9e6b3b;
                    font-weight: 700;
                    margin: 0 0 1mm;
                }
                .lyric-line {
                    margin: 0.4mm 0;
                    font-size: var(--lyric-size);
                    line-height: var(--lyric-lh);
                    color: #2c241e;
                    font-weight: 500;
                }
                .footer {
                    flex-shrink: 0;
                    padding-top: 3.2mm;
                    border-top: 1px solid #eadcc2;
                    font-family: 'Manrope', sans-serif;
                    font-size: 8pt;
                    color: #8c7b6b;
                    line-height: 1.45;
                }
                .footer a {
                    color: #9e6b3b;
                    font-weight: 700;
                    text-decoration: none;
                    letter-spacing: 0.05em;
                }
                @media print {
                    html, body {
                        background: #ffffff;
                        padding: 0;
                        width: 190mm;
                        height: 276mm;
                        overflow: hidden;
                    }
                    .a4-sheet {
                        width: 190mm;
                        height: 276mm;
                        margin: 0;
                        border-color: #c9a270;
                    }
                }
            </style>
        </head>
        <body>
            <div class="a4-sheet" id="a4Sheet">
                <div class="inner-frame">
                    <div class="cert-header" id="certHeader">
                        <img src="${logoUrl}" alt="Memory Tune" class="logo-img" id="certLogo" onerror="this.style.display='none'">
                        <div class="brand-kicker">Personalised Song Certificate</div>
                        <h1 id="certTitle">${title}</h1>
                        <div class="meta">${occasion}${style ? " &bull; " + style : ""}${clientName ? " &bull; For " + clientName : ""} &bull; ${date}</div>
                        <div class="divider"></div>
                    </div>

                    <div class="lyrics-stage" id="lyricsStage">
                        <div class="lyrics-body" id="lyricsBody">
                            ${lyricsHtml}
                        </div>
                    </div>

                    <div class="footer">
                        Crafted with love by <strong>Memory Tune</strong><br>
                        <a href="https://memorytune.co.uk">https://memorytune.co.uk</a>
                    </div>
                </div>
            </div>
            <script>
                function fitLyricsToSingleA4() {
                    const stage = document.getElementById("lyricsStage");
                    const body = document.getElementById("lyricsBody");
                    const logo = document.getElementById("certLogo");
                    const titleEl = document.getElementById("certTitle");
                    if (!stage || !body) return;

                    // Step 1: Try generous single-column typography down to 9.5pt
                    const singleSteps = [
                        { size: "13.5pt", lh: "1.46", gap: "4.5mm", label: "8pt" },
                        { size: "12.5pt", lh: "1.42", gap: "3.8mm", label: "7.6pt" },
                        { size: "11.5pt", lh: "1.36", gap: "3.2mm", label: "7.4pt" },
                        { size: "10.5pt", lh: "1.32", gap: "2.6mm", label: "7.2pt" },
                        { size: "9.8pt",  lh: "1.28", gap: "2.1mm", label: "7pt" }
                    ];
                    body.classList.remove("is-two-col");
                    for (const s of singleSteps) {
                        body.style.setProperty("--lyric-size", s.size);
                        body.style.setProperty("--lyric-lh", s.lh);
                        body.style.setProperty("--stanza-gap", s.gap);
                        body.style.setProperty("--label-size", s.label);
                        if (body.scrollHeight <= stage.clientHeight) return;
                    }

                    // Step 2: Longer lyrics -> switch to balanced 2-column certificate layout
                    if (logo) logo.style.height = "12mm";
                    if (titleEl) titleEl.style.fontSize = "19pt";
                    body.classList.add("is-two-col");
                    const twoColSteps = [
                        { size: "10.5pt", lh: "1.34", gap: "2.8mm", label: "7.2pt" },
                        { size: "9.8pt",  lh: "1.30", gap: "2.3mm", label: "7pt" },
                        { size: "9.0pt",  lh: "1.26", gap: "1.9mm", label: "6.8pt" },
                        { size: "8.3pt",  lh: "1.22", gap: "1.5mm", label: "6.5pt" },
                        { size: "7.6pt",  lh: "1.18", gap: "1.2mm", label: "6.2pt" },
                        { size: "7.0pt",  lh: "1.15", gap: "1.0mm", label: "6pt" }
                    ];
                    for (const s of twoColSteps) {
                        body.style.setProperty("--lyric-size", s.size);
                        body.style.setProperty("--lyric-lh", s.lh);
                        body.style.setProperty("--stanza-gap", s.gap);
                        body.style.setProperty("--label-size", s.label);
                        if (body.scrollHeight <= stage.clientHeight && body.scrollWidth <= stage.clientWidth + 4) return;
                    }
                }

                window.onload = function() {
                    if (document.fonts && document.fonts.ready) {
                        document.fonts.ready.then(function() {
                            fitLyricsToSingleA4();
                            setTimeout(function() { window.print(); }, 200);
                        });
                    } else {
                        fitLyricsToSingleA4();
                        setTimeout(function() { window.print(); }, 300);
                    }
                };
            </script>
        </body>
        </html>
    `);
    printWindow.document.close();
}

let currentLibraryItems = [];

async function loadLibrary() {
    let customerKey = getCustomerLibraryKey();
    let customerPhone = getCustomerPhone();
    const sessionId = String(getQueryValue("session_id") || getCurrentSessionSnapshot()?.session_id || "").trim();
    const paymentStatus = String(getQueryValue("payment") || getQueryValue("pagamento") || "").trim();
    const stripeSessionId = String(getQueryValue("stripe_session_id") || "").trim();
    const shouldRetryAfterPayment = Boolean(sessionId && paymentStatus);
    const paymentConfig = await fetchPaymentConfig().catch(() => null);
    stripeCheckoutEnabled = Boolean(paymentConfig?.stripe?.enabled);
    if (paymentConfig?.amount) {
        currentCheckoutPriceGbp = Number(paymentConfig.amount);
    }

    if (sessionId && stripeSessionId) {
        try {
            const confirmResult = await confirmStripePayment(sessionId, stripeSessionId);
            setLibraryStatus("Stripe payment identified. We are updating your library.");
            
            if (confirmResult?.paid) {
                const purchaseTrackKey = `mt_purchase_tracked_${sessionId}`;
                const alreadyTracked = localStorage.getItem(purchaseTrackKey) === "1";
                if (!alreadyTracked) {
                    try { localStorage.setItem(purchaseTrackKey, "1"); } catch {}
                    const paidVal = Number(confirmResult.amount || getDisplayPriceGbp());
                    trackPixel("Purchase", {
                        content_name: "Memory Tune personalised song",
                        content_ids: ["memory-tune-personalised-song"],
                        content_type: "product",
                        value: paidVal,
                        currency: "GBP",
                    }, { eventID: `purchase_${sessionId}` });
                    trackGa("purchase", {
                        transaction_id: sessionId,
                        value: paidVal,
                        currency: "GBP",
                        items: [{ item_id: "memory-tune-personalised-song", item_name: "Memory Tune personalised song", quantity: 1 }],
                    });
                    trackGa("conversion_event_purchase", {
                        transaction_id: sessionId,
                        value: paidVal,
                        currency: "GBP",
                    });
                }
                try {
                    const cleanUrl = new URL(window.location.href);
                    cleanUrl.searchParams.delete("stripe_session_id");
                    cleanUrl.searchParams.delete("payment");
                    cleanUrl.searchParams.delete("pagamento");
                    window.history.replaceState({}, "", cleanUrl.pathname + (cleanUrl.search || ""));
                } catch {}
            }
        } catch (error) {
            setLibraryStatus(error.message || "We could not confirm your Stripe payment yet.", true);
        }
    }

    const attemptLoad = async () => {
        const identifiers = await resolveSessionIdentifiers(sessionId, customerKey, customerPhone);
        customerKey = identifiers.customerKey;
        customerPhone = identifiers.customerPhone;
        const localItems = getLocalLibraryItems(customerKey, customerPhone);
        let serverItems = [];

        try {
            serverItems = await fetchLibraryItems({ customerKey, customerPhone, sessionId });
        } catch (error) {
            if (!localItems.length) {
                throw error;
            }
            setLibraryStatus("We are showing the library saved in this browser while the server sync completes.");
        }
        return mergeLibraryItems(serverItems, localItems);
    };

    let items = await attemptLoad();

    if (!items.length && shouldRetryAfterPayment) {
        setLibraryStatus("Payment identified. We are locating your song, which may take a few seconds.");
        for (let attempt = 0; attempt < 6; attempt += 1) {
            await delay(3000);
            items = await attemptLoad().catch(() => []);
            if (items.length) {
                break;
            }
        }
    }

    items.forEach((item) => {
        if (item?.customer_key) rememberCustomerLibraryKey(item.customer_key);
        if (item?.customer_phone) rememberCustomerPhone(item.customer_phone);
    });
    saveLocalLibraryItems(items);
    currentLibraryItems = items;

    if (!items.length) {
        if (libraryGrid) libraryGrid.hidden = true;
        if (libraryEmpty) libraryEmpty.hidden = true;
        if (libraryIntro) {
            libraryIntro.textContent = shouldRetryAfterPayment
                ? "We are still looking for your paid song. If payment was just confirmed, please wait a moment or enter your order email below."
                : "Enter your email below to open your songs.";
        }
        return;
    }

    if (libraryIntro) {
        libraryIntro.textContent = `${items.length} ${items.length === 1 ? "song found" : "songs found"} in your library.`;
    }

    libraryGrid.innerHTML = items.map(renderLibraryItem).join("");
    libraryGrid.hidden = false;
    if (libraryEmpty) libraryEmpty.hidden = true;

    if (shouldRetryAfterPayment) {
        setLibraryStatus("Your song was found and your library is ready.");
    } else {
        setLibraryStatus("");
    }
    bindLibraryActions();
}

let lastSearchedEmail = "";
const libraryEmptyTitle = document.getElementById("libraryEmptyTitle");
const toggleSupportFormBtn = document.getElementById("toggleSupportFormBtn");
const supportContactPanel = document.getElementById("supportContactPanel");
const librarySupportForm = document.getElementById("librarySupportForm");
const supportEmailInput = document.getElementById("supportEmail");
const librarySupportStatus = document.getElementById("librarySupportStatus");

toggleSupportFormBtn?.addEventListener("click", () => {
    if (!supportContactPanel) return;
    supportContactPanel.hidden = !supportContactPanel.hidden;
    if (!supportContactPanel.hidden) {
        if (supportEmailInput && !supportEmailInput.value && lastSearchedEmail) {
            supportEmailInput.value = lastSearchedEmail;
        }
        document.getElementById("supportName")?.focus();
    }
});

librarySupportForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitBtn = librarySupportForm.querySelector('button[type="submit"]');
    const name = String(document.getElementById("supportName")?.value || "").trim();
    const email = String(supportEmailInput?.value || "").trim();
    const message = String(document.getElementById("supportMessage")?.value || "").trim();

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Sending...";
    }
    if (librarySupportStatus) {
        librarySupportStatus.style.color = "#574f4a";
        librarySupportStatus.textContent = "";
    }

    try {
        const resp = await fetch(apiUrl("/api/support/contact"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                name,
                email,
                searched_email: lastSearchedEmail,
                message,
            }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data.error || "Could not send message.");

        if (librarySupportStatus) {
            librarySupportStatus.style.color = "#15803d";
            librarySupportStatus.textContent = "✓ Message sent! Our team will reply to your email shortly.";
        }
        const msgEl = document.getElementById("supportMessage");
        if (msgEl) msgEl.value = "";
        if (submitBtn) submitBtn.textContent = "Message sent";
    } catch (err) {
        if (librarySupportStatus) {
            librarySupportStatus.style.color = "#dc2626";
            librarySupportStatus.textContent = err.message || "Could not send message right now.";
        }
        if (submitBtn) submitBtn.textContent = "Send message to our team";
    } finally {
        if (submitBtn) submitBtn.disabled = false;
    }
});

if (libraryRecoveryForm) {
    libraryRecoveryForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const raw = String(libraryRecoveryPhone?.value || "").trim().toLowerCase();
        if (!raw || !raw.includes("@")) {
            setLibraryStatus("Please enter the email address you used when creating your song.", true);
            libraryRecoveryPhone?.focus();
            return;
        }

        lastSearchedEmail = raw;
        localStorage.setItem("ss_customer_email", raw);
        setLibraryStatus("Looking up your songs...");

        try {
            const response = await fetch(apiUrl(`/api/music-library?customer_email=${encodeURIComponent(raw)}`));
            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.error || "Could not look up your songs.");
            }
            const items = Array.isArray(data.items) ? data.items : [];
            currentLibraryItems = items;
            if (!items.length) {
                libraryGrid.hidden = true;
                if (libraryEmptyTitle) {
                    libraryEmptyTitle.textContent = `We couldn't find any songs for ${raw}`;
                }
                if (supportEmailInput) {
                    supportEmailInput.value = raw;
                }
                if (supportContactPanel) {
                    supportContactPanel.hidden = true;
                }
                if (libraryEmpty) libraryEmpty.hidden = false;
                if (libraryIntro) libraryIntro.textContent = "No songs found for that email address.";
                setLibraryStatus("");
                return;
            }
            if (libraryEmpty) libraryEmpty.hidden = true;
            libraryGrid.hidden = false;
            if (libraryIntro) {
                libraryIntro.textContent = `Showing ${items.length} song${items.length === 1 ? "" : "s"} linked to ${raw}.`;
            }
            libraryGrid.innerHTML = items.map(renderLibraryItem).join("");
            setLibraryStatus("");
            bindLibraryActions();
        } catch (error) {
            setLibraryStatus(error.message || "We could not look up your songs right now.", true);
        }
    });
}

(async () => {
    try {
        await loadLibrary().catch(() => {});
        if (!currentLibraryItems.length) {
            let savedEmail = localStorage.getItem("ss_customer_email") || "";
            if (!savedEmail) {
                try { savedEmail = JSON.parse(localStorage.getItem("mt_funnel_draft") || "{}").customerEmail || ""; } catch (e) {}
            }
            if (savedEmail && savedEmail.includes("@")) {
                if (libraryRecoveryPhone) libraryRecoveryPhone.value = savedEmail;
                const response = await fetch(apiUrl(`/api/music-library?customer_email=${encodeURIComponent(savedEmail)}`));
                const data = await response.json();
                const items = Array.isArray(data.items) ? data.items : [];
                if (response.ok && items.length) {
                    currentLibraryItems = items;
                    if (libraryEmpty) libraryEmpty.hidden = true;
                    libraryGrid.hidden = false;
                    if (libraryIntro) {
                        libraryIntro.textContent = `Showing ${items.length} song${items.length === 1 ? "" : "s"} linked to ${savedEmail}.`;
                    }
                    libraryGrid.innerHTML = items.map(renderLibraryItem).join("");
                    setLibraryStatus("");
                    bindLibraryActions();
                }
            }
        }
    } catch (error) {
        if (libraryGrid) libraryGrid.hidden = true;
        if (libraryEmpty) libraryEmpty.hidden = true;
    }
})();

