# Tablet Music Player

> 一款面向 Android 平板与手机打造的插件化跨平台音乐播放器（基于 Expo / React Native），采用 Apple Music 风格的统一流体视觉设计，支持端侧直连音源、本地音频解析、逐字歌词引擎与个性化动态氛围体验。

![Version](https://img.shields.io/badge/version-1.3.7-blue)
![Expo](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo)
![React Native](https://img.shields.io/badge/React%20Native-0.88.2-61dafb?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178c6?logo=typescript)
![Platform](https://img.shields.io/badge/Platform-Android%20Tablet%20%2F%20Phone-3ddc84?logo=android)

---

## 下载安装（最新 APK）

- **最新版 `v1.3.7` APK 直接下载（免登录）**：[TabletMusicPlayer-v1.3.7.apk](https://github.com/zhuqiu717-hub/music-player/releases/download/v1.3.7/TabletMusicPlayer-v1.3.7.apk)
- **GitHub Release 发布页**：[Releases · v1.3.7](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.3.7)
- **历史版本**：[Releases · v1.3.6.1](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.3.6.1) · [Releases · v1.3.6](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.3.6) · [Releases · v1.3.5](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.3.5) · [Releases · v1.3.4](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.3.4) · [Releases · v1.3.3](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.3.3) · [Releases · v1.3.2](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.3.2) · [Releases · v1.3.1](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.3.1) · [Releases · v1.3.0](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.3.0) · [Releases · v1.2.22](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.2.22) · [Releases · v1.2.21](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.2.21) · [Releases · v1.2.2](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.2.2) · [Releases · v1.2.11](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.2.11) · [Releases · v1.2.1](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.2.1) · [Releases · v1.2.0](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.2.0) · [Releases · v1.1.1](https://github.com/zhuqiu717-hub/music-player/releases/tag/v1.1.1)
- **云端构建历史**：[Build Android Release APK Workflows](https://github.com/zhuqiu717-hub/music-player/actions/workflows/build-android-apk.yml)

> 该安装包同时包含 `arm64-v8a` 与 `armeabi-v7a`，下载后直接在 Android 平板或手机点击即可安装或覆盖升级。

---

## 使用说明书

欢迎使用 **Tablet Music Player** —— 一款面向 Android 平板与手机打造的沉浸式无边框音乐播放器。软件支持 **QQ 音乐 / 网易云音乐 / 酷狗音乐端侧直连** 与 **本地曲库导入**，自动适配平板横竖屏与手机屏幕，内置 3D 专辑滚动画廊、动态专辑墙、多语种歌词翻译与系统级通知栏控制。

### 一、快速上手

#### 1. 登录音乐账号（端侧直连，无需自建服务器）
1. 进入左侧悬浮导航栏（手机端为底部悬浮导航栏）的 **「插件与设置」** 页面。
2. 在 **「多平台账号仓」** 中选择（均支持端侧直连与本地加密存储）：
   - **QQ 音乐（端侧直连）**：点击扫码登录，使用手机 QQ 音乐 App 扫码确认即可同步「我喜欢」、自建歌单、收藏歌单与每日推荐 30 首。
   - **网易云音乐（端侧直连）**：支持扫码登录或凭据导入，同步个人歌单、红心喜欢、评论区与多语种歌词。
   - **酷狗音乐（端侧直连）**：支持扫码登录，同步个人歌单与「我喜欢」、每日推荐 30 首、搜索、直链、歌词与评论区。
3. 登录完成后返回首页 **「我的音乐」**，下拉页面即可刷新同步最新歌单。
4. **多平台切换**：当同时登录了多个平台时，首页左上角会自动出现 **「QQ 音乐 / 网易云音乐 / 酷狗音乐」** 切换标签，随时一键切换曲库视图。

#### 2. 导入本地音乐
1. 点击首页右上角 **`···`（更多功能）→「导入本地音乐」**，或在自定义分组管理弹窗中选择本地导入。
2. 选取设备中的音频文件（支持常见音频格式与内嵌/同名歌词），导入后即可在「本地曲库」歌单或自定义分组中离线播放。

### 二、首页「我的音乐」

#### 1. 顶部专辑焦点画廊（支持「喜欢」+ 最多 12 个自定义分组）
- **分组切换**：在画廊上方横向选项卡中，可在 **「喜欢」** 与多个自定义分组之间自由切换（顶部直展前 2 个，超出部分自动收纳至溢出菜单，保持界面清爽）；点击最右侧 **`+`** 按钮最多可新建 **12 个**自定义分组，每个分组最多可容纳 **300 条**曲目或专辑。
- **管理自定义分组**：切换到任意自定义分组后，点击右上角 **「添加/管理」**：
  - 支持直接修改分组名称或删除分组（至少保留 1 个）；
  - 可从已同步歌单中按 **整张专辑 / 单曲 / 整个歌单** 批量添加（整单加入时保留各自独立专辑封面，不再合并成单封面），也可跨音源实时搜索任意歌曲或专辑加入；
  - 支持置顶、调整顺序、移除单条或清空分组。
- **手势交互**：
  - **左右滑动**：原生高帧率 5 张满宽叠层画廊，默认贴左展示前 5 张并居中突出 C 位；继续向右滑动会自动按 **每批 10 张** 无上限懒加载全部曲目，封面与下方歌名 1:1 同步滚动。
  - **单击封面 / 歌名**：立即播放当前歌曲或整张专辑，并进入全屏播放页。
  - **双击任意封面**：取消起播，将该专辑封面弹性放大到眼前精赏，并可点击 **「立即播放」** 或 **「收起」**。
  - **「专辑滚动浏览 →」**：一键进入该分组的全屏 3D 专辑滚动画廊。

#### 2. 「正在播放」焦点舞台
- 实时显示当前曲目的呼吸封面、歌名、歌手与 3 行同步滚动歌词（无歌词或纯音乐统一提示 **「闭上眼睛去欣赏吧」**）。
- 点击卡片任意区域直接展开全屏沉浸播放页。

#### 3. 「我喜欢」、最近播放、发现电台与歌单区
- **发现与电台滑卡（`Daily Swipe`）**：首页新增探索入口（`HomeDiscoveryStrip`），点击进入全屏沉浸式电台滑卡页，支持多平台分类电台、卡片左右滑动切歌、实时滚动歌词、屏幕常亮、**真实红心双向同步（「我喜欢」）** 以及一键加入自定义分组。
- **智能推荐反馈**：在推荐与刷歌中支持记录 **「不喜欢」**、快速跳过自动降权与喜欢种子，本地持久化（上限 500 首）并自动过滤、重排后续推荐流。
- **最近播放**：首页新增最近播放记录区，本地持久化保存最近听过的 **50 首**曲目，支持随时重播、单条移除与清空。
- **我喜欢**：始终平铺展示在首页，方便一键进入主曲库。
- **自建歌单 / 收藏歌单**：采用无边框悬浮收纳展示，点击任意歌单进入详情页；歌单内支持按 **默认 / 歌名 / 歌手** 中文自然排序与升降序切换，以及按 **歌名 / 歌手 / 专辑关键词或序号（如 `52` / `#52`）** 快速定位跳转。

### 三、3D 专辑滚动页与歌单浏览

点击任意歌单或首页「专辑滚动浏览 →」即可进入歌单页，支持两种浏览模式：
- **3D 专辑滚动模式（Cover Flow）**：
  - **双视角切换**：点击顶部切换按钮可在 **「圆柱外」**（外凸环绕）与 **「圆柱内」**（内凹包裹）两种立体视角之间切换。
  - **按需懒加载**：首屏先加载 10 张封面，滑动至末尾附近自动追加下 10 张，上千首大歌单也能保持流畅。
  - **点击交互**：点击两侧封面平滑滚至居中；点击居中封面即刻起播。
- **列表模式**：点击右上角切换图标，可在 3D 画廊与高效列表视图间自由切换，支持一键「播放全部」或将单曲加入播放队列。

### 四、全屏动态专辑墙

通过首页右上角 **网格图标** 或 **`···` →「动态专辑墙」** 进入：
- **反向视差滚动**：内置 51 张精选高清专辑封面，相邻行自动以相反方向无缝循环滚动；支持切换平铺视角与微倾视角、暂停/继续滚动与速度调节。
- **导入自己的歌单**：点击顶部 **「导入歌单」**，可勾选任意已同步的 QQ / 网易云 / 酷狗 / 本地歌单或首页自定义分组，把你喜欢的封面铺满整面专辑墙，并支持选择是否与内置精选混排或一键恢复默认。
- **点击精赏与起播**：点击滚动中的任意封面会弹出放大精赏卡片；已导入曲目可直接 **「立即播放」**，内置精选封面可点击 **「去搜听这张专辑」** 自动跳转搜索。
- **纯屏保模式**：点击隐藏控件按钮进入无 UI 纯粹专辑墙，适合平板横放桌面当作音乐装饰相框。

### 五、全屏沉浸播放页

点击底部悬浮迷你播放条或首页「正在播放」卡片进入全屏播放页（平板横屏为左封面/右歌词分栏，手机竖屏与矮横屏自动紧凑适配）：

#### 1. 播放控制与循环模式
- **播放模式切换**（控制区最左侧按钮，切换时顶部弹出提示）：
  - **顺序播放**（列表图标）
  - **单曲循环**（循环图标 + 白色 `1` 角标）：单曲播完自动从 `00:00` 无缝重播，在线音源同样稳定生效
  - **随机播放**（交叉箭头图标）
- **进度条拖拽**：按住进度条拖动时滑块实时跟手移动，松手精准跳转；单曲循环下拖至结尾会自动重播当前歌曲。
- **播放队列**：点击最右侧队列按钮查看/管理当前待播列表，也可在队列弹窗内切换播放模式。

#### 2. 多语种歌词与微调
- **逐字/逐行高亮**：同步跟随真实播放时间轴平滑滚动，手动上下滑动歌词时出现居中时间准星线，点击右侧播放键可从该句起播。
- **外语翻译与罗马音**：当歌曲包含中文翻译或日韩罗马音时，歌词区右下角会自动显示 **「译」** 和 **「音」** 开关，可随时开启或关闭。
- **时间轴微调**：若个别音源歌词略有提前/滞后，可点击右下角 **`-0.2s`** / **`+0.2s`** 实时微调，点击中间偏移数值即可一键归零。
- **无歌词/纯音乐**：平板与手机统一保持与常规歌曲一致的视觉结构，歌词区居中显示 **「闭上眼睛去欣赏吧」**。

#### 3. 特色交互
- **纯净封面精赏模式**：点击播放页空白处，周围控制栏会柔和隐去，专辑封面同步缓慢放大居中；再次点击屏幕恢复所有操作按钮。
- **评论区与站内 MV**：点击标题右侧的气泡图标查看评论（支持 **按热度 / 按时间** 切换排序，兼容多种日期格式），点击摄像机图标直接在站内观看当前歌曲 MV。
- **屏幕常亮控制**：前台播放/缓冲或观看 MV 时自动保持屏幕常亮，暂停、切后台或退出播放页自动恢复系统熄屏。
- **返回主界面**：点击向下收起按钮或下拉手势即可平滑透明返回，无暗淡闪烁。

### 六、后台播放与下拉状态栏 / 锁屏控制

- **一播放即弹出（极简居中三键）**：在独立安装的 Android 应用中，点击播放歌曲后会立即在下拉通知栏与锁屏界面弹出媒体控制卡片（带专辑封面、歌名与歌手），采用圆润精致矢量图标与对称居中三键布局（`上一首 / 播放·暂停 / 下一首`），无多余干扰按钮。
- **快捷控制与唤醒稳定性**：直接在状态栏或锁屏卡片上即可切歌与暂停/继续（基于 `BroadcastReceiver` 规避 Android 12+ 后台限制），内置短退避重连与长静置自动换链机制，后台久置唤醒更稳定。
- **蓝牙与线控**：同步支持蓝牙耳机按键的暂停、恢复与上下切歌。
- **权限说明**：Android 13 及以上设备首次启动时会申请通知权限，请点击 **「允许」** 以正常显示状态栏播放卡片。

### 七、搜索音乐

点击导航栏 **放大镜图标** 进入搜索页：
- 支持跨已启用音源（QQ 音乐 / 网易云音乐 / 酷狗音乐 / 本地曲库）一键检索歌曲、歌手与专辑；
- 默认仅聚合检索 **已登录的流媒体平台 + 本地曲库 / 自定义插件**（避免未登录平台混入结果点击报错；未登录任何平台时保留全部音源方便首次试用）；
- 提供快速试搜标签（`Yellow`、`Young`、`晴天`、`卢广仲`、`Memories...Do Not Open`），点击即搜；
- 支持按音源筛选结果，点击单曲立即播放或加入待播队列。

### 八、外观、主题与个性化设置

进入 **「插件与设置」→「外观与主题配色」** 可深度定制界面风格：
- **四套精选主题色板**：深空黑曜、星蓝柔粉、白昼冷晶、静谧雾灰（含快捷切换色点，也可在导航栏底部/左侧一键循环切换）。
- **强调色与自定义色卡**：内置薰衣草紫等主题强调色及 **36 色自定义色卡**，随心搭配按钮与高亮色。
- **自定义背景与专辑边缘延伸**：支持导入本地图片作为背景，或开启 **「跟随当前专辑封面」**（`AlbumEdgeBackdrop`，每侧自动微裁 3.5% 去除老专辑黑/白边并自然融合延伸至全屏四边），支持独立调节 **磨砂模糊度** 与 **背景不透明度**。
- **字体个性化**：支持调节全局字体大小倍率与自定义文字颜色。
- **屏幕边缘音乐氛围灯**：
  - 实时提取当前播放专辑的主色调，在主界面四边呈现柔和呼吸光晕（进入全屏播放页时自动关闭，不干扰观感）；
  - 支持随时开关以及通过 **「氛围灯效强弱」** 滑块线性调节亮度。
- **音质与歌词默认偏好**：可设置默认音质（标准 / 高品 / 无损）以及是否默认开启中文翻译与罗马音。

### 九、常见问题排查

| 问题现象 | 建议处理方式 |
| :--- | :--- |
| 下拉通知栏看不到播放卡片 | 请在系统「设置 → 应用管理 → Tablet Music Player → 通知管理」中确认已允许通知，并允许后台运行。 |
| 歌曲加载失败或提示无播放地址 | 请检查当前设备网络连接；若账号登录已久，可在「多平台账号仓」中重新扫码刷新凭据。 |
| 外语歌曲没有显示「译」按钮 | 确认该歌曲本身在对应平台有官方翻译歌词；若刚升级版本，切换一首再切回即可自动刷新最新翻译缓存。 |
| 首页自定义分组是空的 | 点击分组右上角「添加/管理」，从已同步歌单或搜索页挑选歌曲/专辑加入即可。 |
| 本地音乐找不到歌词 | 确认音频文件内嵌了 LRC 歌词，或在同目录下放置同名 `.lrc` 歌词文件后重新导入。 |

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
│   ├── entity.tsx                # 根级全屏专辑 / 歌手实体详情模态页
│   ├── player.tsx                # 全屏播放页（封面、逐字歌词、控制栏、MV/评论/队列）
│   ├── daily-swipe.tsx           # 全屏电台滑卡探索页（猜你喜欢 / 多分类电台）
│   └── album-wall.tsx            # 全屏流动专辑墙页面
├── plugins/
│   ├── withAndroidNativeEnhancements.js # Expo Config Plugin 注入原生通知栏与防白屏主题
│   └── native-android/           # 模块化 Kotlin 源码与 Android 启动样式资源
├── src/
│   ├── components/
│   │   ├── common/               # 动态背景、专辑边缘延伸（AlbumEdgeBackdrop）、极光玻璃质感、边缘氛围灯、封面、滑动条、转场动效
│   │   ├── home/                 # 首页发现入口条、最近播放区块
│   │   ├── layout/               # 响应式外壳、底部迷你播放条
│   │   ├── music/                # 3D 专辑轮播、Hero 卡片、歌单卡、加入歌单弹窗、曲目排序栏、本地导入
│   │   ├── player/               # 逐字歌词视图、进度条、睡眠定时、评论/MV/队列弹窗
│   │   ├── settings/             # 账号凭据管理、扫码登录、主题与背景取色、接口诊断面板、插件配置
│   │   └── wall/                 # 专辑墙滚动组件
│   ├── core/
│   │   ├── lyricEngine.ts        # LRC / YRC / 双语歌词解析与对齐引擎
│   │   ├── prefetchCache.ts      # L1/L2 音频与歌词预取缓存
│   │   └── plugin/               # 插件管理器、运行时、QQ / 网易云 / 酷狗直连与本地音源插件
│   ├── services/
│   │   ├── audio/                # AudioService、ExpoAudioService、独立进度时钟、响度均衡与原生通知桥接
│   │   ├── diagnostics/          # 接口诊断与脱敏报告导出服务
│   │   ├── localImportService.ts # 本地音频批量导入服务
│   │   └── storage/              # 持久化存储封装
│   ├── store/                    # Zustand 状态库（播放、曲库、最近播放、推荐反馈、睡眠定时、界面协同、设置、账号、本地库、专辑墙等）
│   ├── theme/                    # 色板、动效参数、响应式主题 Hook
│   └── utils/                    # JPEG 主色提取、媒体工具、中文自然排序、多歌手拆分、评论排序、音频标签解析、二维码矩阵等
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

### `v1.3.7` (2027-01-02)
- **全新横放唱片架 & Reanimated 4 弹簧物理交互引擎**
  - 接入 `react-native-reanimated 4.7.1`、`react-native-worklets`、`react-native-gesture-handler` 与 `expo-haptics` 触感反馈
  - 新增 `HorizontalAlbumRack`、`album3dPhysics` 与 `useAlbumSpringSlider`，实现真实阻尼弹簧拖拽、惯性甩动与利落落位手感，全面升级 3D 专辑画廊与首页叠层卡片
  - 新增 `useScrollMotionFreeze` 与 `coverPrefetch` 封面预取，提升大歌单与高速滑动流畅度
- **Android 蓝牙耳机 / 车机 AVRCP 媒体按键统一接管**
  - `MediaNotificationService` / `MediaNotificationActionReceiver` 新增 `ACTION_MEDIA_BUTTON` 解析、`FLAG_MUTABLE` 广播绑定与 `320ms` 动作防抖
  - `withAndroidNativeEnhancements` 移除 `expo-audio` `AudioControlsService` 的 `MediaSessionService` intent-filter，杜绝同进程双媒体服务抢占蓝牙 / 车机控制权
  - 新增 `scripts/patch-expo-audio.js`（`postinstall` 自动执行补丁）
- **专辑墙恒定速度布局与首页精简**
  - 新增 `albumWallLayout` 按恒定像素速度基准控制漫游 / 标准 / 高速滚动；移除首页旧版 `RecentPlayedSection` 精简视觉层级
  - 单元测试由 27 套 / 103 项扩充至 **32 套 / 134 项全部通过**（`typecheck` 0 错误，零句柄泄漏警告）

### `v1.3.6.1` (2027-01-01)
- **双平台登录态静默自动续签与启动恢复**
  - **QQ 音乐**持久化并使用 `refresh_key` / `refresh_token` 实现 `refreshCredential` 静默续签；**网易云音乐**接入 `login/refresh` 自动刷新 `MUSIC_U`
  - `accountVaultStore` 新增 `refreshAllDueCredentials`（距过期不足 2 小时或每 12 小时自动续签），并支持从 `pluginStore` 反向兜底恢复登录态
  - 启动引导先静默续签再拉歌单，拉取歌单遇鉴权失效自动续签重拉一次，告别隔天掉登录报错
- **后台切歌复用播放器与音量自愈**
  - `ExpoAudioService` 优先复用现有 `AudioPlayer`（`player.replace`），避免后台切歌释放 Android `AudioFocus` 被系统压低音量；底层音量受 ducking 偏移时自动回正
- **感知曲线音量淡入淡出**
  - `audioDynamics` 新增墙钟驱动的感知曲线淡入/淡出控制器（`fadeIn: t^2.2` / `fadeOut: 1 - (1 - t)^2.2`），支持中途 cancel 防连点抢音量
  - 设置页新增简洁淡入淡出开关（关闭 / `0.5s`），并优化 `LyricView` 细节
  - 单元测试由 26 套 / 94 项扩充至 **27 套 / 103 项全部通过**（`typecheck` 0 错误，零句柄泄漏警告）

### `v1.3.6` (2026-12-28)
- **极光玻璃质感与可选发光字效（`AuroraGlassSurface`）**
  - 新增 `AuroraGlassOverlay` 与 `getGlowTextStyle`（支持 `frost` / `halo` / `sunset` / `heart` 风格与三档字光强度；关闭时零文字阴影）
  - 歌单页、播放页与主题设置区全面接入极光磨砂质感选项
- **多歌手拆分与根级全屏实体详情页（`app/entity.tsx`）**
  - 将实体详情页升级为根级全屏模态路由 `app/entity.tsx`
  - 新增 `artistParse`（`splitArtists`），支持 `/`、`、`、`,`、`&`、`feat.`、`ft.`、`x` 等多种多歌手分隔符，播放页点击任意歌手或专辑可直达详情页
- **歌单页精简重构、按专辑排序与界面协同（`uiStore`）**
  - `trackSort` 新增 **按专辑** 排序维度；歌单页顶部收拢为单行轻量工具胶囊栏
  - 新增 `uiStore`：在歌单 3D 专辑滚动视图中自动隐藏底部迷你播放条，释放更沉浸的浏览视野
- **代码瘦身与测试扩充**
  - 移除未使用的 `offlineCacheStore` 及对应测试
  - 单元测试由 25 套 / 91 项扩充至 **26 套 / 94 项全部通过**（`typecheck` 0 错误）

### `v1.3.5` (2026-12-28)
- **全新专辑 / 歌手实体详情页与加入歌单弹窗**
  - 新增 `app/entity.tsx`（根级全屏模态），支持查看专辑或歌手详情曲目并一键播放
  - 新增 `AddToPlaylistModal`，支持在歌单与实体页将单曲/批量曲目加入现有歌单或新建歌单
- **睡眠定时与跨平台响度均衡**
  - 新增 `SleepTimerModal` / `sleepTimerStore`：支持 15 / 30 / 45 / 60 / 90 分钟倒计时或播完当前曲自动停止
  - 新增 `audioDynamics` 响度均衡增益估算（ReplayGain 及 QQ / 网易云 / 酷狗 / 本地音量归一化），降低跨平台切歌音量落差
- **接口诊断面板、专辑墙与多平台插件完善**
  - 设置页新增 `DiagnosticsPanel` 与 `apiDiagnostics` 服务，实时汇总平台健康状态并支持一键导出/分享脱敏诊断报告
  - 持续完善三平台直连插件、`QrLoginModal`、歌单详情页、播放页、专辑墙编排与动态流体背景，以及听歌打卡上报
  - 单元测试由 19 套 / 70 项扩充至 **25 套 / 91 项全部通过**（`typecheck` 0 错误）

### `v1.3.4` (2026-12-28)
- **Android 原生主动申请最高刷新率（120Hz / 144Hz）**
  - `plugins/withAndroidNativeEnhancements.js` 在 `MainActivity` 启动时主动向系统申请当前分辨率下最高 `refreshRate`，避免被厂商智能刷新率默认锁在 `60Hz`
- **洗牌随机播放引擎升级（不重复 + 历史回退）**
  - `playerStore` 重构随机队列逻辑：单轮内绝不重复，跨轮首尾不连播同一首，点击「上一首」精准按随机历史回退，再点「下一首」恢复队尾
  - 新增对应单元测试（**19 套 / 70 项全部通过**，`typecheck` 0 错误）
- **迷你播放条无缝循环滑切重构**
  - `MiniPlayerBar` 升级为首尾补齐的无缝循环 `FlatList`（`[最后一首, ...queue, 第一首]`），支持丝滑手势左右切歌与外部切歌实时对齐，并拆分 `MiniPlayerControls` / `TrackSlotContent` 降低重渲染
- **酷狗封面补全与全界面动效打磨**
  - `kugouDirectPlugin` 自动升级封面地址至 HTTPS（`imgessl.kugou.com`），过滤「我喜欢」占位图交由首曲真实封面回填，并批量调用 `get_res_privilege/lite` 补全云歌单缺失的高清封面
  - 优化 `OriginMotionView`、`AmbientEdgeGlow`、首页、每日刷歌、播放页、专辑墙与导航外壳的多处动效及布局细节

### `v1.3.3` (2026-12-28)
- **播放容错与多级自愈阶梯**
  - `playerStore` 新增最多 6 次无冷却自愈阶梯：遇 `Source error` 依次立即切换同音质备用 CDN 节点（`backupUrls`）→ 自动阶梯降级音质（`lossless → high → standard`）→ 续签登录凭据重取直链，并友好格式化播放失败提示
  - **QQ 音乐**过滤加密格式（`.mgg` / `.mflac` / `.qmc*`），收集全部 `sip` 作为 HTTPS 备用节点并携带 `Referer`，修复 `DoSearchForQQMusicDesktop` 偶发 `code=2001`
  - **酷狗音乐**过滤加密格式（`.kgm` / `.kgma` / `.vpr`）并收集备用 HTTPS 节点
  - 新增备用 CDN 轮询与音质降级自愈单元测试（**19 套 / 69 项全部通过**，`typecheck` 0 错误）
- **聚合搜索智能过滤**
  - `search.tsx` 默认仅检索已登录流媒体平台与本地曲库 / 自定义插件，避免未登录平台结果点击报错；未登录任何平台时保留全部启用音源供首次试用
- **迷你播放条手势切歌与界面收纳优化**
  - `MiniPlayerBar` 支持左右滑动手势直接切换上/下一首
  - 首页新增「我的与账号登录」快捷入口；设置页与 `ThemePickerSection` 支持折叠/展开「个性化外观与主题」「自由取色卡」「全局文字颜色」
  - 优化 `ResponsiveShell`、`PlaylistCard` 与歌单详情页排版与无障碍标签

### `v1.3.2` (2026-12-27)
- **全新接入酷狗音乐端侧直连插件（`kugouDirectPlugin.ts`）**
  - 支持扫码登录、个人歌单与「我喜欢」、每日推荐 30 首、搜索、播放直链、歌词与评论区
  - 首页多平台切换扩展为 **QQ 音乐 / 网易云音乐 / 酷狗音乐** 三平台并存，补充 `kugouDirectPlugin.test.ts` 单元测试
- **智能推荐反馈系统（`recommendationFeedbackStore.ts`）**
  - 支持记录「不喜欢」、快速跳过降权与喜欢种子，自动过滤并重排每日推荐与刷歌推荐流（本地持久化上限 500 首）
- **评论区排序与歌单内快速定位**
  - `CommentsModal` 新增 `commentSort` 按 **热度 / 时间** 切换排序，兼容多格式与中文日期时间戳
  - 歌单页新增快速定位搜索，支持按歌名 / 歌手 / 专辑关键词以及序号（如 `52` / `#52`）秒速跳转
- **专辑边缘延伸背景与多页体验打磨**
  - 新增 `AlbumEdgeBackdrop`，每侧自动微裁 3.5% 去除老专辑黑/白边并自然融合延伸至屏幕四边
  - 全面优化搜索页、设置页、播放页、歌词翻译开关、3D 轮播及首页交互体验
  - 单元测试由 16 套 / 60 项扩充至 **19 套 / 68 项全部通过**（`typecheck` 0 错误）

### `v1.3.1` (2026-12-27)
- **双平台「红心 / 我喜欢」双向同步**
  - 插件协议新增 `toggleFavoriteTrack` 与 `PluginManager.safeToggleFavoriteTrack`，QQ 音乐通过 `AddSonglist` / `DelSonglist` 直写「我喜欢」，网易云音乐支持红心并兜底增删「我喜欢的音乐」歌单
  - `libraryStore.applyLocalFavoriteToggle` 实时同步本地「我喜欢」歌单列表与曲目计数
  - 补充 QQ 音乐 / 网易云双平台红心同步单元测试（16 套 / 60 项全部通过）
- **「每日刷歌」页接入真实喜欢操作与交互优化**
  - `app/daily-swipe.tsx` 支持一键加入/移出对应平台「我喜欢」，自带乐观更新状态、Toast 提示与未登录保护
- **首页布局与自定义分组细节打磨**
  - `LayeredHeroDeck` 顶部直展自定义分组收敛至前 2 个，其余自动收纳进溢出菜单，更好适配手机竖屏与窄窗
  - `RecentPlayedSection` 适配平板与手机尺寸的拼图封面比例，并优化 `HomeDiscoveryStrip` 与 `CustomHeroManagerModal` 选中态及间距

### `v1.3.0` (2026-12-27)
- **全新沉浸式「电台滑卡 / 猜你喜欢」探索页（`app/daily-swipe.tsx`）**
  - 新增首页发现入口条（`HomeDiscoveryStrip`），支持 QQ 音乐 / 网易云音乐电台分类切换、全屏手势滑卡切歌、实时滚动歌词、屏幕常亮及一键加入自定义分组
- **最近播放与歌单曲目排序**
  - 新增 `recentPlayedStore` 与首页 `RecentPlayedSection`，本地持久化保存最近播放的 50 首曲目，支持重播、单条删除与清空
  - 新增 `TrackSortBar` 与 `trackSort` 工具，支持歌单内按默认 / 歌名 / 歌手进行中文自然排序与升降序切换
- **播放进度时钟解耦与渲染性能优化**
  - 新增独立轻量 `playbackClock` 通道（80ms / 12.5Hz），将高频进度推送彻底脱离 Zustand 主 `playerStore`，稳态播放期间 `playerStore` 保持 0 次 `set()`，消除大歌单滑动时的后台微卡顿
  - 持续打磨首页、歌单页、搜索页、播放页、3D 轮播、流体背景与氛围灯效表现
- **Android 原生插件模块化与测试完善**
  - 将 `plugins/withAndroidNativeEnhancements.js` 中内嵌的 Kotlin / XML 抽离至 `plugins/native-android/`，结构更清晰易维护
  - 抽取公共工具 `mediaHelpers.ts` 与 `timer.ts`（修复定时器句柄未释放警告）
  - 单元测试由 9 套 / 38 项扩充至 **16 套 / 60 项全部通过**

### `v1.2.22` (2026-12-26)
- **自定义分组整单批量导入修复与扩容**
  - `customHeroStore` 新增 `addTracksBatch` / `addAlbumsBatch` / `removeEntriesBatch`，整张歌单加入时按当前模式拆分为独立专辑封面或独立单曲写入，修复此前错误合并成单个封面的问题
  - 单个自定义分组上限扩展至 300 条，自定义分组总数上限提升至 12 个
  - 补充批量导入单元测试（9 套 / 38 项全部通过）
- **首页画廊分组栏溢出收纳优化**
  - `LayeredHeroDeck` 横向分组栏默认直展前 4 个自定义分组，超出部分自动收纳至溢出菜单，保持顶部界面清爽整洁

### `v1.2.21` (2026-12-26)
- **播放页屏幕常亮控制**
  - 原生模块 `MediaNotificationModule` 新增 `setKeepScreenOn`（`FLAG_KEEP_SCREEN_ON`）并封装桥接方法
  - 播放页在前台播放/缓冲或观看 MV 时自动保持屏幕常亮，暂停、切后台或退出播放页时自动恢复系统熄屏
- **Android 媒体通知卡片极简居中与图标精修**
  - 重构为极简居中三键布局（左右两槽采用全透明 `ic_notif_spacer.xml` 占位），让 `上一首 / 播放·暂停 / 下一首` 稳居正中央且无多余干扰按钮
  - 重绘圆润精致的矢量播控图标（`ic_notif_prev` / `ic_notif_play` / `ic_notif_pause` / `ic_notif_next`）

### `v1.2.2` (2026-12-26)
- **Android 媒体通知卡片升级（5 槽位居中对称）**
  - 重构通知栏动作布局以适配 OriginOS 5 列媒体卡片：`循环模式` / `上一首` / `播放·暂停（居中）` / `下一首` / `关闭卡片`
  - 新增 `ic_notif_mode.xml`、`ic_notif_close.xml` 与 `ACTION_CYCLE_MODE` / `ACTION_DISMISS` 广播动作，优化播放控制矢量图标比例
- **后台休眠唤醒与播放稳定性增强**
  - `pluginHttp` 默认启用最多 2 次短退避重试（240ms / 600ms），自动重建后台唤醒后残留的半开 TCP 死连接
  - `prefetchCache` 音频直链缓存 TTL 缩短至 4 分钟；`playerStore` 增加暂停静置超 3 分钟自动换新直链、切后台超 90 秒清空短效预取直链、唤醒取链失败自动续签重试，以及版权/VIP 受限曲目连续跳过防死循环（最多 5 首）
- **全局字体缩放与横屏紧凑布局适配**
  - 首页、设置页、主题设置区、3D 轮播与叠层画廊全面接入 `fontScale` / `scaledFont` 实时同步缩放与缩放百分比预览
  - `LayeredHeroDeck` 优化手机横屏自适应封面尺寸与紧凑叠层步距（≤78% 封面宽），消除宽屏下卡片间距过大问题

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
