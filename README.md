# Tablet Music Player

> 一款面向 Android 平板与手机打造的插件化跨平台音乐播放器（基于 Expo / React Native），采用 Apple Music 风格的统一流体视觉设计，支持端侧直连音源、本地音频解析、逐字歌词引擎与个性化动态氛围体验。

![Version](https://img.shields.io/badge/version-1.2.11-blue)
![Expo](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo)
![React Native](https://img.shields.io/badge/React%20Native-0.88.2-61dafb?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178c6?logo=typescript)
![Platform](https://img.shields.io/badge/Platform-Android%20Tablet%20%2F%20Phone-3ddc84?logo=android)

---

## 下载安装（最新 APK）

- **最新版 `v1.2.11` APK 直接下载（免登录）**：[TabletMusicPlayer-v1.2.11.apk](https://github.com/zhuqiu717-hub/music-player/releases/download/v1.2.11/TabletMusicPlayer-v1.2.11.apk)
- **GitHub Release 发布页**：[Releases · v1.2.11](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.2.11)
- **历史版本**：[Releases · v1.2.1](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.2.1) · [Releases · v1.2.0](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.2.0) · [Releases · v1.1.1](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.1.1)
- **云端构建历史**：[Build Android Release APK Workflows](https://github.com/zhuqiu717-hub/music-player/actions/workflows/build-android-apk.yml)

> 该安装包同时包含 `arm64-v8a` 与 `armeabi-v7a`，下载后直接在 Android 平板或手机点击即可安装或覆盖升级。

---

## 核心特性

### 1. 多端自适应与沉浸式视觉
- **平板 / 手机双布局自适应**：横屏平板采用大视野沉浸式工作台与侧边栏导航，竖屏手机自动切换紧凑布局。
- **3D 专辑画廊与多视角轮播**：支持圆柱外/内双视角切换、自定义 Hero 推荐卡片管理（`CustomHeroManagerModal`）及全屏流动专辑墙（`AlbumWallMarquee`）。
- **专辑取色与动态背景**：内置纯 JS JPEG 主色提取引擎，实时提取当前专辑封面主色，支持固定色卡、自定义图片背景（可调磨砂度与不透明度）以及**当前专辑模糊延伸背景**（居中不裁切、边缘自然延展）。
- **屏幕边缘音乐氛围灯**：随音乐律动与专辑封面主色动态渲染屏幕边缘光效，支持在设置页开关及线性滑动调节强弱（播放页自动静音关闭以保持专注）。
- **高度可定制主题**：内置四套精选配色（三深一浅），支持用户自定义取色卡、全局字体大小缩放与文本对比度自适应。

### 2. 播放引擎与逐字歌词
- **流畅音频播放**：基于 `expo-audio` 实现后台播放、进度拖拽防抖、音量保持、播完队列循环/单曲循环/随机播放，以及在线直链过期自动刷新续播。
- **高精度逐字歌词引擎**：支持标准 LRC、双语翻译歌词与逐字时间戳（YRC）对齐，使用独立高频订阅更新高亮行，避免整页重渲染。
- **二级缓存与预取**：内存 L1 + 本地存储 L2 双层缓存（含 TTL 与 LRU 淘汰），支持播放队列预取与离线秒开。
- **扩展体验**：内置歌曲评论区弹窗、应用内 MV 播放（支持 WebView 内嵌与异常重试）及播放队列管理。

### 3. 插件化音源与本地曲库
- **统一插件架构（`PluginManager`）**：支持内置插件与自定义插件扩展，具备请求超时控制、并发合并与错误隔离。
- **多音源无缝切换**：支持同时登录多个音乐平台账号（通过端侧扫码授权与本地安全凭据库管理），并在主界面左上角一键切换来源。
- **本地音乐导入**：支持通过系统文件选择器批量导入本地音频，自动解析内嵌标签（标题、歌手、专辑、封面与内嵌歌词）。

---

## 技术栈

| 分类 | 选型 |
| :--- | :--- |
| **框架与运行时** | Expo SDK 58 (`~58.1.5`)、React Native `0.88.2`、React `19.3.0`、Expo Router |
| **语言与状态管理** | TypeScript `6.0.3`、Zustand `5.1`、`@react-native-async-storage/async-storage` |
| **音频与交互** | `expo-audio`、`expo-linear-gradient`、`expo-document-picker`、`react-native-webview` |
| **测试与工程化** | Jest `30` + `ts-jest`、GitHub Actions 云端 Android Release APK 构建 |

---

## 目录结构

```text
tablet-music-player/
├── app/                          # Expo Router 页面路由
│   ├── _layout.tsx               # 根布局与全局初始化
│   ├── (main)/                   # 主标签页（首页、搜索、歌单详情、设置）
│   ├── player.tsx                # 全屏播放页（封面、逐字歌词、控制栏、MV/评论/队列）
│   └── album-wall.tsx            # 全屏流动专辑墙页面
├── src/
│   ├── components/
│   │   ├── common/               # 动态背景、边缘氛围灯、封面、滑动条、转场动效
│   │   ├── layout/               # 响应式外壳、底部迷你播放条
│   │   ├── music/                # 3D 专辑轮播、Hero 卡片、歌单卡、曲目行、本地导入
│   │   ├── player/               # 逐字歌词视图、进度条、评论/MV/队列弹窗
│   │   ├── settings/             # 账号凭据管理、扫码登录、主题与背景取色、插件配置
│   │   └── wall/                 # 专辑墙滚动组件
│   ├── core/
│   │   ├── lyricEngine.ts        # LRC / YRC / 双语歌词解析与对齐引擎
│   │   ├── prefetchCache.ts      # L1/L2 音频与歌词预取缓存
│   │   └── plugin/               # 插件管理器、运行时、直连与本地音源插件
│   ├── services/
│   │   ├── audio/                # AudioService 抽象与 ExpoAudioService 实现
│   │   ├── localImportService.ts # 本地音频批量导入服务
│   │   └── storage/              # 持久化存储封装
│   ├── store/                    # Zustand 状态库（播放、曲库、设置、账号、本地库、专辑墙等）
│   ├── theme/                    # 色板、动效参数、响应式主题 Hook
│   └── utils/                    # JPEG 主色提取、音频标签解析、二维码矩阵等
├── assets/                       # 应用图标、启动图与专辑墙素材（本地测试音频/封面已忽略）
└── .github/workflows/
    └── build-android-apk.yml     # GitHub Actions 自动构建 Android Release APK
```

---

## 快速开始

### 1. 环境准备
- Node.js `>= 20`（推荐 22）
- Android 设备（平板或手机）开启 **USB 调试**，并安装 **Expo Go**（用于开发热重载调试）

### 2. 安装依赖
```bash
npm install
```

### 3. 本地开发调试（USB ADB + Expo Go）
```bash
# 1. 将设备 8081 端口映射到本机 Metro 服务
adb reverse tcp:8081 tcp:8081

# 2. 启动 Expo Metro 开发服务器
npx expo start --go --localhost --port 8081 --clear
```
在设备的 Expo Go 中打开 `exp://127.0.0.1:8081` 即可实时预览与热更新。

### 4. 代码校验与单元测试
```bash
# TypeScript 类型检查
npm run typecheck

# 运行全部 Jest 单元测试
npm test -- --watchAll=false
```

---

## 云端打包 Android APK（GitHub Actions）

本项目已配置 [.github/workflows/build-android-apk.yml](.github/workflows/build-android-apk.yml)，无需在本机配置庞大的 Android SDK / NDK 环境即可自动产出可安装的 Release APK：

1. 推送代码到 `main` 分支（或在 GitHub 仓库的 **Actions** 页面点击 **Build Android Release APK → Run workflow** 手动触发）。
2. 构建完成后，在对应 Workflow Run 页面底部的 **Artifacts** 区域下载 `tablet-music-player-release-apk`。
3. 解压得到 `app-release.apk`（包含 `arm64-v8a` 与 `armeabi-v7a`），通过 ADB 推送或直接拷贝到平板/手机即可安装或覆盖升级：
   ```bash
   adb push app-release.apk /sdcard/Download/TabletMusicPlayer.apk
   ```

> **说明**：仓库已通过 `.gitignore` 排除 `assets/audio/`、`assets/covers/` 及 `release-apk/`，CI 构建时会自动生成极小占位资源确保 Metro 正常打包，不向仓库上传任何受版权保护的媒体文件。

---

## 更新日志

### `v1.2.11` (2026-12-26)
- **Android 原生媒体通知栏与冷启动防白屏 Config Plugin**
  - 新增 Expo Config Plugin `plugins/withAndroidNativeEnhancements.js` 并在 `app.json` 注册，可在每次 `expo prebuild --clean` 时自动注入完整原生代码与资源
  - 自动生成 `MediaNotificationService.kt`、`MediaNotificationActionReceiver.kt`、`MediaNotificationModule.kt`、`MediaNotificationPackage.kt` 与通知栏矢量图标，实现一播放立刻弹出媒体卡片，支持状态栏/锁屏直接暂停、播放、上一首/下一首切歌（基于 `BroadcastReceiver` 规避 Android 12+ 后台限制）
  - 注入纯黑 `AppTheme` / `Theme.App.SplashScreen`（含 Android 12+ `values-v31` 启动图资源），彻底消除冷启动白屏闪烁
  - GitHub Actions 工作流 `.github/workflows/build-android-apk.yml` 补充 `plugins/**` 触发路径

### `v1.2.1` (2026-12-26)
- **Android 媒体通知栏桥接与启动体验优化**
  - 新增 `androidMediaNotification` 桥接模块，支持状态同步节流（稳态 2.5s / 跳变即时同步）与通知栏播放、暂停、上下切歌、拖拽进度事件订阅
  - `playerStore.previous(forcePrevious)` 支持通知栏 / 蓝牙触发上一首时直接切曲，而播放页内播放超 5 秒优先回到曲目开头
  - 启动引导阶段（`useAppBootstrap`）主动触发 Android 13+ 通知权限申请；`ExpoAudioService` 与原生通知模块互斥防双通知栏卡片，并在无自研原生模块时自动回退至 `expo-audio` 锁屏控制
- **深色主题底色与转场防闪白优化**
  - `app.json` 默认 `userInterfaceStyle` 调整为 `dark`
  - 根布局 `Stack` 及 `(main)` 页面显式设置 `contentStyle: { backgroundColor: '#000000' }`，消除页面切换过程中的短暂亮色底闪现

### `v1.2.0` (2026-12-26)
- **后台播放与媒体通知修复**
  - 修复独立打包 APK 误判为 Expo Go 客户端，导致后台播放与状态栏媒体控制卡片失效的问题
  - 新增 Android `POST_NOTIFICATIONS` 权限声明与 Android 13+ 运行时通知权限自动申请
- **歌词引擎与音源解析增强**
  - 歌词解析全面启用 `adaptiveTolerance` 自适应容差，并升级 L2 本地歌词缓存键至 `v2`
  - 网易云音乐歌词新增 `ytlrc` / `yromalrc` 逐字翻译与音译字段回退
  - QQ 音乐 Base64 歌词增加纯 JS UTF-8 解码回退，提升 Hermes 环境兼容性，并补充单元测试（9 套 / 37 项通过）
  - 播放页与滚动歌词无歌词时统一居中展示「闭上眼睛去欣赏吧」，优化横竖屏无歌词布局一致性
- **视觉与交互体验升级**
  - 首页 `LayeredHeroDeck` 重构为 5 张满宽 C 位隆起扇形叠层轮播，接入首屏 10 张、滑动按需追加的懒加载机制
  - `AmbientBackdrop` 升级为超大外扩（184%）双轨异步旋转漂移流体光幕，彻底消除平移/缩放露出的矩形边线
  - 增强 `AmbientEdgeGlow` 四边丝绸羽化氛围光强度与暂停态余晖层次
  - 优化 `ResponsiveShell` 导航栏悬浮视觉样式与布局细节

### `v1.1.1` (2026-12-26)
- 修复队列播完循环、单曲循环切换逻辑与播放状态同步问题
- 优化播放队列弹窗（`QueueModal`）交互与音频服务稳定性
- 补充 `playerStoreLoop` 单元测试（9 套 / 36 项通过）

### `v1.1.0` (2026-12-26)
- 新增全屏流动专辑墙页面（`album-wall` / `AlbumWallMarquee`）与状态管理
- 新增自定义 Hero 推荐卡片管理弹窗（`CustomHeroManagerModal` / `customHeroStore`）
- 优化平板 / 手机多端响应式布局、进度条交互及应用图标与启动图

### `v1.0.0`
- 首个可用版本：支持插件化多音源直连、本地音频导入与标签解析、逐字歌词引擎、专辑取色流体背景、音乐氛围灯与四套自定义配色主题

---

## 声明

本项目仅用于个人学习、技术研究与自用设备体验：
- 不包含任何破解 VIP 或绕过版权限制的功能；
- 所有账号凭据均仅保存在用户本机设备中，不会上传至任何第三方服务器；
- 请尊重音乐版权并遵守相关平台的使用协议。
