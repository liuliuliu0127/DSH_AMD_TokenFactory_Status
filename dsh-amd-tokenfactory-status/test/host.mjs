// 本地校验 host 半：mock cordis ctx + webServer，真实请求 AMD 端点。
// 默认导入本仓库的 lib/index.js（依赖来自包内 vendored node_modules）；
// 用 DSH_AMD_PLUGIN_ENTRY 可指向另一份安装拷贝。
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
const HERE = dirname(fileURLToPath(import.meta.url));
const ENTRY = process.env.DSH_AMD_PLUGIN_ENTRY
  || pathToFileURL(join(HERE, "..", "lib", "index.js")).href;
const { apply, inject, name, Config } = await import(ENTRY);

// 导出的 Config 是 0.2.x 生成设置表单的依据（SettingsForms.schema(entry) 读
// entry.fiber.runtime.Config），cordis 用标准 schema 接口校验组合里的 entry config。
if (!Config || typeof Config["~standard"]?.validate !== "function") {
  console.error("FAIL: Config schema with a standard-schema face is not exported");
  process.exit(1);
}
{
  // 逐字段 volatile：resolve 出来每个字段是 cosmokit 的 Volatile holder。
  const unwrap = (v) => (v && typeof v.get === "function" ? unwrap(v.get()) : v);
  const composition = { providers: ["amd-cloud"], apiKeyEnv: "AMD_CLOUD_API_KEY" };
  const ok = Config["~standard"].validate(composition);
  const value = ok && !ok.issues ? Object.fromEntries(Object.entries(ok.value).map(([k, v]) => [k, unwrap(v)])) : undefined;
  if (!value || value.apiBase !== "https://developer.amd.com.cn/radeon/api/v1" || value.enabled !== true) {
    console.error("FAIL: composition config did not validate against Config:", JSON.stringify(ok, (k, v) => (v && typeof v.get === "function" ? v.get() : v)));
    process.exit(1);
  }
  const bad = Config["~standard"].validate({ loadPollMs: 10 });
  if (!bad.issues) { console.error("FAIL: Config accepted an out-of-range poll interval"); process.exit(1); }
  // 0.2.x 只给带 meta.volatile 的 schema/字段生成设置页面（SettingsForms.volatileForm），
  // 且官方写法是逐字段 `.volatile()`（apply 里用 config.field.get() 读取）。
  const fieldsVolatile = Object.values(Config(composition)).some((v) => v && typeof v.get === "function");
  if (!fieldsVolatile) {
    console.error("FAIL: no volatile fields on Config — the Host would generate no settings page");
    process.exit(1);
  }
  console.log("config schema ok: defaults applied, bounds enforced, volatile fields present");
}

console.log("exports:", { name, inject });

const routes = new Map();
let cleanup = null;
const ctx = {
  webServer: {
    register(route) {
      routes.set(route.kind + ":" + route.path, route);
      console.log("route registered:", route.kind, route.path);
      return () => routes.delete(route.kind + ":" + route.path);
    },
  },
  // installSettingsSection 走 ctx.inject(["settings"], ...)：mock 一个最小的
  // settings 服务，验证命名空间注册路径不炸、section 读写能回路。
  inject(services, cb) {
    console.log("ctx.inject:", JSON.stringify(services));
    const registrations = new Map();
    const sctx = {
      settings: {
        register(ns, schema, options) {
          registrations.set(String(ns), { schema, options });
          console.log("settings.register:", String(ns), "| base:", JSON.stringify(options?.base));
          const resolved = { ...(options?.base ?? {}) };
          const scope = {
            get: () => resolved,
            watch: () => () => {},
            update: async (patch) => Object.assign(resolved, patch),
            replace: async (section) => { for (const k of Object.keys(resolved)) delete resolved[k]; Object.assign(resolved, section); },
          };
          ctx.__testScope = scope;
          return scope;
        },
      },
      effect(fn) { return fn(); },
    };
    cb(sctx);
  },
  get(name) { return undefined; },
  effect(fn, label) {
    console.log("effect installed:", label);
    cleanup = fn();
    return () => { const c = cleanup; cleanup = null; c?.(); };
  },
  logger: { info: (...a) => console.log("[logger.info]", ...a), warn: (...a) => console.log("[logger.warn]", ...a) },
};

apply(ctx, {
  providers: ["amd-cloud"],
  apiKeyEnv: "AMD_CLOUD_API_KEY",
  loadPollMs: 60000,
  usagePollMs: 60000,
});

// 等首次轮询完成（端点偶发 >20s 慢响应）
for (let i = 0; i < 9; i++) {
  await new Promise((r) => setTimeout(r, 5000));
  const probe = { writeHead() {}, end(b) { this.body = b; } };
  await routes.get("exact:/api/amd-tokenfactory-status").handler(
    { url: "/api/amd-tokenfactory-status?provider=amd-cloud&model=DeepSeek-V4-Flash" }, probe);
  const j = JSON.parse(probe.body);
  console.log(`poll wait ${(i + 1) * 5}s: loadState=${j.loadState} fleetError=${j.fleetError ?? "null"}`);
  if (j.loadState === "ok") break;
}

const route = routes.get("exact:/api/amd-tokenfactory-status");
if (!route) { console.error("FAIL: route not registered"); process.exit(1); }

function fakeRes() {
  return {
    status: null, headers: null, body: null,
    writeHead(s, h) { this.status = s; this.headers = h; },
    end(b) { this.body = b; },
  };
}

// 1. 命中的 provider + 模型
{
  const req = { url: "/api/amd-tokenfactory-status?provider=amd-cloud&model=DeepSeek-V4-Flash" };
  const res = fakeRes();
  await route.handler(req, res);
  const j = JSON.parse(res.body);
  console.log("\n== matched query ==");
  console.log("matched:", j.matched, "| loadState:", j.loadState, "| load:", JSON.stringify(j.load));
  console.log("usage:", JSON.stringify(j.usage), "| usageError:", j.usageError);
  console.log("fleet models:", j.fleet ? Object.keys(j.fleet).length : null, "| fleetError:", j.fleetError);
  if (j.matched !== true) { console.error("FAIL: expected matched=true"); process.exit(1); }
  if (j.loadState !== "ok") { console.error("FAIL: expected loadState=ok"); process.exit(1); }
}

// 2. 未命中 provider
{
  const req = { url: "/api/amd-tokenfactory-status?provider=deepseek-account&model=deepseek-flash" };
  const res = fakeRes();
  await route.handler(req, res);
  const j = JSON.parse(res.body);
  console.log("\n== unmatched query == matched:", j.matched, "(expect false)");
  if (j.matched !== false) { console.error("FAIL"); process.exit(1); }
}

// 3. 命中 provider 但模型不在 fleet
{
  const req = { url: "/api/amd-tokenfactory-status?provider=amd-cloud&model=NoSuchModel-9" };
  const res = fakeRes();
  await route.handler(req, res);
  const j = JSON.parse(res.body);
  console.log("== not-in-fleet == loadState:", j.loadState, "(expect not-in-fleet)");
  if (j.loadState !== "not-in-fleet") { console.error("FAIL"); process.exit(1); }
}

// 4. enabled 门控
// 0.1.x：插件自己 installSettingsSection，mock 能拿到 scope，可验证热切换；
// 0.2.x：宿主用导出的 Config 自动生成设置命名空间，插件不再调 ctx.inject("settings")，
// 这里只验证"默认 enabled=true 时命中"；开关本身由 0.2.x 的表单写入 config（见下方单独用例）。
if (ctx.__testScope) {
  await ctx.__testScope.update({ enabled: false });
  const req = { url: "/api/amd-tokenfactory-status?provider=amd-cloud&model=DeepSeek-V4-Flash" };
  const res = fakeRes();
  await route.handler(req, res);
  const j = JSON.parse(res.body);
  console.log("== disabled == matched:", j.matched, "enabled:", j.enabled, "(expect false/false)");
  if (j.matched !== false || j.enabled !== false) { console.error("FAIL: enabled gate not honored"); process.exit(1); }
  await ctx.__testScope.update({ enabled: true });
  const res2 = fakeRes();
  await route.handler(req, res2);
  const j2 = JSON.parse(res2.body);
  console.log("== re-enabled == matched:", j2.matched, "(expect true)");
  if (j2.matched !== true) { console.error("FAIL: re-enable did not recover"); process.exit(1); }
} else {
  console.log("== settings section not self-registered (0.2.x: Host auto-generates it from Config) — skipped hot-toggle case");
  // 0.2.x 的等价验证：apply 收到的 entry config 里 enabled=false 时同样必须匹配失败。
  // 用一个独立的 mock ctx 冷启一份实例，避免影响上面已注册的路由。
  const routes2 = new Map();
  let cleanup2 = null;
  const ctx2 = {
    webServer: { register(r) { routes2.set(r.path, r); return () => routes2.delete(r.path); } },
    inject() {},
    get() { return undefined; },
    effect(fn) { cleanup2 = fn(); return () => { cleanup2?.(); }; },
    logger: { info() {}, warn() {} },
  };
  apply(ctx2, { enabled: false, providers: ["amd-cloud"], apiKeyEnv: "AMD_CLOUD_API_KEY" });
  const r2 = routes2.get("/api/amd-tokenfactory-status");
  const res3 = fakeRes();
  await r2.handler({ url: "/api/amd-tokenfactory-status?provider=amd-cloud&model=DeepSeek-V4-Flash" }, res3);
  const j3 = JSON.parse(res3.body);
  console.log("== cold apply with enabled:false == matched:", j3.matched, "enabled:", j3.enabled, "(expect false/false)");
  if (j3.matched !== false || j3.enabled !== false) { console.error("FAIL: enabled:false in entry config was not honored"); process.exit(1); }
  cleanup2?.();
}

console.log("\nALL HOST CHECKS PASSED");
process.exit(0);
