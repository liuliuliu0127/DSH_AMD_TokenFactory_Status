/**
 * dsh-amd-tokenfactory-status — host half.
 *
 * Polls the AMD Radeon TokenFactory status endpoints server-side (the browser half
 * would be blocked by CORS) and answers the client half through a named
 * webServer route:
 *
 *   GET /api/amd-tokenfactory-status?provider=<id>&model=<id>
 *     -> { matched, provider, model, load, loadState, fleet, fleetAt,
 *          fleetError, usage, usageAt, usageError, enabled, now }
 *
 * Data sources (https://developer.amd.com.cn):
 *   - fleet load:  GET /radeon/api/tokenfactory/load          (public)
 *     { models: { "<model>": { state: idle|busy|full, label, utilization } } }
 *   - daily usage: GET <apiBase>/usage  with Bearer <apiKey>   (rc- key)
 *     The same payload also carries the Token Factory tier fields
 *     (tf_credits_*), so no portal session/cookie is involved anywhere.
 *     Yields the "今日已用 aaaa pts / bbbb pts" numbers shown on the
 *     portal's activity/profile page.
 *
 * Settings: the plugin owns the `amd-tokenfactory-status` settings namespace
 * (registered via installSettingsSection), so it appears in 设置 → 插件 with
 * an enable toggle and credential fields. User-layer writes land in
 * $DSH_HOME/settings.yaml and apply live (onChange re-reads current()).
 */

import { homedir } from "node:os";
import { join } from "node:path";
import z from "@deepseek-ai/schemastery";

/**
 * Optional host helper.
 *
 * `installSettingsSection` exists in 0.1.x builds only: 0.2.x derives a plugin's
 * settings form from the plugin's own exported `Config` schema instead
 * (`SettingsForms.schema(entry)` reads `entry.fiber.runtime.Config`). Imported
 * lazily so a build without the helper degrades to "the Host generates the form
 * from Config" instead of failing the plugin.
 */
async function settingsModules() {
  return await import("@deepseek-ai/dsh-settings");
}

const name = "amd-tokenfactory-status";
const inject = ["webServer"];

const ROUTE_PATH = "/api/amd-tokenfactory-status";
const SETTINGS_NAMESPACE_NAME = "amd-tokenfactory-status";

// Boot diagnostics: the desktop app ships no host log file, so the plugin
// keeps its own. One JSON line per event; checked after an app restart to
// prove the host half loaded and the client half reached the route.
// Path: $DSH_AMD_STATUS_LOG, else $DSH_HOME/amd-tokenfactory-status.log
// ($DSH_HOME defaults to ~/.dsh).
const MARKER_LOG = (() => {
  if (process.env.DSH_AMD_STATUS_LOG) return process.env.DSH_AMD_STATUS_LOG;
  const home = process.env.DSH_HOME || join(homedir(), ".dsh");
  return join(home, "amd-tokenfactory-status.log");
})();
async function mark(event, extra) {
  try {
    const { appendFile } = await import("node:fs/promises");
    await appendFile(MARKER_LOG, JSON.stringify({ t: new Date().toISOString(), event, ...(extra ?? {}) }) + "\n");
  } catch { /* diagnostics must never break the plugin */ }
}
/**
 * The fleet endpoint keys models by their gateway row id (`d3`, `d3-flash`,
 * `model_gateway:Qwen4-35B-A3B`), while the provider's configured model list
 * uses short names (`DeepSeek-V4.1-Flash`, …). A naive
 * `fleet.models[model]` lookup therefore misses for every real model, the card
 * falls into `loadState: "not-in-fleet"`, and the status dot stays grey while
 * the utilization figures are silently dropped. Resolve a configured model id
 * through the catalogue first (`model`/`name`/`id` columns all name the same
 * row) and fall back to a normalized exact match.
 */
const GATEWAY_PREFIX = "model_gateway:";

/** Strip the catalogue's `model_gateway:` prefix and trim. */
function bareModelName(value) {
  return String(value ?? "").trim().replace(/^model_gateway:/i, "");
}

/** Normalized comparison key: no gateway prefix, lower case. */
function fleetKey(value) {
  return bareModelName(value).toLowerCase();
}

let fleetAliases = {};

/** Cache `alias -> catalogue row id` so the fleet map can be keyed either way. */
function rememberAliases(catalog) {
  const next = {};
  for (const [name, entry] of Object.entries(catalog ?? {})) {
    const id = entry && typeof entry === "object" && typeof entry.id === "string" ? entry.id : "";
    const rowId = id || GATEWAY_PREFIX + name;
    next[bareModelName(rowId)] = rowId;
    if (name) next[bareModelName(name)] = rowId;
  }
  fleetAliases = next;
}

/**
 * Resolve the fleet/usage row for a configured model id.
 *
 * The fleet map is keyed by model id (`{ "Qwen4-35B-A3B": {...},
 * "model_gateway:d3": {...} }`). Match by exact key, then catalogue alias, then
 * a normalized exact match (so `d3-flash` matches `model_gateway:d3-flash`).
 */
function fleetEntryFor(models, model) {
  if (!model || !models || typeof models !== "object") return null;
  if (models[model] !== undefined) return models[model];
  const want = fleetKey(model);
  if (!want) return null;
  const aliasId = fleetAliases[want];
  const rows = Object.entries(models);
  if (aliasId) {
    for (const [name, row] of rows) if (name === aliasId) return row;
  }
  for (const [name, row] of rows) if (fleetKey(name) === want) return row;
  if (aliasId) {
    const aliasKey = fleetKey(aliasId);
    for (const [name, row] of rows) if (fleetKey(name) === aliasKey) return row;
  }
  return null;
}

const DEFAULTS = {
  providers: ["amd-cloud"],
  apiBase: "https://developer.amd.com.cn/radeon/api/v1",
  apiKeyEnv: "AMD_CLOUD_API_KEY",
  loadPollMs: 15000,
  // Usage/tier numbers are what the card is watched for; two minutes keeps
  // them close enough, and route hits below force a refresh while the card is
  // actually visible.
  usagePollMs: 120000,
  // Credits/tier state changes at most once a day (first call) or on a toggle;
  // five minutes is plenty and keeps the portal quiet.
  creditsPollMs: 300000,
  // The model catalogue (prices) only ships inside the Token Factory page; it
  // changes rarely, so half-hourly is plenty and keeps the page load cheap.
  catalogPollMs: 1800000,
  // The load endpoint occasionally answers in >20s; anything shorter strands
  // the first poll behind an abort.
  fetchTimeoutMs: 30000,
};

/**
 * Schema of the `amd-tokenfactory-status` settings namespace. The composition entry
 * config (cordis.patch.yml) is the base layer; the settings page writes the
 * user layer ($DSH_HOME/settings.yaml). Secrets ride the schema so `describe`
 * redacts them on the wire; the API key itself is normally written through
 * the credentials domain (the settings card does that), not stored here.
 */
function buildConfigSchema(z) {
  // 每个字段单独 `.volatile()`：这是 dsh 官方插件的写法（见
  // dsh-web-search-deepseek）。`SettingsForms.volatileForm(schema)` 只在
  // schema 或某个字段带 `meta.volatile` 时才生成设置页；逐字段标注后，
  // cordis 能对单个字段做热替换（改设置不重启 fiber），而 `apply` 收到的
  // config 每个字段是 Volatile holder，需要 `.get()` 读取。
  //
  // 不要给根 schema 打 volatile：那样整份 config 会变成一个 holder，
  // apply 拿到的原始配置就"空"了（踩过这个坑）。
  return z.object({
    enabled: z.boolean().default(true).volatile(),
    providers: z.array(z.string()).default(DEFAULTS.providers).volatile(),
    apiBase: z.string().default(DEFAULTS.apiBase).volatile(),
    apiKeyEnv: z.string().role("credential-ref").default(DEFAULTS.apiKeyEnv).volatile(),
    loadUrl: z.string().volatile(),
    loadPollMs: z.number().step(1).min(1000).default(DEFAULTS.loadPollMs).volatile(),
    usagePollMs: z.number().step(1).min(15000).default(DEFAULTS.usagePollMs).volatile(),
    creditsPollMs: z.number().step(1).min(30000).default(DEFAULTS.creditsPollMs).volatile(),
    catalogPollMs: z.number().step(1).min(60000).default(DEFAULTS.catalogPollMs).volatile(),
    fetchTimeoutMs: z.number().step(1).min(1000).default(DEFAULTS.fetchTimeoutMs).volatile(),
  });
}

/**
 * The plugin's cordis Config schema. Exporting it is what gives this entry a
 * settings form on 0.2.x — the Host reads `entry.fiber.runtime.Config` and
 * auto-generates the page under the entry id, which is also the key the client
 * half binds (`configForms.get("amd-tokenfactory-status")`). cordis validates the
 * composition entry config against it through the standard-schema interface, so
 * a schemastery instance from the profile's copy works with the app's own.
 */
const Config = buildConfigSchema(z);

function asPositiveInt(value, fallback) {
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

/**
 * Unwrap a volatile field (or a whole volatile config) into its plain value.
 * cordis resolves a volatile schema into `cosmokit` Volatile holders, so both
 * the composition config from the loader and the section the settings service
 * hands back can carry holders at either level.
 */
function unwrap(value) {
  let current = value;
  for (let guard = 0; guard < 4 && current !== null && typeof current === "object" && typeof current.get === "function"; guard++) {
    current = current.get();
  }
  return current;
}

function normalizeConfig(raw) {
  const plain = unwrap(raw);
  const cfg = plain !== null && typeof plain === "object" ? plain : {};
  const providers = unwrap(cfg.providers);
  const enabled = unwrap(cfg.enabled);
  const apiBase = unwrap(cfg.apiBase);
  const apiKeyEnv = unwrap(cfg.apiKeyEnv);
  const loadUrl = unwrap(cfg.loadUrl);
  let list = Array.isArray(providers)
    ? providers.filter((p) => typeof p === "string" && p.length > 0)
    : [];
  if (list.length === 0) list = DEFAULTS.providers.slice();
  return {
    enabled: enabled !== false,
    providers: list,
    apiBase: typeof apiBase === "string" && apiBase ? apiBase.replace(/\/+$/, "") : DEFAULTS.apiBase,
    apiKeyEnv: typeof apiKeyEnv === "string" && apiKeyEnv ? apiKeyEnv : DEFAULTS.apiKeyEnv,
    loadUrl: typeof loadUrl === "string" && loadUrl ? loadUrl : null,
    loadPollMs: asPositiveInt(unwrap(cfg.loadPollMs), DEFAULTS.loadPollMs),
    usagePollMs: asPositiveInt(unwrap(cfg.usagePollMs), DEFAULTS.usagePollMs),
    creditsPollMs: asPositiveInt(unwrap(cfg.creditsPollMs), DEFAULTS.creditsPollMs),
    catalogPollMs: asPositiveInt(unwrap(cfg.catalogPollMs), DEFAULTS.catalogPollMs),
    fetchTimeoutMs: asPositiveInt(cfg.fetchTimeoutMs, DEFAULTS.fetchTimeoutMs),
  };
}

function pickNumber(obj, keys) {
  if (obj === null || typeof obj !== "object") return undefined;
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }
  return undefined;
}

/**
 * Normalize a usage payload (portal model-usage shape or the v1 /usage shape)
 * into { ok, used, limit, remaining, resetAt } — the "pts" pair the portal
 * renders as "今日已用 aaaa pts / bbbb pts".
 */
function normalizeUsage(data) {
  if (data === null || typeof data !== "object") return { ok: false, reason: "empty-payload" };
  const limit = pickNumber(data, ["daily_cost_limit_usd", "dailyLimit", "daily_limit", "limit", "quota"]);
  let used = pickNumber(data, ["daily_cost_used_usd", "dailyUsed", "daily_used", "used"]);
  if (used === undefined) used = pickNumber(data.today, ["cost", "used"]);
  const remaining = pickNumber(data, ["daily_cost_remaining_usd", "remaining"]);
  // Request count for the day: 0 means the key has not been used since the
  // Beijing reset, so the card can say "no calls yet" instead of showing a
  // meaningless 0 / <limit> bar.
  const requestsToday = pickNumber(data.today, ["requests"]);
  // `by_model` keys models by gateway row (`model_gateway:<model>`) and carries
  // the same counters as the account totals. Kept raw for `fleetEntryFor`.
  const byModel = data.by_model && typeof data.by_model === "object" ? data.by_model : null;
  if (limit === undefined || used === undefined) {
    return { ok: false, reason: "unrecognized-shape", keys: Object.keys(data).slice(0, 24), ...(byModel ? { byModel } : {}) };
  }
  return {
    ok: true,
    used,
    limit,
    remaining: remaining !== undefined ? remaining : Math.max(0, limit - used),
    resetAt: typeof data.daily_reset_at === "string" ? data.daily_reset_at
      : typeof data.resetAt === "string" ? data.resetAt : null,
    ...(requestsToday === undefined ? {} : { requestsToday }),
    ...(byModel ? { byModel } : {}),
  };
}

/**
 * Collect a payload's key paths (names only, no values) for calibration
 * logging. The points/tier API is undocumented, so the host records the shape
 * it actually receives once per signature; that is how the parser gets fixed
 * without asking anyone to hand over a session cookie.
 */
function shapeOf(value, depth = 2, prefix = "", out = []) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return out;
  for (const key of Object.keys(value).slice(0, 48)) {
    const path = prefix ? `${prefix}.${key}` : key;
    out.push(path);
    if (depth > 1) shapeOf(value[key], depth - 1, path, out);
  }
  return out.sort();
}

/**
 * Normalize whatever the credits surface answers into the fields the card
 * shows. Tolerant on purpose: candidate names are tried across the root and
 * the nested `credits` / `tf_credits` / `tf` / `today` objects, and anything
 * absent is simply omitted (never rendered as 0).
 */
function normalizeCredits(data) {
  if (data === null || typeof data !== "object") return { ok: false, reason: "empty-payload" };
  const scopes = [data, data.credits, data.tf_credits, data.tf, data.today]
    .filter((scope) => scope !== null && typeof scope === "object");

  const num = (keys) => {
    for (const scope of scopes) {
      const hit = pickNumber(scope, keys);
      if (hit !== undefined) return hit;
    }
    return undefined;
  };
  const str = (keys) => {
    for (const scope of scopes) {
      for (const key of keys) {
        const value = scope[key];
        if (typeof value === "string" && value.length > 0) return value;
      }
    }
    return undefined;
  };
  const bool = (keys) => {
    for (const scope of scopes) {
      for (const key of keys) {
        if (typeof scope[key] === "boolean") return scope[key];
      }
    }
    return undefined;
  };

  const balance = num(["balance", "credits", "credit_balance", "points_balance", "points", "credit", "available", "remaining_credits"]);
  const usedToday = num(["used_today", "today_used", "credits_used_today", "daily_credits_used", "used_credits", "today_credits"]);
  const firstCallPts = num(["first_call_cost", "first_call_pts", "daily_first_cost", "first_call", "first_call_price"]);
  const rpm = num(["rpm", "rpm_limit", "rate_limit", "requests_per_minute", "max_rpm"]);
  const multiplierRaw = num(["multiplier", "factor", "allowance_multiplier", "bonus_factor"]);

  // Token Factory's own fields, as the key-authenticated /v1/usage payload
  // spells them (observed 2026-11-30). These are the authoritative ones; the
  // generic candidates above only cover the portal payloads.
  const tfTier = str(["tf_credits_tier"]);
  const tfPro = bool(["tf_credits_plan_pro"]);
  // Boolean in the observed payload ("paid today? yes/no"), not a count.
  const tfPaidToday = num(["tf_credits_paid_today"]) ?? bool(["tf_credits_paid_today"]);
  const tfDay = str(["tf_credits_day"]);
  const tfUnfundedUntil = str(["tf_credits_unfunded_until"]);

  const declaredTier = (tfTier ?? str(["tier", "plan", "level", "mode"]) ?? "").toLowerCase();
  const flag = tfPro !== undefined
    ? tfPro
    : bool(["redeemed", "pro", "credit_redemption", "redemption_enabled", "credits_enabled", "redeem_enabled"]);
  let tier;
  if (["redeemed", "pro", "paid", "boost"].includes(declaredTier)) tier = "redeemed";
  else if (["base", "free", "basic", "standard"].includes(declaredTier)) tier = "base";
  else if (flag !== undefined) tier = flag ? "redeemed" : "base";

  // A funded-until timestamp in the future means the balance could not cover
  // the day's first call: AMD keeps serving on the base tier rather than
  // rejecting requests, so the card must say that instead of showing "pro".
  let unfunded = false;
  if (tfUnfundedUntil) {
    const until = Date.parse(tfUnfundedUntil);
    if (Number.isFinite(until) && until > Date.now()) unfunded = true;
    else if (!Number.isFinite(until)) unfunded = true; // opaque sentinel: trust its presence
  }
  if (unfunded) tier = "base";

  const resetAt = str(["reset_at", "daily_reset_at", "resets_at", "day_ends_at", "next_reset_at", "tomorrow_at"]);
  const multiplier = unfunded ? 1 : multiplierRaw !== undefined ? multiplierRaw : tier === "redeemed" ? 2 : undefined;

  const out = { ok: false };
  if (balance !== undefined) out.balance = balance;
  const paidToday = tfPaidToday !== undefined ? tfPaidToday : usedToday;
  if (paidToday !== undefined) out.usedToday = paidToday;
  if (firstCallPts !== undefined) out.firstCallPts = firstCallPts;
  if (rpm !== undefined) out.rpm = rpm;
  if (tier !== undefined) out.tier = tier;
  // The account-level switch itself (Token Factory's "积分兑换" toggle), as
  // opposed to today's effective tier, which can be base even while it is on.
  if (flag !== undefined) out.switchOn = flag;
  if (multiplier !== undefined) out.multiplier = multiplier;
  if (resetAt !== undefined) out.resetAt = resetAt;
  if (tfDay !== undefined) out.day = tfDay;
  if (unfunded) out.unfunded = true;
  out.ok = Object.keys(out).length > 1;
  return out;
}

/**
 * Slice the `window.__PAGE__ = {...}` literal out of the Token Factory page.
 * The catalogue (per-model pts prices) only exists server-rendered there.
 */
function extractPageLiteral(html) {
  if (typeof html !== "string") return null;
  const marker = "window.__PAGE__";
  const at = html.indexOf(marker);
  if (at < 0) return null;
  const start = html.indexOf("{", at);
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return html.slice(start, i + 1);
    }
  }
  return null;
}

/** Turn one pricing row ("0.28 pts / 1M tokens") into a number. */
function priceToNumber(text) {
  const match = String(text ?? "").match(/([0-9]+(?:\.[0-9]+)?)/);
  if (!match) return undefined;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : undefined;
}

/**
 * Map the page's model array into `{ <model>: { publisher, capability, pricing } }`,
 * where pricing keys are the stable ones we render (input / output / cacheRead).
 */
function normalizeCatalog(page) {
  const models = page !== null && typeof page === "object" && Array.isArray(page.models) ? page.models : [];
  const out = {};
  for (const entry of models) {
    if (entry === null || typeof entry !== "object") continue;
    const name = typeof entry.model === "string" && entry.model
      ? entry.model
      : typeof entry.id === "string" ? entry.id.replace(/^model_gateway:/, "") : "";
    if (!name) continue;
    const pricing = {};
    for (const row of Array.isArray(entry.pricing) ? entry.pricing : []) {
      if (row === null || typeof row !== "object") continue;
      const label = typeof row.label === "string" ? row.label : "";
      const text = typeof row.value === "string" ? row.value : "";
      if (!label || !text) continue;
      const key = /cache/i.test(label) ? "cacheRead"
        : /output/i.test(label) ? "output"
        : /input/i.test(label) ? "input"
        : label.toLowerCase().replace(/[^a-z]+/g, "");
      pricing[key] = { label, text, pts: priceToNumber(text) };
    }
    out[name] = {
      // Catalogue row id (`model_gateway:<model>`); the fleet endpoint keys its
      // map by either this or the bare model name, so it is the alias bridge.
      id: typeof entry.id === "string" && entry.id ? entry.id : GATEWAY_PREFIX + name,
      publisher: typeof entry.publisher === "string" ? entry.publisher : undefined,
      capability: typeof entry.capability === "string" ? entry.capability : undefined,
      pricing,
    };
  }
  return out;
}

function apply(ctx, rawConfig) {
  // First statement: proves the fiber became ACTIVE (a missing "apply-enter"
  // in amd-status.log means the entry never loaded or an injected service —
  // here `webServer` — was never provided).
  mark("apply-enter", { inject: inject.join(",") });

  let credentialLookupState = "";
  let catalogLogged = false;
  let credentialsService = null;

  // Optional: capture the credentials service as soon as it mounts. At apply
  // time it may not exist yet, and a required inject would keep this plugin
  // offline in compositions that mount no credential store.
  try {
    ctx.inject(["credentials"], (child) => {
      credentialsService = (child && child.credentials) ?? (child && typeof child.get === "function" ? child.get("credentials") : null) ?? null;
      mark("credential-service", { ok: !!credentialsService });
    });
  } catch (error) {
    mark("credential-service-failed", { msg: String(error instanceof Error ? error.message : error) });
  }

  // Live config source: until the settings service mounts (and if it never
  // does), the composition entry config rules; afterwards the resolved
  // namespace section (schema defaults <- entry config <- user layer) does.
  let current = () => normalizeConfig(rawConfig);

  const state = {
    fleet: null, // { models: { <model>: {state,label,utilization} }, scope }
    fleetAt: 0,
    fleetError: null,
    usage: null, // normalizeUsage() result
    usageAt: 0,
    usageError: null,
    // Credits/tier (Token Factory "积分兑换"): balance, today's tier, rpm…
    credits: null, // normalizeCredits() result
    creditsAt: 0,
    creditsError: null,
    creditsSource: null, // "credits" | "usage"
    // Model catalogue from the Token Factory page: { <model>: { pricing } }
    catalog: null,
    catalogAt: 0,
    catalogError: null,
  };

  // Shape calibration: log the key layout of each distinct payload once, so an
  // undocumented changes shows up in amd-status.log instead of silently
  // degrading. Values never leave the process.
  const seenShapes = new Set();
  let creditsValuesLogged = false;
  function noteShape(kind, data, extra) {
    const paths = shapeOf(data);
    const signature = `${kind}:${paths.join(",")}`;
    if (seenShapes.has(signature) || seenShapes.size > 10) return;
    seenShapes.add(signature);
    mark(kind, { ...(extra ?? {}), paths: paths.slice(0, 140) });
  }

  async function fetchJson(url, headers) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), current().fetchTimeoutMs);
    try {
      const res = await fetch(url, {
        headers: { accept: "application/json", ...(headers ?? {}) },
        signal: controller.signal,
        redirect: "manual",
      });
      const text = await res.text();
      let data = null;
      try { data = JSON.parse(text); } catch { /* not JSON */ }
      return { status: res.status, data, snippet: text.slice(0, 160) };
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchText(url, headers) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), current().fetchTimeoutMs);
    try {
      const res = await fetch(url, {
        headers: { accept: "text/html", ...(headers ?? {}) },
        signal: controller.signal,
        redirect: "manual",
      });
      return { status: res.status, text: await res.text() };
    } finally {
      clearTimeout(timer);
    }
  }

  function loadUrlOf() {
    const c = current();
    return c.loadUrl ?? `${new URL(c.apiBase).origin}/radeon/api/tokenfactory/load`;
  }

  async function pollLoad() {
    try {
      const r = await fetchJson(loadUrlOf());
      if (r.status === 200 && r.data && typeof r.data === "object" && r.data.models && typeof r.data.models === "object") {
        state.fleet = { models: r.data.models, scope: typeof r.data.scope === "string" ? r.data.scope : null };
        state.fleetAt = Date.now();
        state.fleetError = null;
      } else {
        state.fleetError = `HTTP ${r.status}${r.data && r.data.detail ? `: ${r.data.detail}` : ""}`;
      }
    } catch (error) {
      state.fleetError = error instanceof Error ? error.message : String(error);
    }
  }

  /**
   * Read one reference out of dsh's managed credential document.
   *
   * The host-side `credentials` service is not always reachable from a
   * third-party entry (observed: `ctx.get("credentials")` and a scoped
   * `ctx.inject(["credentials"])` both yield nothing, while the client's
   * remote face reports the key as configured). The document the service owns
   * is a plain YAML map under $DSH_HOME, so read the single requested ref
   * directly. It is the user's own key, on the user's own machine, and the
   * value never leaves this function except as the request's bearer token.
   */
  async function readManagedCredential(ref) {
    try {
      const [{ readFile }, { homedir }, { join }] = await Promise.all([
        import("node:fs/promises"), import("node:os"), import("node:path"),
      ]);
      const home = process.env.DSH_HOME || join(homedir(), ".dsh");
      const text = await readFile(join(home, ".credentials.yaml"), "utf8");
      let inRefs = false;
      for (const line of text.split(/\r?\n/)) {
        if (/^refs:\s*$/.test(line)) { inRefs = true; continue; }
        if (!inRefs) continue;
        if (/^\S/.test(line)) break; // next top-level section
        const match = line.match(/^\s{2}([A-Za-z0-9_.-]+):\s*(.+?)\s*$/);
        if (match && match[1] === ref) {
          const raw = match[2].trim();
          return raw.replace(/^["']/, "").replace(/["']$/, "");
        }
      }
    } catch { /* absent or unreadable document */ }
    return "";
  }

  async function resolveApiKey() {
    const c = current();
    const ref = c.apiKeyEnv;
    if (!ref) return "";
    let service = false;
    let source = "none";
    let value = "";
    try {
      const credentials = credentialsService ?? ctx.get("credentials");
      service = !!(credentials && typeof credentials.resolve === "function");
      if (service) {
        const hit = await credentials.resolve(ref);
        if (hit && typeof hit.value === "string" && hit.value.length > 0) {
          value = hit.value;
          source = "service";
        }
      }
    } catch { /* fall through */ }
    if (!value) {
      value = await readManagedCredential(ref);
      if (value) source = "document";
    }
    if (!value) {
      value = process.env[ref] ?? "";
      if (value) source = "env";
    }
    const stateKey = `${service ? 1 : 0}${value ? 1 : 0}${source}`;
    if (stateKey !== credentialLookupState) {
      credentialLookupState = stateKey;
      // Names and booleans only — never the key itself. Logging transitions is
      // what distinguishes "service not mounted yet" from "service has no key".
      mark("credential-lookup", { ref, service, source, hit: value.length > 0 });
    }
    return value;
  }

  // The first poll after a (re)load can race the credentials service, and the
  // regular cadence is five minutes — far too slow to look like "it just works".
  // Any failed usage/credits poll schedules one short retry instead.
  let usageRetry = null;
  // Coalesce concurrent polls: the route is hit every ~10s per open card and
  // must never start overlapping portal requests.
  let usageInFlight = false;
  let creditsInFlight = false;
  let kickAt = 0;
  // While a card is actually polling us, refresh data that is older than this.
  const FRESH_FOR_MS = 30000;
  function scheduleUsageRetry(delay = 20000) {
    if (usageRetry !== null) return;
    usageRetry = setTimeout(() => {
      usageRetry = null;
      pollUsage().catch(() => {});
      pollCredits().catch(() => {});
    }, delay);
  }
  function clearUsageRetry() {
    if (usageRetry !== null) {
      clearTimeout(usageRetry);
      usageRetry = null;
    }
  }

  async function pollUsage() {
    if (usageInFlight) return;
    usageInFlight = true;
    try {
    const c = current();
    if (!c.enabled) return; // disabled: stay quiet, keep last error state
    const v1UsageUrl = `${c.apiBase}/usage`;
    const apiKey = await resolveApiKey();
    if (!apiKey) {
      state.usageError = "no-credential: 未找到 API Key（与所选模型使用同一份凭据）";
      scheduleUsageRetry();
      return;
    }
    try {
      const r = await fetchJson(v1UsageUrl, { authorization: `Bearer ${apiKey}` });
      if (r.status === 200 && r.data) {
        clearUsageRetry();
        noteShape("usage-shape", r.data);
        const usage = normalizeUsage(r.data);
        if (usage.ok) {
          state.usage = usage;
          state.usageAt = Date.now();
          state.usageError = null;
        } else {
          state.usageError = `v1 /usage shape not recognized (keys: ${(usage.keys ?? []).join(",")})`;
        }
        // The usage payload also carries the Token Factory tier fields
        // (tf_credits_*), so no second request and no portal session is needed.
        const credits = normalizeCredits(r.data);
        if (credits.ok) {
          state.credits = credits;
          state.creditsAt = Date.now();
          state.creditsError = null;
          state.creditsSource = "usage";
          if (!creditsValuesLogged) {
            creditsValuesLogged = true;
            // Numbers/enums only — enough to confirm the field semantics
            // without ever recording a secret.
            mark("credits-values", {
              tier: credits.tier, switchOn: credits.switchOn,
              paidToday: credits.usedToday, rpm: credits.rpm,
              unfunded: credits.unfunded === true, day: credits.day,
              limit: usage.ok ? usage.limit : undefined,
            });
          }
        }
      } else if (r.status === 401 || r.status === 403) {
        state.usageError = `API key rejected by /usage (HTTP ${r.status})`;
        scheduleUsageRetry(60000);
      } else {
        state.usageError = `/usage answered HTTP ${r.status}`;
        scheduleUsageRetry(60000);
      }
    } catch (error) {
      state.usageError = error instanceof Error ? error.message : String(error);
      scheduleUsageRetry(60000);
    }
    } finally {
      usageInFlight = false;
    }
  }

  /**
   * Poll the Token Factory credits surface.
   *
   * Auth is tried in order without ever asking the user for a cookie: the API
   * key first (some deployments accept the bearer on portal routes), then the
   * portal cookie only if the user already configured one for the usage
   * fallback. A 401 here is normal — the card then just points at the official
   * page instead of pretending to know the balance.
   */
  async function pollCredits() {
    if (creditsInFlight) return;
    creditsInFlight = true;
    try {
    const c = current();
    if (!c.enabled) return;
    // The key-authenticated /usage payload already carries tf_credits_*; when it
    // does, there is nothing this portal route can add (and it would only 401).
    if (state.credits && state.creditsSource === "usage") return;
    const creditsUrl = `${new URL(c.apiBase).origin}/radeon/api/tokenfactory/credits`;
    const apiKey = await resolveApiKey();
    if (!apiKey) {
      state.credits = null;
      state.creditsError = "no-credential: 未找到 API Key";
      return;
    }
    try {
      const r = await fetchJson(creditsUrl, { authorization: `Bearer ${apiKey}` });
      if (r.status === 200 && r.data) {
        noteShape("credits-shape", r.data, { via: "key" });
        const credits = normalizeCredits(r.data);
        if (credits.ok) {
          state.credits = credits;
          state.creditsAt = Date.now();
          state.creditsError = null;
          state.creditsSource = "credits";
          return;
        }
        state.creditsError = `credits shape not recognized (keys: ${Object.keys(r.data).slice(0, 24).join(",")})`;
      } else if (r.status === 401 || r.status === 403) {
        state.creditsError = `credits needs a portal session (HTTP ${r.status})`;
      } else {
        state.creditsError = `credits answered HTTP ${r.status}`;
      }
    } catch (error) {
      state.creditsError = error instanceof Error ? error.message : String(error);
    }
    } finally {
      creditsInFlight = false;
    }
  }

  /**
   * Fetch the Token Factory page and lift its server-rendered catalogue.
   * There is no JSON endpoint for prices (probed 2026-11-30), so the page is
   * the only source; it is public and half-hourly polling is enough.
   */
  async function pollCatalog() {
    const c = current();
    if (!c.enabled) return;
    const url = `${new URL(c.apiBase).origin}/radeon/tokenfactory`;
    try {
      const r = await fetchText(url);
      if (r.status !== 200) {
        state.catalogError = `catalog page answered HTTP ${r.status}`;
        return;
      }
      const literal = extractPageLiteral(r.text);
      if (!literal) {
        state.catalogError = "catalog page has no __PAGE__ literal";
        return;
      }
      const vm = await import("node:vm");
      let page;
      try {
        page = vm.runInNewContext("(" + literal + ")", Object.create(null), { timeout: 2000 });
      } catch (error) {
        state.catalogError = `catalog literal failed: ${error instanceof Error ? error.message : String(error)}`;
        return;
      }
      const models = normalizeCatalog(page);
      const count = Object.keys(models).length;
      if (count === 0) {
        state.catalogError = "catalog page listed no models";
        return;
      }
      state.catalog = models;
      state.catalogAt = Date.now();
      state.catalogError = null;
      rememberAliases(models);
      if (!catalogLogged) {
        catalogLogged = true;
        mark("catalog-loaded", { models: count });
      }
    } catch (error) {
      state.catalogError = error instanceof Error ? error.message : String(error);
    }
  }

  async function handler(req, res) {
    const url = new URL(req.url ?? "/", "http://x");
    // The card asks for this route on its own cadence; use that as a cheap
    // freshness trigger instead of letting a 2-minute timer decide what the
    // user sees.  maxAge=<ms> lets the card ask for a tighter/looser bound
    // (its 刷新间隔 setting); force=1 means the user pressed 刷新.
    const nowMs = Date.now();
    const force = url.searchParams.get("force") === "1";
    const maxAgeRaw = Number(url.searchParams.get("maxAge"));
    const maxAge = Number.isFinite(maxAgeRaw) && maxAgeRaw >= 10000
      ? Math.min(maxAgeRaw, 900000)
      : FRESH_FOR_MS;
    if (force) kickAt = 0;
    // Throttle scales with the card's requested bound so a 10s preference stays
    // honest without letting a 1s one hammer the gateway.
    const throttle = Math.max(8000, Math.min(15000, Math.floor(maxAge / 2)));
    if (nowMs - kickAt > (force ? 0 : throttle) && (force || nowMs - state.usageAt > maxAge)) {
      kickAt = nowMs;
      pollLoad().catch(() => {});
      pollUsage().catch(() => {});
      pollCredits().catch(() => {});
    }
    const provider = url.searchParams.get("provider") ?? "";
    const model = url.searchParams.get("model") ?? "";
    if (url.searchParams.has("ping")) mark("route-hit", Object.fromEntries(url.searchParams.entries()));
    const c = current();
    const matched = c.enabled && c.providers.includes(provider);
    const fleetModels = state.fleet ? state.fleet.models : null;
    // `matched` stays the provider gate the client uses to decide whether to
    // render at all; the per-model lookup resolves gateway ids and catalogue
    // aliases so a configured model name finds its fleet row.
    const fleetEntry = matched ? fleetEntryFor(fleetModels, model) : null;
    const load = fleetEntry;
    const usageEntry = matched ? fleetEntryFor(state.usage ? state.usage.byModel : null, model) : null;
    const body = {
      matched,
      enabled: c.enabled,
      provider,
      model,
      // load: { state: idle|busy|full, label, utilization } | null
      load,
      loadState: fleetModels === null ? "unavailable" : load === null ? "not-in-fleet" : "ok",
      fleet: fleetModels,
      fleetAt: state.fleetAt,
      fleetError: state.fleetError,
      usage: state.usage,
      usageAt: state.usageAt,
      usageError: state.usageError,
      // Per-model daily usage when the /usage payload breaks it down; the card
      // shows the account totals otherwise.
      usageModel: usageEntry,
      // credits: { ok, balance?, usedToday?, firstCallPts?, rpm?, tier?, multiplier?, resetAt? } | null
      credits: state.credits,
      creditsAt: state.creditsAt,
      creditsError: state.creditsError,
      creditsSource: state.creditsSource,
      // catalog: { <model>: { publisher, capability, pricing: { input|output|cacheRead } } } | null
      catalog: state.catalog,
      catalogAt: state.catalogAt,
      catalogError: state.catalogError,
      now: Date.now(),
    };
    res.writeHead(200, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    });
    res.end(JSON.stringify(body));
  }

  let loadTimer = null;
  let usageTimer = null;
  let creditsTimer = null;
  let catalogTimer = null;
  function stopPollers() {
    if (loadTimer !== null) clearInterval(loadTimer);
    if (usageTimer !== null) clearInterval(usageTimer);
    if (creditsTimer !== null) clearInterval(creditsTimer);
    if (catalogTimer !== null) clearInterval(catalogTimer);
    clearUsageRetry();
    loadTimer = null;
    usageTimer = null;
    creditsTimer = null;
  }
  function startPollers() {
    stopPollers();
    const c = current();
    loadTimer = setInterval(() => pollLoad().catch(() => {}), c.loadPollMs);
    usageTimer = setInterval(() => pollUsage().catch(() => {}), c.usagePollMs);
    creditsTimer = setInterval(() => pollCredits().catch(() => {}), c.creditsPollMs);
    catalogTimer = setInterval(() => pollCatalog().catch(() => {}), c.catalogPollMs);
  }

  // 0.1.x owns the settings namespace through the helper; 0.2.x has no helper
  // and instead builds the form from the exported Config schema under this
  // entry's id. Either way user-layer edits reach us without a restart.
  (async () => {
    try {
      const settings = await settingsModules();
      if (typeof settings.installSettingsSection !== "function") {
        mark("settings-schema-only", { entry: name });
        return;
      }
      const namespace = typeof settings.settingsNamespace === "function"
        ? settings.settingsNamespace(SETTINGS_NAMESPACE_NAME)
        : SETTINGS_NAMESPACE_NAME;
      settings.installSettingsSection(ctx, namespace, Config, rawConfig ?? {}, {
        setSource: (source) => {
          current = () => normalizeConfig(source());
        },
        onChange: () => {
          mark("settings-changed", { enabled: current().enabled });
          startPollers();
          pollUsage().catch(() => {});
          pollCredits().catch(() => {});
          pollCatalog().catch(() => {});
        },
      });
      mark("settings-registered", { namespace: SETTINGS_NAMESPACE_NAME });
    } catch (error) {
      // The settings service is optional in theory; never let its absence or a
      // schema dispute take the whole plugin down.
      // Narrow exception: the 0.1.x helper package itself is not vendored for
      // link installs, so *that exact* module being absent is the expected
      // 0.2.x case (the Host derives the form from our exported Config). Any
      // other missing module is a real fault and must stay visible.
      const code = error && typeof error === "object" ? String(error.code ?? "") : "";
      const message = String(error instanceof Error ? error.message : error);
      const missingSettingsHelper = (code === "ERR_MODULE_NOT_FOUND" || code === "ERR_PACKAGE_PATH_NOT_EXPORTED")
        && message.includes("dsh-settings");
      if (missingSettingsHelper) {
        mark("settings-schema-only", { entry: name });
        return;
      }
      mark("settings-register-failed", { entry: name, code, msg: message });
    }
  })();

  ctx.effect(() => {
    // Mark before registering: a throwing register() (e.g. a route already
    // owned by a stale fiber of this same plugin) must still leave evidence.
    mark("host-loaded", { providers: current().providers, apiBase: current().apiBase });
    let disposeRoute = () => {};
    try {
      disposeRoute = ctx.webServer.register({ kind: "exact", path: ROUTE_PATH, handler });
    } catch (error) {
      mark("route-register-failed", { msg: String(error instanceof Error ? error.message : error) });
    }
    pollLoad().catch(() => {});
    pollUsage().catch(() => {});
    pollCredits().catch(() => {});
    pollCatalog().catch(() => {});
    startPollers();
    ctx.logger?.info?.(`amd-tokenfactory-status: serving ${ROUTE_PATH} for providers [${current().providers.join(", ")}]`);
    return () => {
      disposeRoute();
      stopPollers();
    };
  }, "amd-tokenfactory-status: status route + pollers");
}

export { apply, inject, name, Config };
