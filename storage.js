/**
 * storage.js — PostgreSQL persistence layer for Memory Tune.
 *
 * - Enabled only when DATABASE_URL is set. Without it, server.js keeps using the legacy JSON files.
 * - Generic JSONB key/value table (collection + key) so the existing in-memory Map objects keep
 *   the exact same shape: no business logic changes, only a per-record write path.
 * - Writes are queued, coalesced per record and flushed in batches (one round-trip for many rows),
 *   so a request never waits on the database and the event loop never serialises the whole dataset.
 */

const DATABASE_URL = process.env.DATABASE_URL || "";
const FLUSH_DELAY_MS = Number(process.env.DB_FLUSH_DELAY_MS || 25);
const MAX_RETRY_DELAY_MS = 15000;

let pool = null;
let flushTimer = null;
let flushInFlight = null;
let retryDelayMs = 500;
const pending = new Map(); // "collection\u0000key" -> { collection, key, value } (value === null => delete)

const stats = {
    upserts: 0,
    deletes: 0,
    flushes: 0,
    failures: 0,
    lastFlushMs: 0,
    maxFlushMs: 0,
};

function enabled() {
    return Boolean(DATABASE_URL);
}

async function init() {
    if (!enabled()) return false;
    const { Pool } = require("pg");
    pool = new Pool({
        connectionString: DATABASE_URL,
        max: Number(process.env.DB_POOL_MAX || 10),
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 5000,
        ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
    });
    pool.on("error", (error) => console.error("[storage] idle client error:", error.message));

    await pool.query(`
        CREATE TABLE IF NOT EXISTS kv_store (
            collection TEXT NOT NULL,
            key        TEXT NOT NULL,
            value      JSONB NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            PRIMARY KEY (collection, key)
        );
        CREATE INDEX IF NOT EXISTS kv_store_email_idx
            ON kv_store (collection, (lower(value->>'customerEmail')));
        CREATE INDEX IF NOT EXISTS kv_store_updated_idx
            ON kv_store (collection, updated_at DESC);
    `);
    return true;
}

async function loadCollection(collection) {
    if (!pool) return [];
    const result = await pool.query("SELECT value FROM kv_store WHERE collection = $1", [collection]);
    return result.rows.map((row) => row.value);
}

function scheduleFlush(delay = FLUSH_DELAY_MS) {
    if (flushTimer || !pool) return;
    flushTimer = setTimeout(() => {
        flushTimer = null;
        flushNow().catch((error) => console.error("[storage] flush error:", error.message));
    }, delay);
    if (typeof flushTimer.unref === "function") flushTimer.unref();
}

function queueUpsert(collection, key, value) {
    if (!pool || !collection || key === undefined || key === null) return;
    pending.set(`${collection}\u0000${key}`, { collection, key: String(key), value });
    scheduleFlush();
}

function queueDelete(collection, key) {
    if (!pool || !collection || key === undefined || key === null) return;
    pending.set(`${collection}\u0000${key}`, { collection, key: String(key), value: null });
    scheduleFlush();
}

async function flushNow() {
    if (!pool) return;
    if (flushInFlight) {
        await flushInFlight;
    }
    if (!pending.size) return;

    const batch = Array.from(pending.values()).sort((a, b) =>
        a.collection === b.collection ? a.key.localeCompare(b.key) : a.collection.localeCompare(b.collection)
    );
    const batchKeys = new Map();
    for (const item of batch) batchKeys.set(`${item.collection}\u0000${item.key}`, item);
    for (const k of batchKeys.keys()) pending.delete(k);

    const upserts = batch.filter((item) => item.value !== null);
    const deletes = batch.filter((item) => item.value === null);
    const startedAt = performance.now();

    flushInFlight = (async () => {
        const client = await pool.connect();
        try {
            await client.query("BEGIN");
            if (upserts.length) {
                await client.query(
                    `INSERT INTO kv_store (collection, key, value)
                     SELECT c, k, v::jsonb FROM unnest($1::text[], $2::text[], $3::text[]) AS t(c, k, v)
                     ON CONFLICT (collection, key)
                     DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
                    [
                        upserts.map((i) => i.collection),
                        upserts.map((i) => i.key),
                        upserts.map((i) => JSON.stringify(i.value)),
                    ]
                );
            }
            if (deletes.length) {
                await client.query(
                    `DELETE FROM kv_store
                     USING unnest($1::text[], $2::text[]) AS t(c, k)
                     WHERE kv_store.collection = t.c AND kv_store.key = t.k`,
                    [deletes.map((i) => i.collection), deletes.map((i) => i.key)]
                );
            }
            await client.query("COMMIT");
            stats.upserts += upserts.length;
            stats.deletes += deletes.length;
            stats.flushes += 1;
            retryDelayMs = 500;
        } catch (error) {
            await client.query("ROLLBACK").catch(() => {});
            stats.failures += 1;
            // Re-queue (never overwrite a newer pending value for the same record)
            for (const item of batch) {
                const k = `${item.collection}\u0000${item.key}`;
                if (!pending.has(k)) pending.set(k, item);
            }
            console.error(`[storage] batch of ${batch.length} failed, retrying in ${retryDelayMs}ms:`, error.message);
            scheduleFlush(retryDelayMs);
            retryDelayMs = Math.min(retryDelayMs * 2, MAX_RETRY_DELAY_MS);
        } finally {
            client.release();
            const elapsed = performance.now() - startedAt;
            stats.lastFlushMs = Number(elapsed.toFixed(2));
            stats.maxFlushMs = Math.max(stats.maxFlushMs, stats.lastFlushMs);
        }
    })();

    try {
        await flushInFlight;
    } finally {
        flushInFlight = null;
    }
    if (pending.size && !flushTimer) scheduleFlush();
}

async function purgeExpired(collections) {
    if (!pool || !collections?.length) return 0;
    const result = await pool.query(
        `DELETE FROM kv_store
         WHERE collection = ANY($1::text[])
           AND value->>'expiresAt' IS NOT NULL
           AND (value->>'expiresAt')::timestamptz < now()`,
        [collections]
    );
    return result.rowCount || 0;
}

async function healthCheck() {
    if (!pool) return { enabled: false };
    const startedAt = performance.now();
    await pool.query("SELECT 1");
    return { enabled: true, ok: true, latencyMs: Number((performance.now() - startedAt).toFixed(2)) };
}

function getStats() {
    return {
        enabled: enabled(),
        pendingWrites: pending.size,
        pool: pool ? { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount, max: pool.options.max } : null,
        ...stats,
    };
}

async function close() {
    if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
    }
    // Drain everything that is still queued before closing (up to a few attempts)
    for (let attempt = 0; attempt < 5 && pending.size; attempt += 1) {
        await flushNow().catch(() => {});
    }
    if (pool) {
        await pool.end().catch(() => {});
        pool = null;
    }
}

module.exports = {
    enabled,
    init,
    loadCollection,
    queueUpsert,
    queueDelete,
    flushNow,
    purgeExpired,
    healthCheck,
    getStats,
    close,
};
