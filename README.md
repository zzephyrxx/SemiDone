<p align="center">
  <img src="./public/Logo3D.png" alt="事半·SemiDone 图标" width="112">
</p>

<h1 align="center">事半·SemiDone</h1>

<p align="center">
  适用于 macOS 和 Windows 的桌面待办应用。<br>
  用完整界面管理任务，用 Zen 模式专注手头的待办。
</p>

<p align="center">
  <a href="https://github.com/zzephyrxx/SemiDone/releases/latest"><img alt="最新发布版本" src="https://img.shields.io/github/v/release/zzephyrxx/SemiDone?label=Release"></a>
  <a href="#下载安装"><img alt="支持 macOS 和 Windows" src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-475569"></a>
  <a href="./LICENSE"><img alt="AGPL-3.0 许可证" src="https://img.shields.io/badge/License-AGPL--3.0-15803d"></a>
</p>

<p align="center">
  <a href="https://github.com/zzephyrxx/SemiDone/releases/latest"><strong>下载最新版</strong></a>
  · <a href="#功能">功能</a>
  · <a href="#从源码运行">从源码运行</a>
</p>

<p align="center">
  <img src="./docs/screenshots/tasks.png" alt="事半的任务列表，包含今日进度、优先级和到期时间，使用示例待办" width="900">
</p>

## 功能

- **管理待办** · 添加截止时间、优先级、备注和附件，设置重复任务，用搜索和筛选找到要处理的事项。
- **专注当前任务** · Zen 模式只展示未完成待办，可调整字号、配色和透明度。平时也可将窗口折叠为迷你条或悬浮球。
- **回顾完成情况** · 按周或月查看已完成任务，在统计页回顾使用情况。
- **数据保存在本机** · 无需注册，待办、附件和设置保存在本机，可从设置导出数据。

| Zen 模式 | 任务日历 |
| --- | --- |
| <img src="./docs/screenshots/zen.png" alt="Zen 模式中的未完成示例待办" width="420"> | <img src="./docs/screenshots/calendar.png" alt="月历中的示例任务完成记录" width="420"> |

截图来自网页版，使用示例数据。

## 下载安装

| 平台 | 系统要求 | 7.0.0 安装包 |
| --- | --- | --- |
| macOS | macOS 26 及以上，Apple 芯片 | [下载 DMG](https://github.com/zzephyrxx/SemiDone/releases/download/SemiDone-v7.0.0/SemiDone_7.0.0_aarch64.dmg) · [SHA-256 校验文件](https://github.com/zzephyrxx/SemiDone/releases/download/SemiDone-v7.0.0/SemiDone_7.0.0_aarch64.dmg.sha256) |
| Windows | Windows 10 或 11，x64，依赖 WebView2 | [下载 EXE](https://github.com/zzephyrxx/SemiDone/releases/download/SemiDone-v7.0.0/SemiDone_7.0.0_x64-setup.exe) |

在 macOS 上打开 DMG，将应用拖入「应用程序」。该安装包尚未经过 Apple 公证，首次打开时可能被 Gatekeeper 拦截。在 Windows 上运行 EXE，按提示完成安装。

## 从源码运行

桌面版使用 Tauri 2、React、TypeScript 和 Rust。请先安装 Node.js 22、Rust stable，以及 [Tauri 对应平台的系统依赖](https://v2.tauri.app/start/prerequisites/)。

```bash
git clone https://github.com/zzephyrxx/SemiDone.git
cd SemiDone
npm ci
npm run dev
```

运行 `npm run check` 和 `npm test` 进行检查。macOS 使用 `npm run build:mac` 打包，Windows 使用 `npm run build:tauri` 打包。更多平台细节见 [macOS 开发说明](./MACOS.md)。

## 下一步计划

- **多语言支持** · 让应用界面支持多种语言。

## 反馈与贡献

欢迎通过 [GitHub Issues](https://github.com/zzephyrxx/SemiDone/issues) 报告问题或提出建议。报告问题时请注明系统、应用版本和复现步骤。也欢迎提交 Pull Request。

## 许可证

[GNU Affero General Public License v3.0](./LICENSE)
