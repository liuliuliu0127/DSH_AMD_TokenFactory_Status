# dsh-amd-tokenfactory-status — workspace

**中文** ｜ [English](#english)

本仓库的目标产物是 **[`dsh-amd-tokenfactory-status/`](./dsh-amd-tokenfactory-status)** —— 一个 DeepSeek Harness
（dsh 0.2.x）插件：当会话选用 AMD Radeon TokenFactory 模型时，在右下角显示模型繁忙度、每日用量、
Token Factory 积分兑换档位与模型价格。

- 插件说明、安装步骤、配置项、隐私说明、常见问题：**[dsh-amd-tokenfactory-status/README.md](./dsh-amd-tokenfactory-status/README.md)**（中英双语）
- License：**[dsh-amd-tokenfactory-status/LICENSE](./dsh-amd-tokenfactory-status/LICENSE)**（MIT）

仓库顶层的 `research/` 是开发过程中的探测脚本、页面快照与工作笔记（`probe*`、`dev/`、
`tools/`、`*.html`、`*.json`、`HANDOFF.md`、`PLAN-*.md`），**安装插件不需要它们**，
它们被 `.gitignore` 排除、不在发布历史里（仅保留在作者本地）。

## 快速安装

```bash
# 使用 dsh 自带 CLI（Windows 默认路径示例；指向本仓库中的插件目录）
"%LOCALAPPDATA%\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd" \
  plugin --profile desktop add "link:/absolute/path/to/repo/dsh-amd-tokenfactory-status"
```

或：插件页 → 添加插件 → 安装第三方插件 → 本地目录 → 选择 `dsh-amd-tokenfactory-status/`。
安装后需**重启应用**让宿主半生效。详见插件 README。

## 发布说明

发布历史只包含插件目录 `dsh-amd-tokenfactory-status/`、根 `README.md` 与 `LICENSE`；
调研材料在 `research/`（已被 `.gitignore` 忽略）不在版本库内。

---

## English

The deliverable of this workspace is **[`dsh-amd-tokenfactory-status/`](./dsh-amd-tokenfactory-status)** — a
plugin for DeepSeek Harness (dsh 0.2.x) that overlays a card with AMD Radeon TokenFactory model load,
daily usage, Token Factory credit tier and per-model prices.

- Plugin documentation, installation, configuration, privacy notes and FAQ:
  **[dsh-amd-tokenfactory-status/README.md](./dsh-amd-tokenfactory-status/README.md)** (bilingual)
- License: **[dsh-amd-tokenfactory-status/LICENSE](./dsh-amd-tokenfactory-status/LICENSE)** (MIT)

Other top-level files (`probe*`, `dev/`, `tools/`, `*.html`, `*.json`, `HANDOFF.md`, `PLAN-*.md`)
are research scripts, page snapshots and working notes. **They are not needed to install the
plugin** and contain example paths from the author's machine.

### Quick install

```bash
"%LOCALAPPDATA%\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd" \
  plugin --profile desktop add "link:/absolute/path/to/repo/dsh-amd-tokenfactory-status"
```

Or: Plugins → Add plugin → Install third-party plugin → Local directory → select
`dsh-amd-tokenfactory-status/`. Restart the app afterwards so the host half loads.

### Publishing note

The published history contains only the plugin directory `dsh-amd-tokenfactory-status/`, the root
`README.md` and `LICENSE`. Research material lives in `research/` (ignored by `.gitignore`
and absent from the repository).
