<p align="center">
  <img src="./public/Logo3D.png" alt="SemiDone 图标" width="112">
</p>

<h1 align="center">SemiDone</h1>

<p align="center">
  适用于 macOS 和 Windows 的轻量桌面待办应用。<br>
  用完整界面管理待办与子任务，用 Zen 模式专注当下，并支持局域网加密同步。
</p>

<p align="center">
  <a href="https://github.com/zzephyrxx/SemiDone/releases/latest"><img alt="最新发布版本" src="https://img.shields.io/github/v/release/zzephyrxx/SemiDone?label=Release"></a>
  <a href="#下载安装"><img alt="支持 macOS 和 Windows" src="https://img.shields.io/badge/Platform-macOS%2015%2B%20%7C%20Windows-475569"></a>
  <a href="./LICENSE"><img alt="AGPL-3.0 许可证" src="https://img.shields.io/badge/License-AGPL--3.0-15803d"></a>
</p>

<p align="center">
  <a href="https://github.com/zzephyrxx/SemiDone/releases/latest"><strong>下载最新版</strong></a>
  · <a href="#功能">功能</a>
  · <a href="#下载安装">下载安装</a>
  · <a href="#从源码运行">从源码运行</a>
</p>

<p align="center">
  <img src="./docs/screenshots/tasks.png" alt="SemiDone 的任务列表，包含今日进度、优先级和到期时间，使用示例待办" width="900">
</p>

## 功能

- **待办与子任务清单** · 支持截止时间、优先级、备注、附件、重复任务与子任务拆解，卡片上即可快捷修改优先级、截止日期及浮窗勾选子任务。
- **局域网双向同步** · 同一局域网下支持 macOS 与 Windows 端到端加密同步待办、子任务与附件；自动发现附近设备，4 位临时码快速配对，提供自动 / 手动两种模式。
- **专注与轻量窗口** · Zen 模式只展示未完成待办，可自由调整字号、配色与透明度；平时可将窗口折叠为迷你条或悬浮球，并支持置顶与关闭到托盘。
- **双语、字体与视觉** · 支持中英双语实时切换，内置离线字体可按中文 / 英文 / 数字自由搭配，提供明暗主题与液态玻璃效果。
- **回顾与本地数据** · 按周或月查看日历与使用统计，一键导出工作报告；无需注册，数据保存在本机。

| Zen 模式 | 任务日历 |
| --- | --- |
| <img src="./docs/screenshots/zen.png" alt="Zen 模式中的未完成示例待办" width="420"> | <img src="./docs/screenshots/calendar.png" alt="月历中的示例任务完成记录" width="420"> |

截图来自网页版，使用示例数据。

## 下载安装

| 平台 | 系统要求 | 8.0.0 安装包 |
| --- | --- | --- |
| macOS（Apple 芯片） | macOS 15 及以上（arm64） | [下载 DMG](https://github.com/zzephyrxx/SemiDone/releases/download/SemiDone-v8.0.0/SemiDone_8.0.0_aarch64.dmg) · [SHA-256 校验文件](https://github.com/zzephyrxx/SemiDone/releases/download/SemiDone-v8.0.0/SemiDone_8.0.0_aarch64.dmg.sha256) |
| macOS（Intel 芯片） | macOS 15 及以上（x64） | [下载 DMG](https://github.com/zzephyrxx/SemiDone/releases/download/SemiDone-v8.0.0/SemiDone_8.0.0_x64.dmg) · [SHA-256 校验文件](https://github.com/zzephyrxx/SemiDone/releases/download/SemiDone-v8.0.0/SemiDone_8.0.0_x64.dmg.sha256) |
| Windows | Windows 10 或 11，x64，依赖 WebView2 | [下载 EXE](https://github.com/zzephyrxx/SemiDone/releases/download/SemiDone-v8.0.0/SemiDone_8.0.0_x64-setup.exe) |

- **macOS**：打开 DMG 后将 `SemiDone.app` 拖入「应用程序」。安装包尚未经过 Apple 公证，首次打开时可能被 Gatekeeper 拦截；在 macOS 15+ 使用局域网同步时，如系统提示请允许「本地网络」访问权限。
- **Windows**：运行 EXE 按提示完成安装。

## 从源码运行

桌面版使用 Tauri 2、React、TypeScript 和 Rust。请先安装 Node.js 22、Rust stable，以及 [Tauri 对应平台的系统依赖](https://v2.tauri.app/start/prerequisites/)。

```bash
git clone https://github.com/zzephyrxx/SemiDone.git
cd SemiDone
npm ci
npm run dev
```

运行 `npm run check` 和 `npm test` 进行检查。macOS 打包可使用 `npm run build:mac`（Apple 芯片）、`npm run build:mac:intel`（Intel）或 `npm run build:mac:all`（双架构），Windows 使用 `npm run build:tauri` 打包。更多平台细节见 [macOS 开发说明](./MACOS.md)。

## 反馈与贡献

欢迎通过 [GitHub Issues](https://github.com/zzephyrxx/SemiDone/issues) 报告问题或提出建议。报告问题时请注明系统、应用版本和复现步骤。也欢迎提交 Pull Request。

## 许可证

[GNU Affero General Public License v3.0](./LICENSE)
