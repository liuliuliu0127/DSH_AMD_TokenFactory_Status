/**
 * dsh-amd-tokenfactory-status — client half (hand-written ModuleLoader bundle, the
 * same wire format the bundled packages ship; no build step needed).
 *
 * Two surfaces:
 *
 * 1. conversation.input.overlay (session scope): a draggable, collapsible
 *    bottom-right card shown while the session's selected model belongs to an
 *    AMD Radeon TokenFactory provider — fleet load (空闲/繁忙/满载 + %) and daily
 *    usage (今日已用 aaaa pts / bbbb pts) as progress bars, plus a tier/credits
 *    block that links into the official Token Factory page.
 *    for credentials. Data comes from the host route /api/amd-tokenfactory-status.
 *
 * 2. settings.plugin.item (key "amd-tokenfactory-status"): a card in 设置 → 插件
 *    like the official ones — enable toggle, API key (written through the
 *    credentials domain, same store the Models page uses) and portal cookie
 *    (written to the settings user layer, $DSH_HOME/settings.yaml).
 */
window.__ModuleLoader__.load({
  id: "dsh-amd-tokenfactory-status",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
    var React = require("react");
    var ReactDOM = null;
    try { ReactDOM = require("react-dom"); } catch (err) { ReactDOM = null; }
    var e = React.createElement;

    var ROUTE = "/api/amd-tokenfactory-status";
    var PLUGIN_VERSION = "0.6.2"; // reported by the boot beacons below
    var POLL_MS = 10000;
    var COLLAPSE_KEY = "amd-tokenfactory-status.collapsed";
    var PILL_KEY = "amd-tokenfactory-status.pill";
    // 状态点常驻（不再可配）；其余四项可独立显隐。
    var PILL_DEFAULTS = { load: true, usage: true, switchOn: true, tier: true };

    function readPillPrefs() {
      try {
        var raw = localStorage.getItem(PILL_KEY);
        if (!raw) return Object.assign({}, PILL_DEFAULTS);
        var parsed = JSON.parse(raw);
        return {
          load: parsed.load !== false,
          usage: parsed.usage !== false,
          switchOn: parsed.switchOn !== false,
          tier: parsed.tier !== false,
        };
      } catch (err) { return Object.assign({}, PILL_DEFAULTS); }
    }
    var REFRESH_KEY = "amd-tokenfactory-status.refresh";
    var REFRESH_EVENT = "amd-tokenfactory-status.refresh-changed";
    var REFRESH_MIN = 10;
    var REFRESH_MAX = 600;
    function clampRefresh(sec) {
      var n = Math.round(Number(sec));
      if (!Number.isFinite(n)) return 10;
      return Math.max(REFRESH_MIN, Math.min(REFRESH_MAX, n));
    }
    function readRefreshSec() {
      try { return clampRefresh(localStorage.getItem(REFRESH_KEY)); } catch (err) { return 10; }
    }
    function saveRefreshSec(sec) {
      try { localStorage.setItem(REFRESH_KEY, String(sec)); } catch (err) {}
      try { window.dispatchEvent(new CustomEvent(REFRESH_EVENT)); } catch (err) {}
    }
    function useRefreshSec() {
      var pair = React.useState(readRefreshSec);
      React.useEffect(function () {
        var handler = function () { pair[1](readRefreshSec()); };
        window.addEventListener(REFRESH_EVENT, handler);
        return function () { window.removeEventListener(REFRESH_EVENT, handler); };
      }, []);
      return pair;
    }


    var PILL_EVENT = "amd-tokenfactory-status.pill-changed";
    function savePillPrefs(prefs) {
      try { localStorage.setItem(PILL_KEY, JSON.stringify(prefs)); } catch (err) {}
      try { window.dispatchEvent(new CustomEvent(PILL_EVENT)); } catch (err) {}
    }
    /** Keep the card panel and the settings page in sync (same tab). */
    function usePillPrefs() {
      var pair = React.useState(readPillPrefs);
      React.useEffect(function () {
        var handler = function () { pair[1](readPillPrefs()); };
        window.addEventListener(PILL_EVENT, handler);
        return function () { window.removeEventListener(PILL_EVENT, handler); };
      }, []);
      return pair;
    }

    var TOKENFACTORY_URL = "https://developer.amd.com.cn/radeon/tokenfactory";
    var ACTIVITY_URL = "https://developer.amd.com.cn/radeon/activity?ui=new";
    var POS_KEY = "amd-tokenfactory-status.pos";
    var SETTING_NS = "amd-tokenfactory-status"; // settings namespace + slot key
    var DICT_NS = "amd-tokenfactory-status"; // locale dictionary namespace
    var DEFAULT_KEY_REF = "AMD_CLOUD_API_KEY";

    var STATE_COLORS = { idle: "#12b76a", busy: "#f79009", full: "#d92d20" };
    var STATE_LABELS_ZH = { idle: "空闲", busy: "繁忙", full: "满载" };

    var ZH = {
      cardTitle: "AMD Radeon TokenFactory 状态",
      cardDescription: "选用 AMD 云模型时，在右下角悬浮卡片中显示模型繁忙程度与每日用量进度条。",
      enabledLabel: "启用悬浮卡片",
      apiKeyLabel: "API Key",
      apiKeyHint: "写入 dsh 凭据库（与“模型”设置页同一存储），不以明文落盘。",
      apiKeySet: "已配置",
      apiKeyUnset: "未配置",
      cookieLabel: "门户 Cookie",
      cookieHint: "developer.amd.com.cn 的登录态 Cookie，作为读取每日用量的兜底方式，保存于 settings.yaml。",
      overridden: "已覆盖",
      save: "保存",
      clear: "清除",
      saved: "已保存",
      saveFailed: "保存失败，请重试",
      notServed: "宿主尚未提供该设置命名空间——请确认插件已在配置中启用，并重启过一次应用。",
      scopeMissing: "当前客户端不提供设置作用域（settingsScope），无法在界面内修改设置；可直接编辑 cordis.patch.yml。",
      credentialMissing: "当前客户端不提供凭据接口，无法在界面内保存 API Key；请改用设置 → 模型页面。",
      panelHint: "保存后约 10 秒内生效；也可以在 设置 → 插件 中修改。",
    };
    var EN = {
      cardTitle: "AMD Radeon TokenFactory status",
      cardDescription: "Shows fleet load and the daily usage bar for AMD cloud models in a floating card.",
      enabledLabel: "Enable floating card",
      apiKeyLabel: "API key",
      apiKeyHint: "Written to the dsh credentials store (same one the Models page uses).",
      apiKeySet: "Configured",
      apiKeyUnset: "Not configured",
      cookieLabel: "Portal cookie",
      cookieHint: "Fallback credential for the daily-usage endpoint; stored in settings.yaml.",
      overridden: "Overridden",
      save: "Save",
      clear: "Clear",
      saved: "Saved",
      saveFailed: "Save failed, try again",
      notServed: "The Host does not serve this settings namespace yet — enable the plugin and restart once.",
      scopeMissing: "This client has no settings scope (settingsScope); edit cordis.patch.yml instead.",
      credentialMissing: "This client exposes no credentials API; store the key on the Models settings page instead.",
      panelHint: "Applies within ~10s; also editable under Settings → Plugins.",
    };

    function tOf(props) {
      var t = props && props.t;
      if (typeof t === "function") return t;
      return function (key) { return ZH[key] || key; };
    }

    /**
     * Label lookup for slot labels: the renderer calls a label thunk with no
     * props, so the dictionary is picked from the browser language instead.
     */
    function pickLabel(key) {
      try {
        var lang = (typeof navigator !== "undefined" && navigator.language) || "";
        if (lang && lang.toLowerCase().indexOf("zh") !== 0) return EN[key] || ZH[key] || key;
      } catch (err) { /* fall through to Chinese */ }
      return ZH[key] || key;
    }

    // Boot diagnostics: beacon to the host route (logged to amd-status.log).
    function ping(name, extra) {
      try {
        var q = "?ping=" + encodeURIComponent(name) + (extra ? "&" + extra : "");
        fetch(ROUTE + q, { cache: "no-store" }).catch(function () {});
      } catch (err) {}
    }

    // Materialization beacon: the factory body runs when the ModuleLoader
    // materializes this bundle, before cordis activates anything. Reading the
    // two beacons apart says which stage is broken — a missing "client-factory"
    // means the bundle never materialized, a missing "client-apply" means the
    // plugin fiber never became active (classically: an `inject` service that
    // this client build does not have).
    ping("client-factory", "v=" + PLUGIN_VERSION);

    /**
     * Resolve an optional cordis service WITHOUT declaring it in `inject`.
     *
     * cordis keeps a fiber PENDING forever when an injected name never appears
     * (fiber._refresh() clears the epoch for any missing entry), which silently
     * kills the whole plugin. `ctx.get(name)` reports exactly the optional
     * semantics wanted here: undefined while the provider is absent or
     * inactive, the service once it is live. The property read is only a
     * fallback for builds that expose injected services as context props.
     */
    function lazy(ctx, name) {
      try {
        if (ctx && typeof ctx.get === "function") {
          var svc = ctx.get(name);
          if (svc !== undefined && svc !== null) return svc;
        }
      } catch (err) { /* not provided */ }
      try {
        var prop = ctx ? ctx[name] : undefined;
        if (prop !== undefined && prop !== null) return prop;
      } catch (err) { /* not provided */ }
      return null;
    }

    /** Call the first argument shape the callee accepts; undefined if none did. */
    function callFirst(fn, thisArg, shapes) {
      if (typeof fn !== "function") return undefined;
      for (var i = 0; i < shapes.length; i++) {
        try { return fn.apply(thisArg, shapes[i]); } catch (err) { /* try next */ }
      }
      return undefined;
    }

    /** True when a Remote/RPC envelope reports failure (both wire generations). */
    function envelopeFailed(response) {
      if (!response || typeof response !== "object") return false;
      var payload = response.result !== undefined ? response.result : response;
      return !!payload && typeof payload === "object" && payload.ok === false;
    }

    // Render-error beacon: the slot renderer isolates entry failures in an
    // error boundary, which would otherwise make a crash look like "nothing
    // shows". Report the error to the host log instead.
    var ErrorBeacon = (function () {
      function ErrorBeacon(props) { React.Component.call(this, props); this.state = { error: null }; }
      ErrorBeacon.prototype = Object.create(React.Component.prototype);
      ErrorBeacon.prototype.constructor = ErrorBeacon;
      ErrorBeacon.getDerivedStateFromError = function (error) { return { error: error }; };
      ErrorBeacon.prototype.componentDidCatch = function (error) {
        ping("render-error", "msg=" + encodeURIComponent(String((error && error.message) || error)).slice(0, 300));
      };
      ErrorBeacon.prototype.render = function () {
        if (this.state.error) return null;
        return this.props.children || null;
      };
      return ErrorBeacon;
    })();

    // Minimal snapshot store: same shape the slot runtime expects of hook
    // sources ({ getSnapshot, subscribe }), so both our components and the
    // slot kit can read it.
    function createMiniStore(initial) {
      var snapshot = initial;
      var listeners = [];
      return {
        getSnapshot: function () { return snapshot; },
        set: function (next) {
          snapshot = next;
          listeners.slice().forEach(function (fn) { try { fn(); } catch (err) {} });
        },
        subscribe: function (fn) {
          listeners.push(fn);
          return function () {
            var i = listeners.indexOf(fn);
            if (i >= 0) listeners.splice(i, 1);
          };
        },
      };
    }

    /**
     * Settings bridge: one binding of the `amd-tokenfactory-status` namespace plus
     * the credentials wire face, kept for the settings toggle writability check
     * (no credential inputs are shown to the user any more).
     * the settings-page card. Everything is optional and resolved on demand —
     * the shipped 0.2.x client has no `settingsScope` service at all, and a
     * service that is missing must degrade the affected field, never the
     * plugin (see `lazy`).
     */
    function makeBridge(ctx) {
      // --- settings surface, both wire generations --------------------------
      // 0.2.x: ctx.configForms.get(namespace) -> ConfigFormController
      // 0.1.x: ctx.settingsScope.bind({namespace}) -> scope
      // Both expose the same verbs (getSnapshot/subscribe/set/unset) and the
      // same snapshot fields (status/writable/value/base/user).
      var formCache = null;
      var formBound = false;
      var formSubscribed = false;
      function scope() {
        if (!formBound) {
          var forms = lazy(ctx, "configForms");
          if (forms && typeof forms.get === "function") {
            try {
              var form = forms.get(SETTING_NS);
              if (form && typeof form.getSnapshot === "function") {
                formCache = form;
                formBound = true;
              }
            } catch (err) { formCache = null; }
          }
        }
        if (!formBound) {
          var svc = lazy(ctx, "settingsScope");
          if (svc && typeof svc.bind === "function") {
            try {
              formCache = svc.bind({ namespace: SETTING_NS });
              formBound = true;
            } catch (err) { formCache = null; }
          }
        }
        if (formCache && !formSubscribed && typeof formCache.subscribe === "function") {
          try {
            formCache.subscribe(function () { republish(); readCredential(); });
            formSubscribed = true;
          } catch (err) { /* keep the unsubscribed binding */ }
        }
        return formCache;
      }
      function scopeSnapshot() {
        var s = scope();
        if (!s) return { status: "missing", writable: false, value: {}, user: {} };
        try { return s.getSnapshot() || {}; } catch (err) { return { status: "error", writable: false, value: {}, user: {} }; }
      }

      // --- credentials face: both wire generations ---------------------------
      // 0.2.x: remote.credentials.describe(refs) -> { ok, value: {<ref>:…} }
      // 0.1.x: connection.api.credentials.describe({refs})
      //           -> { result: { ok, value: { credentials: {<ref>:…} } } }
      //
      // `remote.credentials` is a NAMESPACED service: reading it as a property
      // throws
      //   cannot get property "remote.credentials" without inject
      // unless the fiber declared it, and declaring it in `inject` would pin
      // the plugin to one build (a name this build never serves keeps the fiber
      // PENDING forever — the very failure this plugin was fixed for).
      // `ctx.inject()` starts a CHILD fiber instead: the callback runs once the
      // service is there, and this plugin never waits on it.
      var credentialControl = null; // { kind, api }
      function credentialFace() { return credentialControl; }
      function attachCredentialFace(kind, api) {
        if (!api || typeof api.describe !== "function") return;
        if (credentialControl !== null && credentialControl.api === api) return;
        credentialControl = { kind: kind, api: api };
        credentialAvailable = true;
        republish();
        readCredential();
      }
      function claimCredentialFace(inject, kind, pick, report) {
        try {
          ctx.inject(inject, function (scope) {
            var api = null;
            try {
              api = pick(scope);
            } catch (err) {
              if (report) ping("stage", "cred-" + kind + "=error&" + reportOf(err));
              return;
            }
            if (!api || typeof api.describe !== "function") {
              if (report) ping("stage", "cred-" + kind + "=no-api");
              return;
            }
            attachCredentialFace(kind, api);
            ping("stage", "cred-" + kind + "=attached");
          });
        } catch (err) {
          if (report) ping("stage", "cred-" + kind + "=inject-failed&" + reportOf(err));
        }
      }
      // 0.2.x: BOTH `remote` and the namespaced `remote.credentials` must be
      // declared together — this is exactly the pair the app's own Models page
      // injects (dsh-client-ui-settings-models/lib/client.js).
      claimCredentialFace(["remote", "remote.credentials"], "remote",
        function (scope) { return scope.remote.credentials; }, true);
      // 0.1.x: a plain property of `connection`; absent on 0.2.x, so stay quiet
      // when that build rejects it.
      claimCredentialFace(["connection"], "connection",
        function (scope) { return scope.connection && scope.connection.api ? scope.connection.api.credentials : null; }, false);
      function unwrapCredential(response, ref) {
        if (!response || typeof response !== "object") return null;
        var payload = response.result !== undefined ? response.result : response;
        if (!payload || typeof payload !== "object" || payload.ok === false) return null;
        var value = payload.value !== undefined ? payload.value : payload;
        if (!value || typeof value !== "object") return null;
        var map = value.credentials !== undefined ? value.credentials : value;
        var view = map ? map[ref] : null;
        return view && typeof view === "object" ? view : null;
      }

      var credential = { ref: "", configured: false, writable: true };
      var credentialAvailable = false;

      function keyRef() {
        var v = scopeSnapshot().value;
        var declared = v && typeof v.apiKeyEnv === "string" ? v.apiKeyEnv : "";
        return declared.length > 0 ? declared : DEFAULT_KEY_REF;
      }
      function read() {
        var s = scopeSnapshot();
        return {
          available: !!scope,
          served: s.status === "ready",
          credentialAvailable: credentialAvailable,
          status: s.status || "loading",
          writable: s.writable !== false,
          enabled: !s.value || s.value.enabled !== false,
          cookieOverridden: !!(s.user && Object.prototype.hasOwnProperty.call(s.user, "cookie")),
          keyConfigured: credential.configured,
          keyWritable: credential.writable,
          keyRef: keyRef(),
          // Display switches for the pill, mirrored from the settings document.
          // The pill reads its own localStorage copy (usePillPrefs); these exist
          // so the settings page shows the same defaults.
          pill: {
            dot: true,
            load: !s.value || s.value.pillLoad !== false,
            usage: !s.value || s.value.pillUsage !== false,
            switchOn: !s.value || s.value.pillSwitchOn !== false,
            tier: !s.value || s.value.pillTier !== false,
          },
        };
      }

      var store = createMiniStore(read());
      // `store` is still undefined while the first read() runs (scope binding
      // may subscribe synchronously), so guard the publish.
      function republish() { if (store) store.set(read()); }

      function readCredential() {
        var face = credentialFace();
        credentialAvailable = !!face;
        var ref = keyRef();
        if (ref !== credential.ref) credential = { ref: ref, configured: false, writable: true };
        if (!face) { republish(); return Promise.resolve(); }
        var call;
        try {
          // 0.2.x takes the reference list positionally; 0.1.x wraps it.
          call = face.kind === "remote"
            ? face.api.describe([ref])
            : face.api.describe({ refs: [ref] });
        } catch (err) { republish(); return Promise.resolve(); }
        return Promise.resolve(call).then(function (response) {
          if (ref !== keyRef()) return; // answered for a stale reference
          var view = unwrapCredential(response, ref);
          credential = {
            ref: ref,
            configured: !!(view && view.configured),
            writable: !view || view.writable !== false,
          };
          republish();
        }, function () { republish(); });
      }
      readCredential();

      function writeCredential(method, ref, value) {
        var face = credentialFace();
        if (!face || typeof face.api[method] !== "function") return Promise.resolve(false);
        // 0.2.x credentials are positional — set(ref, value) / unset(ref);
        // 0.1.x takes one descriptor object. Order matters: the wrong shape
        // must not be accepted silently, so each generation gets its own first.
        var shapes;
        if (face.kind === "remote") {
          shapes = method === "set" ? [[ref, value], [{ ref: ref, value: value }]] : [[ref], [{ ref: ref }]];
        } else {
          shapes = method === "set" ? [[{ ref: ref, value: value }]] : [[{ ref: ref }]];
        }
        var call = callFirst(face.api[method], face.api, shapes);
        return Promise.resolve(call).then(function (response) {
          if (envelopeFailed(response)) return false;
          return readCredential().then(function () {
            return method === "set" ? credential.configured : !credential.configured;
          });
        }, function () { return false; });
      }

      return {
        store: store,
        // Toggle writes immediately (like the official plugin switches), not
        // through a staged form.
        setField: function (field, value) {
          if (!scope) return Promise.resolve(false);
          return Promise.resolve(scope.set(field, value)).then(function () { republish(); return true; }, function () { republish(); return false; });
        },
        setEnabled: function (v) {
          var s = scope();
          if (!s) return Promise.resolve(false);
          return Promise.resolve(s.set("enabled", !!v)).then(function () { republish(); return true; }, function () { republish(); return false; });
        },
        saveKey: function (text) {
          var value = String(text || "").trim();
          if (!value) return Promise.resolve(false);
          return writeCredential("set", keyRef(), value);
        },
        clearKey: function () { return writeCredential("unset", keyRef(), undefined); },
        saveCookie: function (text) {
          var s = scope();
          if (!s) return Promise.resolve(false);
          var value = String(text || "").trim();
          if (!value) return Promise.resolve(false);
          return Promise.resolve(s.set("cookie", value)).then(function () { republish(); return true; }, function () { republish(); return false; });
        },
        clearCookie: function () {
          var s = scope();
          if (!s) return Promise.resolve(false);
          return Promise.resolve(s.unset("cookie")).then(function () { republish(); return true; }, function () { republish(); return false; });
        },
        refreshCredential: function () { readCredential(); },
        refresh: function () { republish(); readCredential(); },
      };
    }

    function useBridgeSnapshot(bridge) {
      return React.useSyncExternalStore(
        React.useCallback(function (fn) { return bridge.store.subscribe(fn); }, [bridge]),
        React.useCallback(function () { return bridge.store.getSnapshot(); }, [bridge])
      );
    }

    function stateColor(state) { return STATE_COLORS[state] || "#98a2b3"; }
    function stateLabel(entry) {
      if (!entry) return "未知";
      var zh = STATE_LABELS_ZH[entry.state];
      return zh ? zh + " " + (entry.label || "") : (entry.label || entry.state || "未知");
    }
    function fmtPts(value) {
      var n = Number(value || 0);
      if (n >= 1000) return n.toFixed(0);
      if (n >= 100) return n.toFixed(1);
      if (n >= 1) return n.toFixed(2);
      return n.toFixed(4).replace(/0+$/, "").replace(/\.$/, ".0");
    }
    function fmtPriceNumber(value) {
      if (typeof value !== "number" || !Number.isFinite(value)) return null;
      if (value >= 1) return value.toFixed(2).replace(/\.00$/, "");
      if (value >= 0.01) return value.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
      return value.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
    }
    function priceSummary(pricing) {
      if (!pricing) return "";
      var parts = [];
      if (pricing.input && pricing.input.pts !== undefined) parts.push("入 " + fmtPriceNumber(pricing.input.pts));
      if (pricing.output && pricing.output.pts !== undefined) parts.push("出 " + fmtPriceNumber(pricing.output.pts));
      if (pricing.cacheRead && pricing.cacheRead.pts !== undefined) parts.push("缓存 " + fmtPriceNumber(pricing.cacheRead.pts));
      return parts.join(" · ");
    }

    function fmtAgo(ts, now) {
      if (!ts) return "从未";
      var s = Math.max(0, Math.round((now - ts) / 1000));
      if (s < 60) return s + " 秒前";
      return Math.round(s / 60) + " 分钟前";
    }
    function friendlyUsageError(err) {
      if (!err) return "";
      if (String(err).indexOf("no-credential") === 0) return "正在读取凭据（与所选模型同一份 API Key），稍后自动重试";
      if (String(err).indexOf("rejected") >= 0 || String(err).indexOf("401") >= 0) return "API Key 无效或已过期（在“模型”设置页更新即可）";
      return String(err).length > 60 ? String(err).slice(0, 60) + "…" : String(err);
    }

    function Bar(props) {
      return e("div", {
        style: {
          height: 6, borderRadius: 999, background: "#eef1f6",
          overflow: "hidden", marginTop: 4,
        },
      }, e("div", {
        style: {
          height: "100%", borderRadius: 999,
          width: Math.max(0, Math.min(100, props.percent)) + "%",
          background: props.color, transition: "width .3s ease",
        },
      }));
    }

    // Enable/disable switch, styled like the official settings toggles.
    function Toggle(props) {
      var on = !!props.on;
      return e("button", {
        type: "button",
        role: "switch",
        "aria-checked": on ? "true" : "false",
        disabled: !!props.disabled,
        onClick: function () { if (props.onChange) props.onChange(!on); },
        title: props.title || "",
        style: {
          width: 36, height: 20, borderRadius: 999, border: "none", padding: 2,
          background: on ? "#12b76a" : "#d0d5dd", cursor: props.disabled ? "default" : "pointer",
          display: "inline-flex", alignItems: "center", flex: "0 0 auto",
          justifyContent: on ? "flex-end" : "flex-start",
          transition: "background .15s ease", opacity: props.disabled ? 0.6 : 1,
        },
      }, e("span", {
        style: { width: 16, height: 16, borderRadius: 999, background: "#ffffff", boxShadow: "0 1px 3px rgba(16,24,40,.25)" },
      }));
    }

    // Drag behaviour for the floating card: pointer-drag anywhere on the
    // handle, click-vs-drag separated by a 5px threshold, final position
    // persisted to localStorage.
    function useDraggable() {
      var _pos = React.useState(function () {
        try {
          var raw = localStorage.getItem(POS_KEY);
          if (!raw) return null;
          var p = JSON.parse(raw);
          return p && typeof p.x === "number" && typeof p.y === "number" ? p : null;
        } catch (err) { return null; }
      });
      var pos = _pos[0], setPos = _pos[1];
      var rootRef = React.useRef(null);
      var suppressClick = React.useRef(false);
      var latest = React.useRef(pos);

      var onHandlePointerDown = React.useCallback(function (ev) {
        if (ev.button !== 0 || !rootRef.current) return;
        // Don't start a drag from interactive elements inside the handle.
        var tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : "";
        if (tag === "input" || tag === "button" || tag === "textarea" || tag === "select") return;
        var rect = rootRef.current.getBoundingClientRect();
        var drag = { id: ev.pointerId, sx: ev.clientX, sy: ev.clientY, bx: rect.left, by: rect.top, w: rect.width, h: rect.height, moved: false };
        var move = function (e2) {
          if (e2.pointerId !== drag.id) return;
          var dx = e2.clientX - drag.sx;
          var dy = e2.clientY - drag.sy;
          if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 5) return;
          drag.moved = true;
          var x = Math.max(0, Math.min(window.innerWidth - drag.w, drag.bx + dx));
          var y = Math.max(0, Math.min(window.innerHeight - drag.h, drag.by + dy));
          var next = { x: Math.round(x), y: Math.round(y) };
          latest.current = next;
          setPos(next);
        };
        var up = function (e2) {
          if (e2.pointerId !== drag.id) return;
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
          if (drag.moved) {
            suppressClick.current = true;
            try { localStorage.setItem(POS_KEY, JSON.stringify(latest.current)); } catch (err) {}
          }
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
      }, []);

      var consumeClickSuppression = function () {
        if (suppressClick.current) { suppressClick.current = false; return true; }
        return false;
      };

      var style = pos
        ? {
            left: Math.max(0, Math.min(typeof window !== "undefined" ? window.innerWidth - 60 : pos.x, pos.x)),
            top: Math.max(0, Math.min(typeof window !== "undefined" ? window.innerHeight - 30 : pos.y, pos.y)),
          }
        : { right: 16, bottom: 84 };
      return { rootRef: rootRef, positionStyle: style, onHandlePointerDown: onHandlePointerDown, consumeClickSuppression: consumeClickSuppression, dragged: !!pos };
    }

    function linkButton(label, url, color) {
      return e("a", {
        href: url,
        target: "_blank",
        rel: "noreferrer noopener",
        onPointerDown: function (ev) { ev.stopPropagation(); },
        onClick: function (ev) { ev.stopPropagation(); },
        style: { fontSize: 11, color: color || "#1570ef", textDecoration: "none", cursor: "pointer", whiteSpace: "nowrap" },
      }, label);
    }

    /**
     * Token Factory tier/credits block.
     *
     * The credits surface only answers a portal session, and this plugin never
     * asks a user for a cookie; so the block shows whatever the Host could
     * read from the API key (tier/balance when the deployment exposes them)
     * and otherwise hands the user two one-click doors into the official page,
     * where their browser already holds the session.
     */
    function CreditsBlock(props) {
      var credits = props.credits;
      var rowStyle = { display: "flex", justifyContent: "space-between", gap: 8, color: "#475467", marginTop: 2 };
      var dim = { color: "#98a2b3" };
      var rows = [];

      if (credits) {
        // The tier itself is the header badge; the only extra state worth a row
        // is "the site switch is on but today has not switched yet".
        var paidAlready = credits.usedToday === true
          || (typeof credits.usedToday === "number" && credits.usedToday > 0);
        if (credits.switchOn === false && !paidAlready) {
          rows.push(e("div", { key: "switchhint", style: { marginTop: 1, fontSize: 10, color: "#98a2b3" } },
            "官网开关打开后，需当日首次调用才生效（扣 1 积分、额度 2×）"));
        }
        if (credits.balance !== undefined) {
          rows.push(e("div", { key: "bal", style: rowStyle },
            e("span", null, "积分余额"),
            e("span", { style: { fontVariantNumeric: "tabular-nums", fontWeight: 700 } },
              fmtPts(credits.balance), " pts")));
          rows.push(e("div", { key: "balhint", style: { fontSize: 10, color: "#98a2b3", textAlign: "right" } }, "与 GPU 实例共用"));
        }
        // paid_today is a flag in the gateway payload (paid or not), not a
        // count; a numeric payload (if it ever appears) wins over the flag.
        var paidRaw = credits.usedToday;
        var paidFlag = paidRaw === true ? 1 : paidRaw === false ? 0 : typeof paidRaw === "number" ? paidRaw : undefined;
        if (paidFlag !== undefined) {
          rows.push(e("div", { key: "first", style: rowStyle },
            e("span", null, "今日积分首扣"),
            e("span", null, paidFlag > 0
              ? "已扣 " + (typeof paidRaw === "number" ? fmtPts(paidFlag) + " 积分" : "1 积分")
              : "未扣（首次调用时扣 1 积分）")));
          if (paidFlag > 0 && !credits.switchOn) {
            rows.push(e("div", { key: "spent", style: { marginTop: 1, fontSize: 10, color: "#b54708", lineHeight: 1.45 } },
              "今日积分已扣、不退回；当前按基础档运行。当日重新开启可恢复兑换档，同一日通常不再重复扣分。"));
          }
        } else if (credits.firstCallPts !== undefined) {
          rows.push(e("div", { key: "first", style: rowStyle },
            e("span", null, "今日首调"),
            e("span", null, "开启兑换后扣 " + fmtPts(credits.firstCallPts) + " 积分")));
        }
        if (credits.rpm !== undefined) {
          rows.push(e("div", { key: "rpm", style: rowStyle },
            e("span", null, "速率上限"),
            e("span", null, "≤ " + fmtPts(credits.rpm) + " 次/分")));
        }
        if (credits.resetAt) {
          rows.push(e("div", { key: "reset", style: { marginTop: 2, fontSize: 10, color: "#98a2b3" } },
            "额度重置 " + new Date(credits.resetAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })));
        }
      } else {
        var why = props.creditsError ? String(props.creditsError) : "";
        if (why.indexOf("no-credential") >= 0) why = "未找到 API Key";
        else if (why.indexOf("portal session") >= 0) why = "需要登录态（与本插件无关，可忽略）";
        else if (why.length > 42) why = why.slice(0, 42) + "…";
        rows.push(e("div", { key: "hint", style: { marginTop: 2, fontSize: 11, color: "#98a2b3" } },
          "档位数据暂不可用" + (why ? "（" + why + "）" : "") + "，下方按钮可去官网查看"));
      }

      return e("div", { style: { marginTop: 8, borderTop: "1px solid #f2f4f7", paddingTop: 8 } },
        e("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 } },
          e("span", { style: { color: "#475467" } }, "额度档位"),
          props.unfunded
            ? e("span", { style: { fontSize: 10, padding: "0 6px", borderRadius: 5, lineHeight: "16px", background: "#f790091a", color: "#b54708", fontWeight: 600 } }, "今日基础档（积分不足）")
            : props.tierRedeemed
              ? e("span", { style: { fontSize: 10, padding: "0 6px", borderRadius: 5, lineHeight: "16px", background: "#12b76a1a", color: "#12b76a", fontWeight: 600 } }, "兑换档 2×")
              : props.tierBase
                ? e("span", { style: { fontSize: 10, padding: "0 6px", borderRadius: 5, lineHeight: "16px", background: "#f2f4f7", color: "#667085" } }, "基础档")
                : e("span", { style: { fontSize: 10, ...dim } }, "—")),
        rows,
        props.unfunded && e("div", { key: "unfunded", style: { marginTop: 2, fontSize: 10, color: "#b54708" } },
          "积分不足，今日按基础档提供服务，请求不会被拒绝；兑换后次日自动恢复"),
        props.tierBase && !props.unfunded && e("div", { key: "nudge", style: { marginTop: 2, fontSize: 10, color: "#98a2b3" } },
          "积分兑换开启后今日额度 2×，首次调用扣 1 积分（不足自动回落）"),
        e("div", { style: { marginTop: 6, display: "flex", gap: 10, alignItems: "center" } },
          linkButton(props.tierRedeemed ? "管理积分兑换 ↗" : props.tierBase ? "开关积分兑换 ↗" : "打开 Token Factory ↗", TOKENFACTORY_URL),
          linkButton("积分与用量 ↗", ACTIVITY_URL)),
        e("div", { key: "switchhint", style: { marginTop: 4, fontSize: 10, color: "#98a2b3", lineHeight: 1.4 } },
          "切换档位需自行登录 AMD 官网操作，插件不会代改账户设置")
      );
    }

    /**
     * The ⚙ panel: what the collapsed pill shows. Nothing credential-related
     * lives here any more — the API key comes from the model credentials, so
     * the only knobs left are the four display switches.
     */
    /**
     * 刷新间隔：滑条 + 秒数输入（10–600），值存客户端 localStorage。
     * 卡片每次请求路由都带 maxAge，宿主据此决定是否补拉，所以这个值
     * 直接决定"数据最多有多旧"，不需要重启、也不是宿主配置。
     */
    function RefreshIntervalControl(props) {
      var sec = props.sec;
      var _text = React.useState(String(sec));
      var text = _text[0], setText = _text[1];
      React.useEffect(function () { setText(String(sec)); }, [sec]);
      var commit = function (raw) {
        var next = clampRefresh(raw);
        props.onSec(next);
        setText(String(next));
      };
      var input = {
        value: text,
        onChange: function (ev) { setText(ev.target.value); },
        onBlur: function (ev) { commit(ev.target.value); },
        onKeyDown: function (ev) {
          if (ev.key === "Enter") { commit(ev.target.value); ev.currentTarget.blur(); }
        },
        inputMode: "numeric",
        style: {
          width: 46, padding: "2px 4px", fontSize: 11, textAlign: "right",
          border: "1px solid #e4e7ec", borderRadius: 5, fontVariantNumeric: "tabular-nums",
        },
      };
      return e("div", { style: { display: "flex", alignItems: "center", gap: 6 } },
        e("input", {
          type: "range", min: REFRESH_MIN, max: REFRESH_MAX, step: 5, value: sec,
          onChange: function (ev) { props.onSec(clampRefresh(ev.target.value)); },
          style: { flex: 1, minWidth: 70, accentColor: "#1570ef" },
        }),
        e("input", Object.assign({ type: "number", min: REFRESH_MIN, max: REFRESH_MAX, step: 1 }, input)),
        e("span", { style: { fontSize: 11, color: "#667085" } }, "秒"));
    }

    function PillSettings(props) {
      var prefs = props.prefs || PILL_DEFAULTS;
      var row = function (label, key, value) {
        return e("div", { key: key, style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "3px 0" } },
          e("span", { style: { fontSize: 12, color: "#475467" } }, label),
          e(Toggle, {
            on: value !== false,
            onChange: function (v) { props.onChange(key, v); },
          }));
      };
      return e("div", null,
        row("繁忙度", "load", prefs.load),
        row("今日用量", "usage", prefs.usage),
        row("兑换状态", "switchOn", prefs.switchOn),
        row("实际档位", "tier", prefs.tier),
        e("div", { style: { marginTop: 8, borderTop: "1px solid #f2f4f7", paddingTop: 8 } },
          e("div", { style: { fontSize: 11, fontWeight: 600, color: "#1d2939", marginBottom: 4 } }, "刷新间隔"),
          e(RefreshIntervalControl, { sec: props.refreshSec, onSec: props.onRefreshSec }),
          e("button", {
            type: "button",
            onClick: function () { if (props.onRefreshNow) props.onRefreshNow(); },
            disabled: !!props.refreshing,
            style: {
              marginTop: 8, width: "100%", padding: "5px 8px", fontSize: 11,
              color: props.refreshing ? "#98a2b3" : "#1570ef",
              background: props.refreshing ? "#f9fafb" : "#eff8ff",
              border: "1px solid " + (props.refreshing ? "#e4e7ec" : "#b2ddff"),
              borderRadius: 6, cursor: props.refreshing ? "default" : "pointer",
            },
          }, props.refreshing ? "刷新中…" : "立即刷新")));
    }

    function Overlay(props) {
      var modelDirectories = props.modelDirectories;
      var bridge = props.bridge;
      var sessionId = props.sessionId || null;

      // Per-session model directory (shared with the composer model seat).
      var directory = React.useMemo(function () {
        if (!sessionId) return null;
        try { return modelDirectories.directoryFor(sessionId); } catch (err) { return null; }
      }, [sessionId, modelDirectories]);

      var dirSnap = React.useSyncExternalStore(
        React.useCallback(function (fn) {
          return directory ? directory.store.subscribe(fn) : function () {};
        }, [directory]),
        React.useCallback(function () {
          return directory ? directory.store.getSnapshot() : null;
        }, [directory])
      );

      // Make sure the directory has been pulled at least once (the composer
      // seat normally does this already; subagent sessions throw — ignored).
      React.useEffect(function () {
        if (!directory) return;
        try {
          var p = directory.load();
          if (p && typeof p.catch === "function") p.catch(function () {});
        } catch (err) { /* addressed subagent session */ }
      }, [directory]);

      // Optional services (settings scope, credentials, locale) may mount
      // after this plugin; retry the wiring once the card is on screen.
      React.useEffect(function () {
        if (bridge && typeof bridge.ensureWiring === "function") bridge.ensureWiring();
      }, [bridge]);

      var current = dirSnap && dirSnap.current;
      var provider = current && current.provider ? String(current.provider) : "";
      var model = current && current.model ? String(current.model) : "";

      var _data = React.useState(null);
      var data = _data[0], setData = _data[1];
      var _open = React.useState(false);
      var open = _open[0], setOpen = _open[1];
      var _gear = React.useState(false);
      var gear = _gear[0], setGear = _gear[1];
      var _collapsed = React.useState(function () {
        try { return localStorage.getItem(COLLAPSE_KEY) !== "0"; } catch (err) { return true; }
      });
      var collapsed = _collapsed[0], setCollapsedState = _collapsed[1];
      var setCollapsed = function (v) {
        setCollapsedState(v);
        try { localStorage.setItem(COLLAPSE_KEY, v ? "1" : "0"); } catch (err) {}
      };

      // Pill contents are a pure client-side preference: settings writes are
      // refused for entries composed from a bundle patch (writable=false), so
      // localStorage is both simpler and always available.
      var _pillPrefs = usePillPrefs();
      var pillPrefs = _pillPrefs[0], setPillPrefs = _pillPrefs[1];
      var _refreshState = useRefreshSec();
      var refreshSec = _refreshState[0];
      var changePill = function (key, value) {
        var next = Object.assign({}, pillPrefs);
        next[key] = value !== false;
        savePillPrefs(next);
        setPillPrefs(next);
      };
      var pillCfg = pillPrefs;
      var _refresh = useRefreshSec();
      var refreshSec = _refresh[0];
      var refreshNowRef = React.useRef(null);
      var _refreshing = React.useState(false);
      var refreshing = _refreshing[0], setRefreshing = _refreshing[1];
      var setRefreshSec = function (sec) { saveRefreshSec(clampRefresh(sec)); };
      var doRefresh = function () {
        setRefreshing(true);
        if (refreshNowRef.current) refreshNowRef.current();
        setTimeout(function () { setRefreshing(false); }, 2000);
      };

      var drag = useDraggable();

      // One beacon per (provider, model) that actually reaches the render path:
      // this is the end-to-end proof that the card is on screen, not merely
      // registered. Key on the payload the host served (it echoes the query it
      // received), not on this component's provider/model state: this effect is
      // declared before the poll effect, so on the commit where the session
      // switched models it still sees the previous model's payload, and keying
      // on state would credit the card to a model that was never rendered
      // (observed as false `card=strata/...` beacons for non-AMD sessions).
      var shownRef = React.useRef("");
      React.useEffect(function () {
        if (!data || data.matched !== true) return;
        if (!data.provider || !data.model) return; // synthetic fetchError payloads have none
        if (data.provider !== provider || data.model !== model) return;
        var key = data.provider + "/" + data.model;
        if (shownRef.current === key) return;
        shownRef.current = key;
        ping("stage", "card=" + encodeURIComponent(key));
      }, [provider, model, data]);

      var lastKeyRef = React.useRef("");
      React.useEffect(function () {
        if (!provider || !model) { setData(null); lastKeyRef.current = ""; refreshNowRef.current = null; return undefined; }
        // Drop the previous model's payload only when the model actually
        // changed: otherwise the render path below still sees its `matched: true`
        // and paints the card for the session's previous model until the first
        // response lands. A cadence change must NOT blank the card.
        var modelKey = provider + "/" + model;
        if (lastKeyRef.current !== modelKey) {
          lastKeyRef.current = modelKey;
          setData(null);
        }
        var stopped = false;
        var tick = function (force) {
          var url = ROUTE + "?provider=" + encodeURIComponent(provider)
            + "&model=" + encodeURIComponent(model)
            + "&maxAge=" + (refreshSec * 1000)
            + (force ? "&force=1" : "");
          fetch(url, { cache: "no-store" })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (!stopped) setData(j); })
            .catch(function () { if (!stopped) setData({ matched: true, fetchError: true }); });
        };
        // Manual refresh: ask the host to bypass its throttle, then read again
        // shortly after the background poll lands.
        refreshNowRef.current = function () {
          tick(true);
          setTimeout(function () { if (!stopped) tick(false); }, 1500);
        };
        tick(false);
        var timer = setInterval(function () { tick(false); }, refreshSec * 1000);
        return function () {
          stopped = true;
          refreshNowRef.current = null;
          clearInterval(timer);
        };
      }, [provider, model, refreshSec]);

      if (!provider || !model || !data || data.matched !== true) return null;

      var now = Date.now();
      var load = data.load || null;
      var utilization = load && typeof load.utilization === "number" ? load.utilization : null;
      var usage = data.usage && data.usage.ok ? data.usage : null;
      var usagePct = usage && usage.limit > 0 ? (usage.used / usage.limit) * 100 : null;
      var usageColor = usagePct === null ? "#98a2b3" : usagePct >= 90 ? "#d92d20" : usagePct >= 70 ? "#f79009" : "#12b76a";

      // Token Factory credits/tier (only what the Host could actually read;
      // absent fields are never rendered as zero).
      var credits = data.credits && data.credits.ok ? data.credits : null;
      var tierRedeemed = !!(credits && (credits.tier === "redeemed" || (credits.multiplier || 0) > 1)) && !(credits && credits.unfunded);
      var tierBase = !!(credits && credits.tier === "base" && !tierRedeemed);
      var tierUnfunded = !!(credits && credits.unfunded);

      // The header must never claim fresher data than the oldest block: fleet
      // refreshes every 15s while usage/tier can lag, and "刚更新" over stale
      // numbers is exactly the confusion this replaces.
      var shownAts = [data.fleetAt, usage ? data.usageAt : 0, credits ? data.creditsAt : 0]
        .filter(function (v) { return typeof v === "number" && v > 0; });
      var dataAt = shownAts.length ? Math.min.apply(null, shownAts) : 0;
      var usageTitle = tierRedeemed ? "今日已用（2× 额度）"
        : tierBase ? "今日已用（基础额度）"
        : "今日已用（每日模型上限）";

      var catalog = data.catalog && typeof data.catalog === "object" ? data.catalog : null;
      var currentPrice = catalog && catalog[model] ? priceSummary(catalog[model].pricing) : "";

      var fleetRows = [];
      var hiddenFleet = 0;
      if (open && data.fleet) {
        var fleetNames = Object.keys(data.fleet);
        // The load endpoint can expose models the catalogue does not offer yet
        // (observed: "Qwen4-35B-A3B-Fast" on 2026-12-13 — present in fleet, absent
        // from the Token Factory page, not selectable). List only offered models
        // once the catalogue is known; before that, show the raw fleet.
        if (catalog) {
          var offered = fleetNames.filter(function (name) { return !!catalog[name]; });
          if (offered.length) {
            hiddenFleet = fleetNames.length - offered.length;
            fleetNames = offered;
          }
        }
        fleetRows = fleetNames.map(function (name) {
          return { name: name, info: data.fleet[name] || {} };
        }).sort(function (a, b) { return (b.info.utilization || 0) - (a.info.utilization || 0); });
      }

      var card;
      if (collapsed) {
        // Compact two-line card: brand on top, the live numbers underneath.
        // Still draggable, still one click to expand.
        var showLoad = pillCfg.load !== false;
        var showUsage = pillCfg.usage !== false && usagePct !== null;
        card = e("div", {
          ref: drag.rootRef,
          onPointerDown: drag.onHandlePointerDown,
          onClick: function () {
            if (drag.consumeClickSuppression()) return;
            setCollapsed(false);
          },
          title: model + " — 点击展开 AMD 云状态，按住可拖动",
          style: Object.assign({
            position: "fixed", zIndex: 1200,
            display: "inline-flex", flexDirection: "column", alignItems: "flex-start", gap: 2,
            background: "#ffffff", color: "#1d2939",
            border: "1px solid #e4e7ec", borderRadius: 10,
            boxShadow: "0 4px 14px rgba(16,24,40,.12)",
            padding: "5px 10px", cursor: "grab", userSelect: "none", touchAction: "none",
            fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
            fontSize: 11, lineHeight: 1.35,
          }, drag.positionStyle),
        },
          // line 1: brand (indented to align with the numbers below)
          e("span", {
            style: { display: "flex", alignItems: "center", paddingLeft: 13 },
          },
            e("span", {
              // Same type as the expanded card's header: 11px / 700 / .02em / #667085.
              style: { fontWeight: 700, fontSize: 11, color: "#667085", letterSpacing: ".02em", whiteSpace: "nowrap" },
            }, "AMD Radeon TokenFactory")),
          // line 2: status dot + utilization | usage + tier/switch chips
          e("span", { style: { display: "flex", alignItems: "center", gap: 6 } },
            e("span", {
              // The dot encodes the same state as the utilization next to it.
              style: {
                width: 7, height: 7, borderRadius: 999, flex: "0 0 auto",
                background: stateColor(load && load.state),
                boxShadow: "0 0 0 2px " + stateColor(load && load.state) + "22",
              },
            }),
            showLoad && e("span", { style: { fontWeight: 700, fontVariantNumeric: "tabular-nums" } },
              utilization !== null ? utilization.toFixed(1) + "%" : stateLabel(load)),
            showLoad && showUsage && e("span", { style: { color: "#98a2b3" } }, "|"),
            showUsage && e("span", { style: { fontWeight: 700, color: usageColor, fontVariantNumeric: "tabular-nums" } },
              "用量 " + usagePct.toFixed(1) + "%"),
            pillCfg.switchOn !== false && credits && credits.switchOn !== undefined && e("span", {
              style: credits.switchOn
                ? { fontSize: 10, padding: "0 5px", borderRadius: 5, lineHeight: "15px", background: "#12b76a1a", color: "#12b76a" }
                : { fontSize: 10, padding: "0 5px", borderRadius: 5, lineHeight: "15px", background: "#f2f4f7", color: "#667085" },
              title: credits.switchOn
                ? "今日兑换档已生效：额度 2×，速率上限提高"
                : credits.usedToday === true || (typeof credits.usedToday === "number" && credits.usedToday > 0)
                  ? "今日积分已扣但当前基础档（关闭兑换不退回）；当日重新开启可恢复"
                  : "今日未生效（基础档）；官网开关打开后，需当日首次调用才切换",
            }, credits.switchOn ? "兑换档" : "未兑换"),
            pillCfg.tier !== false && (tierRedeemed || tierBase) && e("span", {
              style: tierRedeemed
                ? { fontSize: 10, fontWeight: 700, padding: "0 5px", borderRadius: 5, lineHeight: "15px", background: "#12b76a1a", color: "#12b76a" }
                : { fontSize: 10, padding: "0 5px", borderRadius: 5, lineHeight: "15px", background: "#f2f4f7", color: "#667085" },
              title: tierRedeemed ? "已开启积分兑换：今日额度为 2×" : "当前为基础档（未开启积分兑换）",
            }, tierRedeemed ? "×2" : "基础"))
        );
      } else if (gear) {
        // Settings view: ONLY the four pill switches, so ⚙ means "the little
        // panel", not "the whole card plus extras".
        card = e("div", {
          ref: drag.rootRef,
          style: Object.assign({
            position: "fixed", zIndex: 1200,
            minWidth: 200, maxWidth: 260,
            background: "#ffffff", color: "#1d2939",
            border: "1px solid #e4e7ec", borderRadius: 12,
            boxShadow: "0 8px 24px rgba(16,24,40,.14)",
            padding: "10px 12px",
            fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
            fontSize: 12, lineHeight: 1.5,
          }, drag.positionStyle),
        },
          e("div", {
            onPointerDown: drag.onHandlePointerDown,
            style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, cursor: "grab", userSelect: "none", touchAction: "none", marginBottom: 4 },
          },
            e("span", { style: { fontWeight: 700, fontSize: 11, color: "#667085", letterSpacing: ".02em" } }, "缩略卡片显示"),
            e("span", {
              onClick: function () { setGear(false); },
              title: "返回状态卡片",
              style: { fontSize: 13, color: "#98a2b3", cursor: "pointer", lineHeight: 1, padding: "0 2px" },
            }, "✕")),
          e(PillSettings, {
            prefs: pillPrefs, onChange: changePill,
            refreshSec: refreshSec, onRefreshSec: setRefreshSec,
            onRefreshNow: doRefresh, refreshing: refreshing,
          })
        );
      } else {
      card = e("div", {
        ref: drag.rootRef,
        style: Object.assign({
          position: "fixed", zIndex: 1200,
          minWidth: 250, maxWidth: 320,
          background: "#ffffff", color: "#1d2939",
          border: "1px solid #e4e7ec", borderRadius: 12,
          boxShadow: "0 8px 24px rgba(16,24,40,.14)",
          padding: "10px 12px",
          fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
          fontSize: 12, lineHeight: 1.5,
        }, drag.positionStyle),
      },
        // header (drag handle)
        e("div", {
          onPointerDown: drag.onHandlePointerDown,
          style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, cursor: "grab", userSelect: "none", touchAction: "none" },
        },
          e("span", { style: { fontWeight: 700, fontSize: 11, color: "#667085", letterSpacing: ".02em" } }, "AMD Radeon TokenFactory"),
          e("span", { style: { display: "flex", alignItems: "center", gap: 8 } },
            e("span", {
              style: { fontSize: 10, color: refreshing ? "#1570ef" : dataAt && now - dataAt > 120000 ? "#b54708" : "#98a2b3" },
              title: [
                data.fleetAt ? "舰队 " + fmtAgo(data.fleetAt, now) : "",
                usage ? "用量 " + fmtAgo(data.usageAt, now) : "",
                credits ? "档位 " + fmtAgo(data.creditsAt, now) : "",
              ].filter(Boolean).join(" · "),
            }, refreshing ? "刷新中…" : dataAt ? "更新于 " + fmtAgo(dataAt, now) : ""),
            e("span", {
              onClick: function (ev) { ev.stopPropagation(); doRefresh(); },
              title: "立即刷新数据",
              style: {
                fontSize: 13, lineHeight: 1, padding: "0 2px", cursor: "pointer",
                color: refreshing ? "#1570ef" : "#98a2b3",
                display: "inline-block",
                transform: refreshing ? "rotate(180deg)" : "none",
                transition: "transform .6s ease",
              },
            }, "↻"),
            e("span", {
              onClick: function () { setGear(true); },
              title: "缩略卡片显示设置",
              style: { fontSize: 13, color: gear ? "#1570ef" : "#98a2b3", cursor: "pointer", lineHeight: 1, padding: "0 2px" },
            }, "⚙"),
            e("span", {
              onClick: function () { setCollapsed(true); },
              title: "收起为角标",
              style: { fontSize: 13, color: "#98a2b3", cursor: "pointer", lineHeight: 1, padding: "0 2px" },
            }, "—"))
        ),
        // model + load state
        e("div", { style: { marginTop: 6, display: "flex", alignItems: "center", gap: 6 } },
          e("span", {
            style: {
              width: 8, height: 8, borderRadius: 999, flex: "0 0 auto",
              background: stateColor(load && load.state),
              boxShadow: "0 0 0 3px " + stateColor(load && load.state) + "22",
            },
          }),
          e("code", { style: { fontSize: 12, fontWeight: 700, wordBreak: "break-all" } }, model),
        ),
        currentPrice && e("div", {
          style: { marginTop: 2, fontSize: 10, color: "#98a2b3", fontVariantNumeric: "tabular-nums" },
          title: "价格来自 Token Factory 页面（pts / 1M tokens）",
        }, currentPrice, " pts / 1M tokens"),
        e("div", { style: { marginTop: 2, display: "flex", justifyContent: "space-between", color: "#475467" } },
          e("span", null,
            data.loadState === "not-in-fleet" ? "未在舰队列表中"
              : data.loadState === "unavailable" ? "状态不可用" + (data.fleetError ? "（" + data.fleetError + "）" : "")
              : stateLabel(load)),
          utilization !== null && e("span", { style: { fontVariantNumeric: "tabular-nums", fontWeight: 700 } }, utilization.toFixed(1) + "%")
        ),
        utilization !== null && e(Bar, { percent: utilization, color: stateColor(load && load.state) }),
        // daily usage
        e("div", { style: { marginTop: 8, borderTop: "1px solid #f2f4f7", paddingTop: 8 } },
          e("div", { style: { display: "flex", justifyContent: "space-between", color: "#475467" } },
            e("span", null, usageTitle),
          usagePct !== null && e("span", { style: { fontVariantNumeric: "tabular-nums", fontWeight: 700, color: usageColor } }, usagePct.toFixed(1) + "%")
          ),
          usage
            ? e(React.Fragment, null,
                e("div", { style: { marginTop: 2, fontVariantNumeric: "tabular-nums", fontWeight: 600 } },
                  fmtPts(usage.used), " pts / ", fmtPts(usage.limit), " pts"),
                e(Bar, { percent: usagePct, color: usageColor }),
                usage.requestsToday === 0 && e("div", { style: { marginTop: 2, fontSize: 10, color: "#98a2b3" } },
                  "今日还没有调用记录——发起一次对话后这里会出现用量"),
                usage.resetAt && e("div", { style: { marginTop: 2, fontSize: 10, color: "#98a2b3" } },
                  "重置时间 " + new Date(usage.resetAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })))
            : e("div", { style: { marginTop: 2, fontSize: 11, color: "#98a2b3" } },
                data.fetchError ? "状态接口请求失败"
                  : data.usageError ? "用量不可用：" + friendlyUsageError(data.usageError)
                  : "用量读取中…")
        ),
        // Token Factory tier + credits (+ doors into the official page)
        e(CreditsBlock, {
          credits: credits, tierRedeemed: tierRedeemed, tierBase: tierBase,
          unfunded: tierUnfunded, creditsError: data.creditsError,
        }),
        // fleet expander
        e("div", {
          style: { marginTop: 6, fontSize: 11, color: "#1570ef", cursor: "pointer", userSelect: "none" },
          onClick: function () { setOpen(!open); },
          title: hiddenFleet ? hiddenFleet + " 个未上架模型未列出（舰队接口有、官网不可选）" : undefined,
        }, open ? "▾ 收起全部模型状态" : "▸ 查看全部模型状态"),
        open && e("div", { style: { marginTop: 4, maxHeight: 180, overflowY: "auto", borderTop: "1px solid #f2f4f7", paddingTop: 4 } },
          fleetRows.length === 0
            ? e("div", { style: { color: "#98a2b3" } }, data.fleetError ? "舰队状态不可用：" + data.fleetError : "读取中…")
            : fleetRows.map(function (row) {
                var rowPrice = catalog && catalog[row.name] ? priceSummary(catalog[row.name].pricing) : "";
                return e("div", { key: row.name, style: { padding: "3px 0", borderTop: "1px solid #fbfcfd" } },
                  e("div", { style: { display: "flex", alignItems: "center", gap: 6 } },
                    e("span", { style: { width: 6, height: 6, borderRadius: 999, flex: "0 0 auto", background: stateColor(row.info.state) } }),
                    e("code", { style: { flex: 1, fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, row.name),
                    e("span", { style: { fontSize: 10, color: "#667085" } }, STATE_LABELS_ZH[row.info.state] || row.info.state || "?"),
                    e("span", { style: { fontSize: 10, width: 44, textAlign: "right", fontVariantNumeric: "tabular-nums" } },
                      typeof row.info.utilization === "number" ? row.info.utilization.toFixed(1) + "%" : "—")),
                  rowPrice && e("div", { style: { marginLeft: 12, fontSize: 9.5, color: "#98a2b3", fontVariantNumeric: "tabular-nums" } },
                    rowPrice, " pts / 1M"));
              }))
      );
      }
      // Render at document.body when possible: position:fixed inside the
      // composer subtree could be trapped by a transformed ancestor.
      if (ReactDOM && typeof ReactDOM.createPortal === "function" && typeof document !== "undefined" && document.body) {
        return ReactDOM.createPortal(card, document.body);
      }
      return card;
    }

    /**
     * The 设置 → 插件 card. Same visual language as the official cards: a
     * titled panel with an enable switch on the header row and credential
     * fields below. Rendered only when the Host serves our namespace (the
     * tab dispatches by key), so a "not served" hint doubles as a restart
     * reminder after upgrades.
     */
    function SettingsCard(props) {
      var t = tOf(props);
      var bridge = props.bridge;
      var snap = useBridgeSnapshot(bridge);
      var _busy = React.useState(false);
      var busy = _busy[0], setBusy = _busy[1];

      var served = snap.status === "ready";
      // Same localStorage preference the card's ⚙ panel writes, so both entry
      // points stay in sync (settings writes are refused for bundle-patch
      // entries, and a display preference does not belong on the host anyway).
      var _pillPrefs = usePillPrefs();
      var pillPrefs = _pillPrefs[0], setPillPrefs = _pillPrefs[1];
      var setPill = function (key, value) {
        var next = Object.assign({}, pillPrefs);
        next[key] = value !== false;
        savePillPrefs(next);
        setPillPrefs(next);
      };
      var pillRow = function (label, key, on) {
        return e("div", { key: key, style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 } },
          e("span", { style: { fontSize: 12, color: "#475467" } }, label),
          e(Toggle, {
            on: on !== false,
            onChange: function (v) { setPill(key, v); },
          }));
      };

      // `li` inside the 0.1.x plugin-card list, plain `div` as a 0.2.x tab panel.
      return e(props.plain ? "div" : "li", {
        style: {
          listStyle: "none", border: "1px solid #e4e7ec", borderRadius: 10,
          background: "#ffffff", padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10,
          maxWidth: 760, boxSizing: "border-box", width: "100%",
        },
      },
        e("div", { style: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 } },
          e("div", null,
            e("div", { style: { fontSize: 14, fontWeight: 600, color: "#1d2939" } }, t("cardTitle")),
            e("div", { style: { marginTop: 2, fontSize: 12, color: "#667085", lineHeight: 1.5 } }, t("cardDescription"))),
          e("span", { style: { display: "flex", alignItems: "center", gap: 8, flex: "0 0 auto" } },
            e("span", { style: { fontSize: 12, color: "#475467" } }, t("enabledLabel")),
            e(Toggle, {
              on: snap.enabled,
              disabled: busy || !served || !snap.writable,
              onChange: function (v) {
                setBusy(true);
                bridge.setEnabled(v).then(function () { setBusy(false); }, function () { setBusy(false); });
              },
            }))
        ),
        !served && e("div", { style: { fontSize: 12, color: "#b54708", background: "#fffaeb", border: "1px solid #fedf89", borderRadius: 8, padding: "6px 10px" } },
          snap.available ? t("notServed") : t("scopeMissing")),
        e("div", { style: { display: "flex", flexDirection: "column", gap: 8, borderTop: "1px solid #f2f4f7", paddingTop: 10 } },
          e("div", { style: { fontSize: 12, fontWeight: 600, color: "#1d2939" } }, "缩略卡片显示"),
          pillRow("繁忙度", "load", pillPrefs.load),
          pillRow("今日用量", "usage", pillPrefs.usage),
          pillRow("兑换状态", "switchOn", pillPrefs.switchOn),
          pillRow("实际档位", "tier", pillPrefs.tier)),
        e("div", { style: { display: "flex", flexDirection: "column", gap: 6, borderTop: "1px solid #f2f4f7", paddingTop: 10 } },
          e("div", { style: { fontSize: 12, fontWeight: 600, color: "#1d2939" } }, "刷新间隔"),
          e(RefreshIntervalControl, { sec: refreshSec, onSec: function (sec) { saveRefreshSec(sec); } }),
          e("div", { style: { fontSize: 11, color: "#98a2b3" } },
            "客户端本地设置（10–600 秒），即时生效；数值越小数据越新，请求也越多")),
        e("div", { style: { display: "flex", flexDirection: "column", gap: 4, borderTop: "1px solid #f2f4f7", paddingTop: 8 } },
          e("div", { style: { fontSize: 12, color: "#475467", lineHeight: 1.5 } },
            "积分兑换（Token Factory）：开启后每日首次调用扣 1 积分，当日额度变 2×（基础档 20 次/分 → 兑换档 30 次/分）；积分不足自动回落基础档，请求不受影响。积分与 GPU 实例共用同一余额。切换档位需自行登录 AMD 官网操作，插件不会代改账户设置。"),
          e("div", { style: { display: "flex", gap: 12 } },
            linkButton("打开 Token Factory ↗", TOKENFACTORY_URL),
            linkButton("积分与用量 ↗", ACTIVITY_URL)))
      );
    }

    // Only services the plugin cannot work without may be injected: cordis
    // keeps a fiber PENDING forever when an injected name never appears, so an
    // over-broad list silently disables the whole plugin. Both of these exist
    // in every client build this plugin targets (`slots` from the renderer,
    // `modelDirectories` from the model-selection seat). Everything else —
    // settingsScope, locale, connection, remote — is optional and reached
    // through `lazy()`.
    var inject = ["slots", "modelDirectories"];

    /** Printable form of a thrown value, for the beacon query string. */
    function reportOf(error) {
      try {
        var text = error && error.stack ? error.stack : String(error);
        return "msg=" + encodeURIComponent(String(text).slice(0, 380));
      } catch (err) {
        return "msg=unprintable";
      }
    }

    function apply(ctx) {
      // The shell audits every loader entry once boot settles and fails the
      // WHOLE web boot when one of them is not active:
      //   "web boot: 1 entry did not activate / dsh-amd-tokenfactory-status: failed"
      // (dsh-web-frontend index bundle, assertEntriesActive). Nothing this
      // plugin does may therefore escape: report the failure to the host log
      // and degrade instead of taking the whole application down.
      try {
        ping("client-apply", "v=" + PLUGIN_VERSION);
        applySurfaces(ctx);
        ping("stage", "s=done");
      } catch (error) {
        ping("apply-error", reportOf(error));
      }
    }

    function applySurfaces(ctx) {
      var bridge = makeBridge(ctx);
      ping("stage", "s=bridge");

      // Optional wiring, retried until each service shows up. `slots` and
      // `modelDirectories` are guaranteed by `inject`; the rest may mount
      // after this plugin or be absent from the build entirely.
      var localeRegistered = false;
      var remoteSubscribed = false;
      function ensureOptionalWiring() {
        var changed = false;
        if (!localeRegistered) {
          var locale = lazy(ctx, "locale");
          if (locale && typeof locale.register === "function") {
            try {
              ctx.effect(function () { return locale.register(DICT_NS, { zh: ZH, en: EN }); }, "amd-tokenfactory-status: dictionaries");
              localeRegistered = true;
              changed = true;
            } catch (err) { /* fall back to the built-in dictionary */ }
          }
        }
        if (!remoteSubscribed) {
          var remote = lazy(ctx, "remote");
          if (remote && typeof remote.$on === "function") {
            // 0.2.x names the invalidation credentials/reference-updated;
            // 0.1.x used credentials/updated. Subscribe to whichever exists.
            var events = ["credentials/reference-updated", "credentials/updated"];
            var bound = 0;
            for (var i = 0; i < events.length; i++) {
              var eventName = events[i];
              try {
                ctx.effect(function () {
                  return remote.$on(eventName, function () { bridge.refreshCredential(); });
                }, "amd-tokenfactory-status: " + eventName);
                bound += 1;
              } catch (err) { /* not in this build's allowlist */ }
            }
            if (bound > 0) {
              remoteSubscribed = true;
              changed = true;
            }
          }
        }
        if (changed) bridge.refresh();
      }
      bridge.ensureWiring = ensureOptionalWiring;
      ensureOptionalWiring();
      ping("stage", "s=wiring");

      // One deferred read, not a poll: the settings mirror and the injected
      // credential scope settle asynchronously, so report what they settled to.
      // This is what separates "the Host serves our namespace" from "the card
      // is up but its settings page has nothing to bind".
      try {
        setTimeout(function () {
          var snap = bridge.store.getSnapshot();
          ping("stage", "settings=" + encodeURIComponent(String(snap.status))
            + "&cred=" + (snap.credentialAvailable ? "1" : "0"));
        }, 2000);
      } catch (err) { /* no timers in this sandbox */ }

      /**
       * Contribute one surface. Each slot is isolated: a slot this build does
       * not declare, or a registration it rejects (e.g. a re-entrant
       * registration after a fiber reload finds the id already taken), costs
       * that surface alone. A list slot rejects a second entry with the same
       * id, so failing the plugin over it would be strictly worse.
       */
      function surface(slotName, options, Component) {
        try {
          ctx.slots.inject(slotName, function () {
            return ctx.slots.register(Object.assign({ name: slotName }, options), Component);
          });
          ping("stage", "ok=" + encodeURIComponent(slotName));
        } catch (error) {
          ping("stage", "fail=" + encodeURIComponent(slotName) + "&" + reportOf(error));
        }
      }

      // Floating status card (session scope: the slot injects sessionId).
      surface("conversation.input.overlay", {
        id: "amd-tokenfactory-status",
        order: 100,
        inject: function (sessionId) { return { sessionId: sessionId, bridge: bridge }; },
      }, function AmdRadeonStatusEntry(props) {
        return e(ErrorBeacon, null, e(Overlay, {
          sessionId: props && props.sessionId,
          bridge: props && props.bridge ? props.bridge : bridge,
          modelDirectories: props && props.modelDirectories ? props.modelDirectories : lazy(ctx, "modelDirectories"),
        }));
      });

      // Settings-page card (root scope, keyed by the settings namespace). This
      // slot exists in client builds that host configurable plugin cards; on
      // builds without it the registration waits forever without harm.
      surface("settings.plugin.item", {
        key: SETTING_NS,
        locale: DICT_NS,
        inject: function () { return { bridge: bridge }; },
      }, function AmdRadeonStatusSettingsEntry(props) {
        if (bridge.ensureWiring) bridge.ensureWiring();
        return e(ErrorBeacon, null, e(SettingsCard, {
          t: props && props.t,
          bridge: props && props.bridge ? props.bridge : bridge,
        }));
      });

      // 设置 → 插件 tab (0.2.x): the plugins section hosts feature-owned tabs,
      // so this is where our card lives on current builds.
      surface("settings.plugins.tab", {
        id: "amd-tokenfactory-status",
        order: 50,
        label: function () { return pickLabel("cardTitle"); },
        locale: DICT_NS,
        inject: function () { return { bridge: bridge }; },
      }, function AmdRadeonStatusSettingsTab(props) {
        if (bridge.ensureWiring) bridge.ensureWiring();
        return e(ErrorBeacon, null, e(SettingsCard, {
          t: props && props.t,
          bridge: props && props.bridge ? props.bridge : bridge,
          plain: true,
        }));
      });

      // 插件页的配置卡：挂到 `plugins.bundle.config`（key = 包名），渲染在
      // 「插件 → 已安装插件 → dsh-amd-tokenfactory-status」详情页里。
      //
      // 不要用 `plugins.item`：那个 list slot 是 app 自己的内置插件
      // (shell / agent-loop / web-search …) 用的，注册进去会出现在
      // 「内置插件配置」分组，看起来像官方插件。bundle.config 是包自己的
      // 配置槽（keyed by pkg.name），第三方包应该用它。
      //
      // `whileServed` 门控：宿主没服务该 settings 命名空间时就不挂卡。
      try {
        var forms = lazy(ctx, "configForms");
        if (forms && typeof forms.whileServed === "function") {
          ctx.effect(function () {
            return forms.whileServed([SETTING_NS], function () {
              return ctx.slots.inject("plugins.bundle.config", function () {
                return ctx.slots.register({
                  name: "plugins.bundle.config",
                  key: "dsh-amd-tokenfactory-status",
                  locale: DICT_NS,
                  inject: function () { return { bridge: bridge }; },
                }, function AmdRadeonStatusBundleConfig(props) {
                  if (bridge.ensureWiring) bridge.ensureWiring();
                  return e(ErrorBeacon, null, e(SettingsCard, {
                    t: props && props.t,
                    bridge: props && props.bridge ? props.bridge : bridge,
                    plain: true,
                  }));
                });
              });
            });
          }, "amd-tokenfactory-status: bundle config card");
          ping("stage", "ok=bundle.config");
        } else {
          ping("stage", "skip=bundle.config");
        }
      } catch (error) {
        ping("stage", "fail=bundle.config&" + reportOf(error));
      }
    }

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  },
});
