<p align="center">
  <img src="./public/Logo3D.png" alt="SemiDone Logo" width="112">
</p>

<h1 align="center">SemiDone</h1>

<p align="center">
  <a href="./README.md">简体中文</a> · <strong>English</strong>
</p>

<p align="center">
  A lightweight desktop to-do app for macOS and Windows.<br>
  Manage tasks and subtasks in a calm workspace, focus in Zen Mode, and sync across devices over your LAN with end-to-end encryption.
</p>

<p align="center">
  <a href="https://github.com/zzephyrxx/SemiDone/releases/latest"><img alt="Latest Release" src="https://img.shields.io/github/v/release/zzephyrxx/SemiDone?label=Release"></a>
  <a href="https://github.com/zzephyrxx/SemiDone/stargazers"><img alt="GitHub Stars" src="https://img.shields.io/github/stars/zzephyrxx/SemiDone?style=flat&color=eab308&label=Stars"></a>
  <a href="#download--install"><img alt="Supports macOS and Windows" src="https://img.shields.io/badge/Platform-macOS%2015%2B%20%7C%20Windows-475569"></a>
  <a href="./LICENSE"><img alt="AGPL-3.0 License" src="https://img.shields.io/badge/License-AGPL--3.0-15803d"></a>
</p>

<p align="center">
  <a href="https://github.com/zzephyrxx/SemiDone/releases/latest"><strong>Download Latest</strong></a>
  · <a href="#preview">Preview</a>
  · <a href="#features">Features</a>
  · <a href="#download--install">Download &amp; Install</a>
  · <a href="#run-from-source">Run from Source</a>
  · <a href="#support-the-author">Support the Author</a>
</p>

## Preview

<table>
  <tr>
    <td align="center"><strong>Task List</strong></td>
    <td align="center"><strong>Zen Mode</strong></td>
    <td align="center"><strong>Task Calendar</strong></td>
    <td align="center"><strong>LAN Sync</strong></td>
  </tr>
  <tr>
    <td align="center"><img src="./docs/screenshots/tasks.png" alt="SemiDone main task list showing today's progress, priorities, subtask pills, and sync entry" width="210"></td>
    <td align="center"><img src="./docs/screenshots/zen.png" alt="SemiDone Zen Mode showing pending tasks with an interactive subtask popover" width="210"></td>
    <td align="center"><img src="./docs/screenshots/calendar.png" alt="SemiDone monthly task calendar highlighting daily completion counts" width="210"></td>
    <td align="center"><img src="./docs/screenshots/sync.png" alt="SemiDone encrypted LAN bidirectional sync settings dialog" width="210"></td>
  </tr>
</table>

<p align="center"><sub>Captured at the typical 410×730 narrow desktop window size using sample data. Click any screenshot to view full resolution.</sub></p>

## Features

- **Tasks & Subtasks** · Manage priorities, minute-accurate due dates and overdue indicators, notes, pasted/dragged attachments, recurring rules, and subtasks (with drag-and-drop ordering and progress tracking). Edit priority, due date, and check off subtasks via popovers right from task cards.
- **Encrypted LAN Bidirectional Sync** · Sync tasks, subtasks, and attachments end-to-end encrypted between macOS and Windows on the same local network. Features automatic nearby device discovery, 4-digit temporary PIN pairing, auto/manual sync modes, and a quick sync button in the home overview card.
- **Zen Mode & Lightweight Window Modes** · Zen Mode surfaces only unfinished tasks with a quick subtask popover and customizable font size, colors, and opacity. Collapse the main window into a mini bar or floating ball, with always-on-top pinning, close-to-tray, and smooth transitions.
- **Bilingual UI, Offline Fonts & Visuals** · Switch live between System, Simplified Chinese, and English. Ships with bundled offline fonts (LXGW WenKai Lite, Inter, Lora, JetBrains Mono) configurable separately for CJK, Latin, and numbers, alongside Light/Dark themes, custom accent colors, and two-tier Liquid Glass presets.
- **Calendar Review & Local-First Data** · Review weekly and monthly completion calendars and usage statistics, and export work reports in one click. No account required—all data stays local with support for custom data directories and migration. See the [Changelog](./docs/更新日志.md) for full release notes.

## Download & Install

| Platform | Requirements | 8.0.0 Package |
| --- | --- | --- |
| macOS (Apple Silicon) | macOS 15+ (arm64) | [Download DMG](https://github.com/zzephyrxx/SemiDone/releases/download/SemiDone-v8.0.0/SemiDone_8.0.0_aarch64.dmg) · [SHA-256](https://github.com/zzephyrxx/SemiDone/releases/download/SemiDone-v8.0.0/SemiDone_8.0.0_aarch64.dmg.sha256) |
| macOS (Intel) | macOS 15+ (x64) | [Download DMG](https://github.com/zzephyrxx/SemiDone/releases/download/SemiDone-v8.0.0/SemiDone_8.0.0_x64.dmg) · [SHA-256](https://github.com/zzephyrxx/SemiDone/releases/download/SemiDone-v8.0.0/SemiDone_8.0.0_x64.dmg.sha256) |
| Windows | Windows 10 or 11 (x64, WebView2) | [Download EXE](https://github.com/zzephyrxx/SemiDone/releases/download/SemiDone-v8.0.0/SemiDone_8.0.0_x64-setup.exe) |

- **macOS**: Open the DMG and drag `SemiDone.app` into **Applications**. The installer is not yet notarized by Apple, so Gatekeeper may prompt on first launch. When using LAN Sync on macOS 15+, grant **Local Network** permission if prompted.
- **Windows**: Run the EXE installer and follow the setup wizard.

## Run from Source

SemiDone is built with Tauri 2, React, TypeScript, and Rust. Install Node.js 22, Rust stable, and the [Tauri system prerequisites](https://v2.tauri.app/start/prerequisites/) for your platform.

```bash
git clone https://github.com/zzephyrxx/SemiDone.git
cd SemiDone
npm ci
npm run dev
```

Run `npm run check` and `npm test` to verify types and tests. Package macOS builds with `npm run build:mac` (Apple Silicon), `npm run build:mac:intel` (Intel), or `npm run build:mac:all` (both architectures), and Windows builds with `npm run build:tauri`. See [MACOS.md](./MACOS.md) for platform details.

## Support the Author

SemiDone is a free, open-source indie project. If it helps you stay calm and get things done, giving the repo a **Star** means a lot—or feel free to buy the author a coffee via WeChat!

<p align="center">
  <img src="./public/wxzs.png" alt="WeChat Tip QR Code" width="180"><br>
  <sub>Scan with WeChat to tip the author</sub>
</p>

## Star History

<p align="center">
  <a href="https://www.star-history.com/#zzephyrxx/SemiDone&Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=zzephyrxx/SemiDone&type=Date&theme=dark" />
      <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=zzephyrxx/SemiDone&type=Date" />
      <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=zzephyrxx/SemiDone&type=Date" />
    </picture>
  </a>
</p>

## Feedback & Contributing

Feel free to open a [GitHub Issue](https://github.com/zzephyrxx/SemiDone/issues) to report bugs or suggest features—please include your OS, app version, and reproduction steps. Pull requests are welcome too.

## License

[GNU Affero General Public License v3.0](./LICENSE)
