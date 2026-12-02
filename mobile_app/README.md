# Quant Bias Cockpit — Android Companion App (`mobile_app/`)

面向 **Quant Bias Engine** 的暗黑机构级移动端量化交易伴侣应用，严格按照 [`docs/MOBILE_APP_SPEC.md`](../docs/MOBILE_APP_SPEC.md) 实现。

## 核心特性

- **视觉体系（Obsidian Terminal × Linear Craft）**：OLED 纯暗画布 `#090C10`、卡片 `#11161F`、玻璃态浮层与 `JetBrains Mono` 等宽数字（`tabular-nums` 零抖动）。
- **Tab 1 · 持仓总览 (`Portfolio`)**：实时总净值、已实现/未实现盈亏、组合层数分段暴露条、V24a 回撤状态胶囊（`Full Speed 1.0x` / `DD Throttled 0.6x`）、单笔持仓可视化风险标尺（`[SL] <-- [Entry] --> [Current] --> [BE]`）、**滑动确认市价平仓（Slide-to-Confirm）**与最近 20 笔历史成交抽屉。
- **Tab 2 · 策略控盘 (`Control Matrix`)**：全局总层数步进器（`1.0 ~ 10.0 层`）、6 标的 4 态方向切换（`LONG | NEUTRAL | SHORT | 🤖 AUTO`）、2 态引擎切换（`SWING` / `SCALP`）、可折叠风控抽屉（`initial/add/max_layers`、`manual_sl`、`note`）及触觉反馈。
- **Tab 3 · AI 雷达 (`Wave Radar & DeepSeek Copilot`)**：DeepSeek 只读多周期研报一键刷新 + Markdown 渲染、1D 对数波浪 `A→B→C` 拐点、失效位告警横幅与目标阶梯（`T1 1.0x / T2 1.272x / T3 1.618x`）现价定位。
- **Tab 4 · 警报设置 (`Alerts & Settings`)**：内置 Android 原生 **`AndroidKeyStore` (AES-256-GCM)** 加密存储（`SecureCredentialsPlugin.java`）、零硬编码凭据、节点实时延迟探测（`Online · XXms`）、价格警报规则管理与 `alerts.json` 一键导出。

## 技术栈与开源协议合规

- **技术栈**：React 18 + Vite 5 + Tailwind CSS 3 + Capacitor 6（Android 原生 `CapacitorHttp` 绕过 WebView CORS）。
- **协议红线**：全部生产与开发依赖均为 `MIT / Apache-2.0 / BSD / ISC / 0BSD`，内置审计命令：
  ```bash
  npm run audit:licenses
  ```

## 本地开发与构建 APK

```bash
cd mobile_app
npm install

# 1. 本地浏览器预览（自动代理本机 :18080 与 :18081）
npm run dev

# 2. 生产构建并同步到 Android 原生工程
npm run cap:sync

# 3. 编译 Android APK（需安装 JDK 17 与 Android SDK）
cd android
./gradlew assembleDebug
# 输出路径: android/app/build/outputs/apk/debug/app-debug.apk
```

同时已附带 GitHub Actions 工作流 [`.github/workflows/build-apk.yml`](../.github/workflows/build-apk.yml)，PR 或推送到 `main` 时会自动执行协议审计并打包产出 `.apk` Artifact。

## 4 大界面预览截图

| 1. 持仓总览 (`Portfolio`) | 2. 策略控盘 (`Control`) | 3. AI 雷达 (`AI & Wave`) | 4. 警报设置 (`Alerts`) |
| :---: | :---: | :---: | :---: |
| ![Portfolio](docs/screenshots/01-portfolio.png) | ![Control](docs/screenshots/02-control.png) | ![Radar](docs/screenshots/03-radar.png) | ![Alerts](docs/screenshots/04-alerts.png) |
