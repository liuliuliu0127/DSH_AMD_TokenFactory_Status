// 校验 client.js：
//   1. ModuleLoader 包装格式 + apply/inject 导出；
//   2. inject 只声明"缺了就会让整个 fiber 永久 PENDING"的必需服务；
//   3. 两个世代的 ctx 都能跑通（0.1.x settingsScope + connection.api.credentials，
//      0.2.x configForms + remote.credentials），以及"可选服务全缺"时仍能注册。
const fs = require('fs');
const vm = require('vm');

const path = require('path');
const code = fs.readFileSync(path.join(__dirname, '..', 'lib', 'client.js'), 'utf8');

// dsh 0.2.0-rc.2 实际提供的客户端服务名（app.asar 里 grep 得到）。
const CLIENT_SERVICES_202 = [
  'slots', 'modelDirectories', 'configForms', 'settingsSchema', 'locale', 'connection', 'remote',
];

function makeReactStub() {
  return new Proxy({ Component: class Component { constructor(props) { this.props = props; this.state = {}; } } }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createElement') return (...a) => ({ __el: a[0], props: a[1], children: a.slice(2) });
      if (k === 'Fragment') return Symbol.for('fragment');
      if (k === 'useCallback') return (fn) => fn;
      if (k === 'useSyncExternalStore') return (sub, get) => get();
      if (k === 'useState') return (init) => [typeof init === 'function' ? init() : init, () => {}];
      if (k === 'useMemo') return (fn) => fn();
      if (k === 'useEffect') return () => {};
      if (k === 'useRef') return () => ({ current: null });
      return (...a) => null;
    },
  });
}

/** 每个世代的 ctx 需要的可观测行为（spy）。 */
function runBundle(ctx, label, options) {
  const opts = options || {};
  const registrations = [];
  const calls = [];
  const pings = [];
  const windowObj = {
    __ModuleLoader__: {
      load({ id, factory }) {
        const requireStub = (spec) => {
          if (spec === 'react') return makeReactStub();
          throw new Error('unexpected require: ' + spec);
        };
        const exports = factory(requireStub);
        if (typeof exports.apply !== 'function') throw new Error('missing exports.apply');
        if (!Array.isArray(exports.inject)) throw new Error('missing exports.inject');
        ctx.slots = {
          inject(key, cb) {
            calls.push('slots.inject:' + key);
            // 0.2.x 的 slots.inject 在 slot 已声明时同步执行回调；registry 的
            // register 抛错会直接冒泡出 apply —— 那正是 web boot 整个失败的原因。
            cb();
          },
          register(def, component) {
            if (opts.rejectSlot === def.name) {
              throw new Error('list slot "' + def.name + '" already has an entry with id "' + def.id + '"');
            }
            registrations.push({ def, component });
          },
        };
        exports.apply(ctx);
        ctx.__exports = exports;
      },
    },
  };
  vm.runInNewContext(code, {
    window: windowObj,
    console: { log() {}, warn() {}, error() {} },
    localStorage: { getItem: () => null, setItem: () => {} },
    fetch: (url) => { pings.push(String(url)); return Promise.resolve({ json: () => Promise.resolve({}) }); },
    navigator: { language: 'zh-CN' },
  }, { filename: 'client.js:' + label });
  return { registrations, calls, pings, exports: ctx.__exports };
}

function fakeStore(initial) {
  let snap = initial;
  return { getSnapshot: () => snap, subscribe: () => () => {}, set: () => {}, unset: () => {}, __set: (n) => { snap = n; } };
}

const results = [];

// --- 1) 0.1.x 世代：settingsScope + connection.api.credentials(descriptor) ---
{
  const credCalls = [];
  const connection = { api: { credentials: {
    describe: (arg) => { credCalls.push('describe:' + JSON.stringify(arg)); return Promise.resolve({ result: { ok: true, value: { credentials: {} } } }); },
    set: (arg) => { credCalls.push('set:' + JSON.stringify(arg)); return Promise.resolve({ result: { ok: true } }); },
    unset: (arg) => { credCalls.push('unset:' + JSON.stringify(arg)); return Promise.resolve({ result: { ok: true } }); },
  } } };
  const ctx = {
    modelDirectories: { directoryFor() { throw new Error('no scope'); } },
    settingsScope: {
      bind({ namespace }) {
        return Object.assign(fakeStore({ status: 'ready', writable: true, value: { enabled: true, apiKeyEnv: 'AMD_CLOUD_API_KEY' }, user: {} }), {
          set: (f, v) => { credCalls.push('scope.set:' + f); return Promise.resolve(true); },
          unset: (f) => { credCalls.push('scope.unset:' + f); return Promise.resolve(true); },
        });
      },
    },
    connection,
    locale: { register() { return () => {}; } },
    get(name) {
      if (name === 'connection') return connection;
      if (name === 'remote') return null;
      return undefined;
    },
    // cordis ctx.inject(deps, cb) 会起一个子 fiber：依赖到位才执行，缺了不会
    // 影响父 fiber。测试里直接同步回调并传入同一 scope。
    inject(deps, cb) { cb(ctx); return { deps }; },
    effect(fn) { return fn(); },
  };
  const r = runBundle(ctx, 'legacy');
  results.push({ label: 'legacy (0.1.x)', ...r, credCalls, ctx });
}

// --- 2) 0.2.0-rc.2 世代：无 settingsScope，configForms + remote.credentials(位置参数) ---
{
  const credCalls = [];
  const remoteCredentials = {
    describe: (refs) => { credCalls.push('describe:' + JSON.stringify(refs)); return Promise.resolve({ ok: true, value: {} }); },
    set: (ref, value) => { credCalls.push('set:' + JSON.stringify([ref, value])); return Promise.resolve({ ok: true, value: undefined }); },
    unset: (ref) => { credCalls.push('unset:' + JSON.stringify([ref])); return Promise.resolve({ ok: true, value: undefined }); },
  };
  const remote = {
    credentials: remoteCredentials,
    $on: (name) => { credCalls.push('$on:' + name); return () => {}; },
  };
  const configForms = {
    get: (ns) => Object.assign(fakeStore({ status: 'ready', writable: true, value: { enabled: true, apiKeyEnv: 'AMD_CLOUD_API_KEY' }, user: {} }), {
      set: (f, v) => { credCalls.push('form.set:' + f); return Promise.resolve(true); },
      unset: (f) => { credCalls.push('form.unset:' + f); return Promise.resolve(true); },
    }),
    // 官方插件页正是用 whileServed 门控 `plugins.item` 的
    // （dsh-client-ui-settings-web-search/lib/client.js）。
    whileServed: (namespaces, register) => {
      credCalls.push('whileServed:' + namespaces.join(','));
      register(new Set(namespaces));
      return () => {};
    },
  };
  const ctx = {
    modelDirectories: { directoryFor() { throw new Error('no scope'); } },
    // 0.2.x 里 remote.credentials 是"命名空间服务"：只有注入过的 ctx 才能读属性。
    // stub 也用同一份：ctx.remote.credentials 可读（模拟注入后的 scope）。
    remote,
    configForms,
    get(name) {
      if (name === 'configForms') return configForms;
      if (name === 'remote') return remote;
      return undefined;
    },
    inject(deps, cb) { cb(ctx); return { deps }; },
    locale: { register() { return () => {}; } },
    effect(fn) { return fn(); },
  };
  const r = runBundle(ctx, 'rc2');
  results.push({ label: 'rc2 (0.2.x)', ...r, credCalls, ctx });
}

// --- 3) 只有必需服务（可选服务全缺、inject 永不回调）时仍必须正常注册 ---
{
  const ctx = {
    modelDirectories: { directoryFor() { throw new Error('no scope'); } },
    get() { return undefined; },
    // 依赖永远不到位：回调永不执行，父 fiber 不受影响（不 PENDING、不报错）。
    inject() { return { deps: [] }; },
    effect(fn) { return fn(); },
  };
  const r = runBundle(ctx, 'minimal');
  results.push({ label: 'minimal (no optional services)', ...r, credCalls: [], ctx });
}

// --- 4) 某个 slot 注册被拒（例如 fiber 重载后 list slot 的 id 已被占用）时，
//        apply 绝不能把整个 web boot 拖垮 ---
let rejecting;
{
  const ctx = {
    modelDirectories: { directoryFor() { throw new Error('no scope'); } },
    get() { return undefined; },
    inject() { return { deps: [] }; },
    effect(fn) { return fn(); },
  };
  rejecting = runBundle(ctx, 'rejected-slot', { rejectSlot: 'conversation.input.overlay' });
}

// --- 5) 复现真实故障形态：`ctx.remote.credentials` 属性读取抛
//        cannot get property ... without inject，只有 ctx.inject(["remote.credentials"])
//        给到的子 scope 才能读。插件必须走子 scope，且绝不把异常放出去。 ---
let nested;
{
  const credCalls = [];
  const injectedScope = {
    remote: {
      credentials: {
        describe: (refs) => { credCalls.push('describe:' + JSON.stringify(refs)); return Promise.resolve({ ok: true, value: { AMD_CLOUD_API_KEY: { configured: true } } }); },
        set: (ref, value) => { credCalls.push('set:' + JSON.stringify([ref, value])); return Promise.resolve({ ok: true, value: undefined }); },
        unset: (ref) => { credCalls.push('unset:' + JSON.stringify([ref])); return Promise.resolve({ ok: true, value: undefined }); },
      },
    },
  };
  const remote = {
    get credentials() { throw new Error('cannot get property "remote.credentials" without inject'); },
    $on: () => () => {},
  };
  const ctx = {
    modelDirectories: { directoryFor() { throw new Error('no scope'); } },
    remote,
    get(name) { return name === 'remote' ? remote : undefined; },
    inject(deps, cb) {
      // 真实声明是成对的：["remote", "remote.credentials"]
      if (deps.includes('remote') && deps.includes('remote.credentials')) cb(injectedScope);
      return { deps };
    },
    effect(fn) { return fn(); },
  };
  nested = runBundle(ctx, 'nested-service');
  nested.credCalls = credCalls;
}

let failed = 0;
function check(ok, message) {
  console.log((ok ? 'ok   ' : 'FAIL ') + message);
  if (!ok) failed += 1;
}

// 4) 单独断言：注册被拒只损失那个面，其余照常，且错误进了日志探针。
{
  console.log('\n=== rejected-slot (0.2.x registry rejects the overlay) ===');
  check(rejecting.pings.some((p) => p.includes('ping=client-apply')), 'apply still entered and pinged');
  check(!rejecting.pings.some((p) => p.includes('ping=apply-error')), 'apply did not report a fatal error');
  check(rejecting.pings.some((p) => p.includes('stage=fail') && p.includes('conversation')) ||
        rejecting.pings.some((p) => p.includes('fail=')), 'the rejected surface was reported');
  check(!rejecting.registrations.some((x) => x.def.name === 'conversation.input.overlay'), 'overlay is absent (rejected)');
  check(rejecting.registrations.some((x) => x.def.name === 'settings.plugins.tab'), 'the tab surface still registered');
}

for (const r of results) {
  console.log('\n=== ' + r.label + ' ===');
  const overlay = r.registrations.find((x) => x.def.name === 'conversation.input.overlay');
  const card = r.registrations.find((x) => x.def.name === 'settings.plugin.item');
  const tab = r.registrations.find((x) => x.def.name === 'settings.plugins.tab');
  const item = r.registrations.find((x) => x.def.name === 'plugins.bundle.config');

  if (r.label.indexOf('rc2') === 0) {
    check(!!item && item.def.key === 'dsh-amd-tokenfactory-status', 'plugins.bundle.config card keyed by package name (Installed plugins page)');
    check(!!item && typeof item.def.locale === 'string', 'bundle config card carries a locale namespace');
    check((r.credCalls || []).some((c) => c === 'whileServed:amd-tokenfactory-status'),
      'bundle config card is gated by configForms.whileServed');
    if (item) {
      const itemInjected = item.def.inject();
      const page = item.component({ t: null, view: 'page', bridge: itemInjected.bridge });
      const pageInner = page && page.children && page.children[0];
      check(!!pageInner && pageInner.props && pageInner.props.plain === true, 'bundle config renders the form on its page');
    }
  } else {
    check(item === undefined, 'no bundle config card without configForms (skipped, not fatal)');
  }

  check(JSON.stringify(r.exports.inject) === JSON.stringify(['slots', 'modelDirectories']),
    'inject is exactly ["slots","modelDirectories"] — got ' + JSON.stringify(r.exports.inject));
  for (const name of r.exports.inject) {
    check(CLIENT_SERVICES_202.includes(name), 'injected service "' + name + '" exists in 0.2.0-rc.2');
  }
  check(!!overlay && overlay.def.id === 'amd-tokenfactory-status', 'overlay registered with id');
  check(!!card && card.def.key === 'amd-tokenfactory-status', 'settings.plugin.item card registered (0.1.x slot)');
  check(!!tab && tab.def.id === 'amd-tokenfactory-status', 'settings.plugins.tab registered with required id');
  check(!!tab && typeof tab.def.label === 'function', 'tab label is a thunk (list slot contract)');
  check(!!tab && typeof tab.def.locale === 'string', 'tab carries a locale namespace');

  // 组件可调用：ErrorBeacon 包裹，内层拿到 bridge
  const injected = card.def.inject();
  const out = card.component({ t: null, bridge: injected.bridge });
  const inner = out && out.children && out.children[0];
  check(!!inner && !!inner.props && !!inner.props.bridge, 'settings card renders inner component with bridge');
  const tabInjected = tab.def.inject();
  const tabOut = tab.component({ t: null, bridge: tabInjected.bridge });
  check(!!tabOut && typeof tabOut === 'object' && Array.isArray(tabOut.children) && tabOut.children.length === 1,
    'tab shell rendered (ErrorBeacon-wrapped)');
  const tabInner = tabOut && tabOut.children && tabOut.children[0];
  check(!!tabInner && tabInner.props && tabInner.props.plain === true, 'tab renders the card in plain (div) mode');
  const overlayOut = overlay.component({ sessionId: null, bridge: injected.bridge });
  check(overlayOut === null || overlayOut === undefined || typeof overlayOut === 'object', 'overlay renders without a session');
}

// 世代相关的调用形状
{
  const legacy = results[0];
  check(legacy.credCalls.some((c) => c.startsWith('describe:{"refs"')), 'legacy credential describe uses {refs:[…]}');
  const rc2 = results[1];
  check(rc2.credCalls.some((c) => c === 'describe:["AMD_CLOUD_API_KEY"]'), 'rc2 credential describe uses positional refs');
  check(rc2.credCalls.some((c) => c.startsWith('$on:credentials/reference-updated')), 'rc2 subscribes to credentials/reference-updated');
  check(!rc2.credCalls.includes('form.set:enabled'), 'no settings write happens during apply');
}

// 5) 单独断言：命名空间服务只从注入过的子 scope 读取，属性读取异常不外泄。
{
  console.log('\n=== nested-service (remote.credentials needs inject) ===');
  check(!nested.pings.some((p) => p.includes('ping=apply-error')), 'apply did not report a fatal error');
  check(nested.pings.some((p) => p.includes('ping=stage') && p.includes('ok=conversation.input.overlay')), 'overlay still registered');
  check(nested.pings.some((p) => p.includes('ping=stage') && p.includes('ok=settings.plugins.tab')), 'tab still registered');
  check(nested.credCalls.some((c) => c === 'describe:["AMD_CLOUD_API_KEY"]'),
    'credentials read through the injected scope (positional refs)');
}

console.log('\n' + (failed === 0 ? 'ALL CLIENT CHECKS PASSED' : failed + ' CLIENT CHECK(S) FAILED'));
process.exit(failed === 0 ? 0 : 1);
