# dsh-amd-tokenfactory-status

**[中文](#中文) ｜ [English](#english)**

A [DeepSeek Harness](https://deepseek.com) (dsh) plugin that shows AMD Radeon TokenFactory model status,
daily usage / Token Factory credit tier, and per-model prices in a floating card.
dsh 插件：AMD Radeon TokenFactory 模型繁忙度、每日用量 / 积分兑换档位、模型价格悬浮卡片。

---

## 中文

### 这是什么

当当前会话选用的模型属于 AMD Radeon TokenFactory（`https://developer.amd.com.cn/radeon/api/v1`）对应的
provider 时，在会话右下角显示一张可拖动的小卡片：

- **模型繁忙度**：空闲 / 繁忙 / 满载（At capacity）+ 利用率%
- **每日模型用量**：`今日已用 x pts / y pts` 进度条
- **Token Factory 积分兑换档位**：今日兑换档、今日积分首扣、速率上限、积分不足回落提示
- **模型价格**：当前模型与全部模型的 `pts / 1M tokens`（输入 / 输出 / 缓存读取）
- **折叠药丸**：可拖动、可配置显示项；也可直接点 `↻` 手动刷新
- **零凭据配置**：不需要用户填 API Key 或 Cookie，自动使用所选模型同一份凭据

### 界面示意

```
折叠药丸（可拖动，点击展开）：
┌──────────────────────────────────┐
│    AMD Radeon TokenFactory              │
│ ●  86.8% | 用量 12.3%  未兑换 基础 │
└──────────────────────────────────┘

展开卡片：
AMD Radeon TokenFactory              更新于 8 秒前   ↻  ⚙  —
● DeepSeek-V4.1-Flash
  入 0.28 · 出 0.56 · 缓存 0.0056 pts / 1M tokens
  满载 At capacity                            100.0%
  ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
  ── 额度档位 ─────────────────    兑换档 2×
  积分余额                                  40 pts
  与 GPU 实例共用
  今日积分首扣                        已扣 1 积分
  速率上限                               ≤ 30 次/分
  ▸ 查看全部模型状态
  打开 Token Factory ↗    积分与用量 ↗
```

卡片头部 `⚙` 打开「缩略卡片显示」小面板（四项开关）；卡片头部的 `↻` 为手动刷新。

### 功能细节

**模型价格**

- 当前模型下方一行价格；「查看全部模型状态」里每个模型第二行显示同款价格。
- 价格来自 Token Factory 页面服务端渲染的 `window.__PAGE__.models[].pricing`（没有公开 JSON 接口），
  宿主每 30 分钟抓取一次并解析。
- 列表只展示官网目录中上架的模型；`load` 接口偶尔多出的未上架模型会被隐藏（悬停标题可见隐藏数量）。

**「积分兑换」档位**

- 数据来自 `GET <apiBase>/usage`（Bearer API Key）中的 `tf_credits_*` 字段，**不需要门户 Cookie**。
- “官网开关打开后，需当日首次调用才生效”：在此之前网关返回的仍是基础档，卡片会提示。
- 已扣分后又关闭兑换：显示「已扣 1 积分（不退回）+ 当前基础档」的说明。
- 积分**余额**（与 GPU 实例共用）只能通过官网登录态读取，卡片不显示余额，只提供入口链接。
- 官网「积分兑换」开关写入需要门户会话，本插件不索取 Cookie、也不代改账户设置；
  卡片提供 ``打开 Token Factory ↗`` 与 ``积分与用量 ↗`` 两个直达链接。

**刷新与显示偏好**（均存浏览器 `localStorage`，即时生效）

| 键 | 说明 |
| --- | --- |
| `amd-tokenfactory-status.collapsed` | 折叠状态 |
| `amd-tokenfactory-status.pos` | 卡片位置 |
| `amd-tokenfactory-status.pill` | 药丸显示项：`{load, usage, switchOn, tier}`（状态点与品牌常驻） |
| `amd-tokenfactory-status.refresh` | 刷新间隔（**10–600 秒**，默认 10） |

卡片头部「更新于」取舰队、用量、档位三者时间戳中**最旧**的一个；超过 2 分钟变橙色，悬停可看分项时间。
卡片请求路由会附带 `maxAge`；宿主据此做节流补拉（单飞合并，避免重复请求）。

### 安装

**环境要求**

- DeepSeek Harness 桌面版 **0.2.x**（在 0.2.0-rc.2 Windows 版上开发与验证；其它版本/平台未验证）
- 无需单独安装 Node（使用应用自带运行时）

**方式一：link 安装（推荐）**

使用 dsh 自带 CLI（与「插件 → 添加插件 → 本地目录」同一套 pnpm 机制）：

```bash
# Windows（在已安装 DeepSeek Harness 的机器上）
"%LOCALAPPDATA%\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd" \
  plugin --profile desktop add "link:/absolute/path/to/DSH_AMD_TokenFactory_Status"
```

```bash
# 或者直接使用应用界面：
# 插件 → 添加插件 → 安装第三方插件 → 本地目录 → 选择本目录
```

安装后：

- `profile/node_modules/dsh-amd-tokenfactory-status` 是指向本目录的符号链接，profile 的依赖和
  `dsh.profile.bundles` 会自动加入该包；
- 修改本目录源码后，client 半可热重载（或 `Ctrl+R`），**host 半改动需重启应用**；
- 之后在插件页安装/更新其它插件不会被 pnpm 清理掉。

> **关于包内 `node_modules`**：本仓库故意提交了 `node_modules/`，其中只包含 vendored 的
> `@deepseek-ai/schemastery`（与目标 dsh 版本同版）及其依赖 `cosmokit`、`@standard-schema/spec`。
> link 安装时 Node 按真实路径解析依赖，没有它们宿主会加载失败。**请勿删除。**

**方式二：复制目录（仅作回退）**

```bash
node install.cjs            # 默认复制到 ~/.dsh/profiles/desktop/node_modules/dsh-amd-tokenfactory-status
node install.cjs myprofile  # 指定 profile
```

注意：复制方式不是受管依赖，以后在插件页安装/更新其他插件时可能被 pnpm 清理。
且需要通过 profile 的 patch 文件或插件页注册条目后才生效，不推荐日常使用。

### 配置项（settings 命名空间 `amd-tokenfactory-status`）

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 总开关；关闭后卡片隐藏、用量轮询静默 |
| `providers` | `["amd-cloud"]` | 视为 AMD 云模型的 provider id 列表（命中才显示） |
| `apiBase` | `https://developer.amd.com.cn/radeon/api/v1` | OpenAI 兼容接口地址 |
| `apiKeyEnv` | `AMD_CLOUD_API_KEY` | 凭据引用名：从凭据库取 key（与所选模型同一份） |
| `loadUrl` | 由 `apiBase` 推导 | 舰队状态接口地址 |
| `loadPollMs` | `15000` | 舰队状态轮询间隔 |
| `usagePollMs` | `120000` | 用量 / 档位轮询间隔 |
| `creditsPollMs` | `300000` | 备用 credits 接口轮询间隔（API key 已提供档位时跳过） |
| `catalogPollMs` | `1800000` | 模型价格目录抓取间隔 |
| `fetchTimeoutMs` | `30000` | 上游请求超时 |

### 数据来源与隐私

使用到的端点（全部为 AMD 官方公开/鉴权接口）：

| 用途 | 请求 |
| --- | --- |
| 舰队繁忙度 | `GET https://developer.amd.com.cn/radeon/api/tokenfactory/load`（公开） |
| 用量与档位 | `GET <apiBase>/usage`（Bearer API Key） |
| 模型价格目录 | `GET https://developer.amd.com.cn/radeon/tokenfactory`（公开页面，解析内嵌 JSON） |
| 备用档位接口 | `GET https://developer.amd.com.cn/radeon/api/tokenfactory/credits`（通常需门户会话，拿不到会自动跳过） |

- **不收集 Cookie**，不向用户索要凭据。
- API Key 解析顺序：① dsh 凭据服务 → ② `$DSH_HOME/.credentials.yaml` 中 `refs.<apiKeyEnv>` →
  ③ 环境变量 `AMD_CLOUD_API_KEY`。key 只用于向 AMD 发请求，不写入日志。
- 诊断日志只记录事件名与少量字段名/枚举（如 `tier`、`switchOn`、`paid`、`rpm`、模型数量），
  **不包含** API Key、Cookie 或其它凭据。
- 数据请求由本机 dsh 宿主进程直接发起，不经过第三方服务器。

### 调试

宿主半会写 JSONL 日志：

- 路径：`$DSH_HOME/amd-tokenfactory-status.log`（默认 `~/.dsh/amd-tokenfactory-status.log`）；
  可用环境变量 `DSH_AMD_STATUS_LOG` 覆盖
- 常用事件：`apply-enter`（宿主插件生效）、`host-loaded`（路由就绪）、
  `settings-schema-only`（0.2.x 正常：设置表单由导出的 Config 生成）、
  `settings-register-failed`（真正的失败）、`credits-values`（档位枚举与数值）、
  `catalog-loaded {models:N}`（价格目录已载入）

### 常见问题

- **官网打开了「积分兑换」，卡片仍显示基础档？**
  `tf_credits_plan_pro` 表示“今天是否已进入兑换档”。官网开关打开后，**当日首次调用**才会扣
  1 积分并切换到 2× 档；在此之前网关返回的就是基础档。
- **「已扣分但关闭」是什么状态？**
  当日已扣过积分后又关闭了兑换，积分不退回；卡片会显示橙色说明，并提示当日重新开启可恢复。
- **为什么看不到积分余额？**
  余额接口只接受门户登录态，API Key 无法读取；卡片只提供入口链接。
- **为什么卡片里的「今日已用」是 0？**
  尚未在该 API Key 名下产生当日调用时，`today.requests = 0`，卡片会提示“今日还没有调用记录”。
- **接口改版导致价格/档位消失？**
  解析均为容错式，拿不到字段时隐藏对应区块而不报错；可查看日志中的
  `catalogError` / `creditsError` 并进行反馈。

### 开发与测试

```bash
node test/client.cjs   # 校验 client bundle 的 slot 注册与降级路径（离线）
node test/host.mjs     # mock cordis ctx + 真实请求 AMD 接口（约 30 秒，需要网络）
```

### 卸载

在「插件」页卸载，或：

```bash
dsh plugin --profile desktop remove dsh-amd-tokenfactory-status
```

然后重启应用。如 `profile/package.json` 的 `dsh.profile.bundles` 中仍残留该包名，请一并移除。

### 许可

MIT（见 [LICENSE](./LICENSE)）。

---

## English

### What it is

When the model selected in the current session belongs to an AMD Radeon TokenFactory provider
(`https://developer.amd.com.cn/radeon/api/v1`), this plugin shows a draggable status card in the
bottom-right corner of the conversation:

- **Model load**: idle / busy / at capacity + utilization %
- **Daily usage**: `used x pts / y pts` progress bar
- **Token Factory credit tier**: today's redeemed tier, whether the daily first-call credit was
  spent, rate limit, and the fallback-to-base notice
- **Model prices**: `pts / 1M tokens` for the current model and the full offered list
  (input / output / cache read)
- **Collapsed pill**: draggable, configurable contents, and a manual `↻` refresh button
- **No credential setup**: no API key or cookie input; it reuses the credential of the selected
  model automatically

### Layout

```
Collapsed pill (draggable, click to expand):
┌──────────────────────────────────┐
│    AMD Radeon TokenFactory              │
│ ●  86.8% | usage 12.3%  off  base│
└──────────────────────────────────┘

Expanded card:
AMD Radeon TokenFactory              8s ago   ↻  ⚙  —
● DeepSeek-V4.1-Flash
  in 0.28 · out 0.56 · cache 0.0056 pts / 1M tokens
  At capacity                                 100.0%
  ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
  ── Tier ───────────────────────  redeemed 2×
  Credits balance                            40 pts
  shared with GPU instances
  First call today                        1 pt paid
  Rate limit                              ≤ 30 rpm
  ▸ All models
  Open Token Factory ↗    Credits & usage ↗
```

`⚙` opens the pill-display panel (four switches); `↻` refreshes immediately.

### Feature notes

**Model prices**

- One price line under the current model; the "All models" list shows the same line per model.
- Prices come from the Token Factory page (`window.__PAGE__.models[].pricing`, server-rendered;
  there is no public JSON endpoint). The host fetches the page every 30 minutes and parses it.
- The list only shows models offered in the official catalogue. Models present in the fleet
  endpoint but not offered are hidden (hover the list title to see the hidden count).

**Credit tier ("积分兑换")**

- Read from `tf_credits_*` fields of `GET <apiBase>/usage` (Bearer API key) — **no portal cookie is
  needed**.
- The redeemed tier applies only after the **first API call of the day**; before that the gateway
  reports the base tier and the card says so.
- If credit was already spent and the redemption switch was later turned off, the card shows an
  orange note (credits are not refunded; the tier drops to base for now).
- The **credit balance** (shared with GPU instances) is only available to a logged-in portal
  session and is not shown; the card provides links instead.
- The portal switch requires a portal session; this plugin never asks for cookies and never
  changes account settings. It only links directly to Token Factory and Credits & usage.

**Refresh and display preferences** (stored in `localStorage`, applied immediately)

| Key | Meaning |
| --- | --- |
| `amd-tokenfactory-status.collapsed` | collapsed state |
| `amd-tokenfactory-status.pos` | card position |
| `amd-tokenfactory-status.pill` | pill items: `{load, usage, switchOn, tier}` (dot and brand are always shown) |
| `amd-tokenfactory-status.refresh` | refresh interval (**10–600 s**, default 10) |

The card's "updated" age uses the **oldest** of fleet / usage / tier timestamps; it turns orange
after 2 minutes and the tooltip lists each one. The client passes `maxAge` to the host route,
which triggers a throttled background refresh (with single-flight coalescing).

### Installation

**Requirements**

- DeepSeek Harness desktop **0.2.x** (developed and verified on 0.2.0-rc.2 Windows; other
  versions/platforms are untested)
- No separate Node install needed (uses the app's bundled runtime)

**Option 1: link install (recommended)**

Use the dsh CLI (same pnpm mechanism as "Plugins → Add plugin → local directory"):

```bash
# Windows
"%LOCALAPPDATA%\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd" \
  plugin --profile desktop add "link:/absolute/path/to/DSH_AMD_TokenFactory_Status"
```

```text
Or from the app UI:
Plugins → Add plugin → Install third-party plugin → Local directory → select this folder
```

This creates a symlink in `profile/node_modules`, adds the dependency and appends the package to
`dsh.profile.bundles`. Client-side changes hot-reload (or press `Ctrl+R`); **host-side changes need
an app restart**.

> **About the bundled `node_modules`**: this repository intentionally commits `node_modules/`
> containing vendored `@deepseek-ai/schemastery` (matching the target dsh version),
> `@deepseek-ai/cosmokit` and `@standard-schema/spec`. With link installs Node resolves bare
> imports against the real path, so the host half fails to load without them. **Do not delete.**

**Option 2: copy install (fallback only)**

```bash
node install.cjs            # copies into ~/.dsh/profiles/desktop/node_modules/dsh-amd-tokenfactory-status
node install.cjs myprofile  # explicit profile
```

Copied folders are not pnpm-managed and may be pruned when other plugins are installed/updated
through the plugin page. Registering the entry through the plugin page or profile patch is also
required, so this is not the recommended path.

### Settings (`amd-tokenfactory-status` namespace)

| Field | Default | Description |
| --- | --- | --- |
| `enabled` | `true` | master switch; when off the card hides and usage polling stays quiet |
| `providers` | `["amd-cloud"]` | provider ids treated as AMD Cloud (card shows only for these) |
| `apiBase` | `https://developer.amd.com.cn/radeon/api/v1` | OpenAI-compatible API base |
| `apiKeyEnv` | `AMD_CLOUD_API_KEY` | credential reference name (same key as the selected model) |
| `loadUrl` | derived from `apiBase` | fleet status endpoint |
| `loadPollMs` | `15000` | fleet poll interval |
| `usagePollMs` | `120000` | usage / tier poll interval |
| `creditsPollMs` | `300000` | fallback credits endpoint poll interval (skipped when the API key already supplies tier fields) |
| `catalogPollMs` | `1800000` | model price catalogue fetch interval |
| `fetchTimeoutMs` | `30000` | upstream request timeout |

### Data sources and privacy

| Purpose | Request |
| --- | --- |
| Fleet load | `GET https://developer.amd.com.cn/radeon/api/tokenfactory/load` (public) |
| Usage and tier | `GET <apiBase>/usage` (Bearer API key) |
| Price catalogue | `GET https://developer.amd.com.cn/radeon/tokenfactory` (public page; parses embedded JSON) |
| Fallback tier | `GET https://developer.amd.com.cn/radeon/api/tokenfactory/credits` (usually requires a portal session; skipped on 401) |

- **No cookies are collected** and no credentials are requested from the user.
- API key resolution order: ① dsh credentials service → ② `refs.<apiKeyEnv>` in
  `$DSH_HOME/.credentials.yaml` → ③ `AMD_CLOUD_API_KEY` environment variable. The key is only sent
  to AMD and never logged.
- Diagnostics only log event names and field names/enums (e.g. `tier`, `switchOn`, `paid`, `rpm`,
  model counts) — never API keys, cookies or other secrets.
- All data requests are made directly by the local dsh host process; no third-party server is
  involved.

### Troubleshooting

Host writes JSONL diagnostics to `$DSH_HOME/amd-tokenfactory-status.log` (default
`~/.dsh/amd-tokenfactory-status.log`, override with `DSH_AMD_STATUS_LOG`). Useful events:
`apply-enter`, `host-loaded`, `settings-schema-only` (normal on 0.2.x), `settings-register-failed`,
`credits-values`, `catalog-loaded {models:N}`.

- **Switch is on in the portal but the card still says base tier?**
  `tf_credits_plan_pro` means "today's redeemed tier is effective". It only becomes true after the
  first API call of the day (which spends 1 credit and switches to 2× for the day).
- **Credit spent, then switch turned off?**
  The card shows the orange note: credits are not refunded and the tier is base again.
- **Why is the credit balance missing?**
  The balance endpoint only accepts a portal login session; API keys cannot read it. The card only
  provides links.
- **Usage shows 0?**
  When no call has been made with the key today, `today.requests = 0`, the card says there are no
  calls yet instead of drawing an empty bar.
- **Prices/tier disappeared after an upstream change?**
  Parsers are tolerant: missing fields hide the section instead of failing. Check `catalogError` /
  `creditsError` in the log, or open an issue.

### Development and tests

```bash
node test/client.cjs   # client bundle slot registration + degradation paths (offline)
node test/host.mjs     # mock cordis ctx + live AMD requests (~30s, needs network)
```

### Uninstall

Remove it from the Plugins page or run:

```bash
dsh plugin --profile desktop remove dsh-amd-tokenfactory-status
```

Then restart the app. If the package name is still listed in `dsh.profile.bundles` of the profile
`package.json`, remove it there too.

### License

MIT (see [LICENSE](./LICENSE)).
