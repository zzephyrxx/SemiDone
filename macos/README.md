# 事半 macOS（SwiftData）

Open `macos/SemiDone.xcodeproj` in Xcode 15 or later.

本地 macOS 待办，最低系统 macOS 14。主窗口用 SwiftUI，数据用 SwiftData，桌面小组件用 WidgetKit。只保存标题、完成状态和优先级（高 / 中 / 低，默认中）。不与 Windows / Tauri 版同步，也不读取 `native/macos` 的 JSON。

## 打开并运行

1. 安装完整 Xcode（15 或更新）。只装 Command Line Tools 不够：SwiftData 的宏在 Xcode 里。
2. 双击 `macos/SemiDone.xcodeproj`，或在仓库根目录执行 `open macos/SemiDone.xcodeproj`。
3. Scheme 选 **SemiDone**。
4. 给 **SemiDone**、**SemiDoneWidget**、**SemiDoneShared** 三个 target 选同一个开发团队。
5. Run。主窗口里输入标题后回车或点「添加」。点圆圈切换完成，用右侧菜单改优先级。选中一行后按 Delete，或右键「删除」。

命令行构建（需要先在 Xcode 里配好签名）：

```sh
xcodebuild -project macos/SemiDone.xcodeproj -scheme SemiDone -destination 'platform=macOS' build
```

## 桌面小组件

应用至少成功打开一次后，在桌面空白处打开小组件浏览器，添加「待办」。

待办存在当前进程的沙盒容器里。开发描述文件里没有 App Group 时，系统不允许在 Group Containers 中创建 SwiftData 文件，所以主窗口和小组件各自一份列表。描述文件授予 `group.com.semidone.macos` 之后，才能改成两边共用。
