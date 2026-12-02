# 事半 macOS（SwiftData）

Open `macos/SemiDone.xcodeproj` in Xcode 15 or later.

本地 macOS 待办，最低系统 macOS 14。主窗口用 SwiftUI，数据用 SwiftData，桌面小组件用 WidgetKit。只保存标题、完成状态和优先级（高 / 中 / 低，默认中）。不与 Windows / Tauri 版同步，也不读取 `native/macos` 的 JSON。

## 打开并运行

1. 安装完整 Xcode（15 或更新）。只装 Command Line Tools 不够：SwiftData 的宏在 Xcode 里。
2. 双击 `macos/SemiDone.xcodeproj`，或在仓库根目录执行 `open macos/SemiDone.xcodeproj`。
3. Scheme 选 **SemiDone**。
4. 给 **SemiDone**、**SemiDoneWidget**、**SemiDoneShared** 三个 target 选同一个开发团队（免费 Apple ID 即可）。三个 target 的 App Group 都是 `group.com.semidone.macos`。
5. Run。主窗口里输入标题后回车或点「添加」。点圆圈切换完成，用右侧菜单改优先级。选中一行后按 Delete，或右键「删除」。

命令行构建（需要先在 Xcode 里配好签名）：

```sh
xcodebuild -project macos/SemiDone.xcodeproj -scheme SemiDone -destination 'platform=macOS' build
```

## 桌面小组件

应用至少成功打开一次后，在桌面空白处打开小组件浏览器，添加「待办」。小组件列出同一份 SwiftData 数据；点圆圈会勾选或取消完成。存储文件在 App Group 容器的 `Library/Application Support/SemiDone.store`。

应用和小组件必须签入同一个 App Group，否则两边看不到同一份列表。
