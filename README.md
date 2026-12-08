<p align="center">
  <img src="./public/Logo3D.png" alt="SemiDone 图标" width="112">
</p>

<h1 align="center">SemiDone</h1>

<p align="center">
  <strong>简体中文</strong> · <a href="./README_EN.md">English</a>
</p>

<p align="center">
  适用于 macOS 和 Windows 的轻量桌面待办应用。<br>
  用完整界面管理待办与子任务，用 Zen 模式专注当下，并支持局域网端到端加密同步。
</p>

<p align="center">
  <a href="https://github.com/zzephyrxx/SemiDone/releases/latest"><img alt="最新发布版本" src="https://img.shields.io/github/v/release/zzephyrxx/SemiDone?label=Release"></a>
  <a href="https://github.com/zzephyrxx/SemiDone/stargazers"><img alt="GitHub Stars" src="https://img.shields.io/github/stars/zzephyrxx/SemiDone?style=flat&color=eab308&label=Stars"></a>
  <a href="#下载安装"><img alt="支持 macOS 和 Windows" src="https://img.shields.io/badge/Platform-macOS%2015%2B%20%7C%20Windows-475569"></a>
  <a href="./LICENSE"><img alt="AGPL-3.0 许可证" src="https://img.shields.io/badge/License-AGPL--3.0-15803d"></a>
</p>

<p align="center">
  <a href="https://github.com/zzephyrxx/SemiDone/releases/latest"><strong>下载最新版</strong></a>
  · <a href="#界面预览">界面预览</a>
  · <a href="#核心功能">核心功能</a>
  · <a href="#下载安装">下载安装</a>
  · <a href="#从源码运行">从源码运行</a>
  · <a href="#支持作者">支持作者</a>
</p>

## 界面预览

<table>
  <tr>
    <td align="center"><strong>待办列表</strong></td>
    <td align="center"><strong>Zen 专注模式</strong></td>
    <td align="center"><strong>任务日历</strong></td>
    <td align="center"><strong>局域网同步</strong></td>
  </tr>
  <tr>
    <td align="center"><img src="./docs/screenshots/tasks.png" alt="SemiDone 待办主列表，展示今日进度、优先级、子任务进度条与同步入口" width="210"></td>
    <td align="center"><img src="./docs/screenshots/zen.png" alt="SemiDone Zen 专注模式，展示未完成待办与子任务浮窗快捷勾选" width="210"></td>
    <td align="center"><img src="./docs/screenshots/calendar.png" alt="SemiDone 任务日历月视图，按完成日期展示每日任务密度" width="210"></td>
    <td align="center"><img src="./docs/screenshots/sync.png" alt="SemiDone 局域网双向加密同步配置界面" width="210"></td>
  </tr>
</table>

<p align="center"><sub>截图按 410×730 常用桌面窄窗尺寸截取，使用示例数据，点击图片可查看高清原图。</sub></p>

## 核心功能

- **待办与子任务清单** · 支持优先级、精确到分钟的截止时间与逾期提醒、备注、粘贴/拖拽附件、重复任务与子任务拆解（支持拖拽排序与进度展示）；首页卡片上即可直接点击修改优先级、截止日期，并浮窗快速勾选子任务。
- **局域网双向加密同步** · 同一局域网下支持 macOS 与 Windows 端到端加密同步待办、子任务与附件；自动发现附近设备，4 位临时码快速配对，提供自动 / 手动两种模式，首页概览右下角即可查看状态或一键同步。
- **Zen 模式与轻量窗口** · Zen 模式只展示未完成待办并支持子任务浮窗勾选，可自由调整字号、配色与透明度；平时可将窗口折叠为迷你条或悬浮球，并支持置顶、关闭到托盘与柔和过渡动效。
- **中英双语、离线字体与视觉** · 支持跟随系统 / 简体中文 / English 实时切换；内置霞鹜文楷 Lite、Inter、Lora、JetBrains Mono 离线字体，可按中文 / 英文 / 数字独立搭配；提供明暗双主题、自定义主题色与「标准 / 极致」两档液态玻璃效果。
- **日历回顾与本地数据** · 按周或月查看任务完成日历与使用时长统计，一键导出工作报告；无需注册，数据保存在本机并支持自定义与迁移数据目录。完整变更记录见 [更新日志](./docs/更新日志.md)。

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

## 支持作者

SemiDone 是一款免费开源的个人项目。如果它帮你更专注地完成了手头的事，欢迎点一颗 **Star** 支持一下，或者请作者喝杯咖啡，感谢你的鼓励！

<p align="center">
  <img src="./public/wxzs.png" alt="微信赞赏码" width="180"><br>
  <sub>微信扫码赞赏</sub>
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

## 反馈与贡献

欢迎通过 [GitHub Issues](https://github.com/zzephyrxx/SemiDone/issues) 报告问题或提出建议。报告问题时请注明系统、应用版本和复现步骤。也欢迎提交 Pull Request。

## 许可证

[GNU Affero General Public License v3.0](./LICENSE)
