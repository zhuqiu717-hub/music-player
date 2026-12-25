# QQ 音乐音源适配插件使用说明

`qq-music-adapter.plugin.js` 是遵循本播放器 `MusicPlugin` 协议的标准适配脚本，用于将你自建的开源 QQ 音乐 API 网关（兼容主流 `QQMusicApi` REST 路由）接入本平板播放器。

## 一、如何导入播放器

1. 打开播放器左侧 **「插件与设置」**；
2. 点击右上角 **「导入插件」** → 切换到 **「粘贴 JS 脚本」**；
3. 点击 **「一键填入 QQ 音乐适配插件」** → 点击 **「确认安装」**；
   （也可将 `plugins/qq-music-adapter.plugin.js` 托管到你局域网 HTTP 服务，用「通过 URL 导入」安装）。

## 二、配置项说明

安装完成后点击插件右侧 **「配置」**，按表单填入：

| 字段 | 说明 | 示例 |
| :--- | :--- | :--- |
| `apiBaseUrl` | 你电脑 / NAS 上运行的 QQ 音乐 API 网关地址（平板与电脑需在同一局域网） | `http://192.168.1.10:3300` |
| `uin` | 你的 QQ 号 / UIN（用于读取个人歌单） | `123456789` |
| `cookie` | 登录后的个人账号 Cookie（用于读取个人歌单与合法音质） | `uin=...; qm_keyst=...` |

填完点击 **「保存配置」**，再点 **「测试连接」** 即可立刻验证连通性与歌单同步结果。

## 三、兼容的网关接口路由

插件按主流开源 `QQMusicApi` 规范调用以下 GET 接口：

- 搜索：`/search?key=<keyword>&pageNo=<page>&pageSize=25&t=0`
- 播放地址：`/song/urls?id=<songmid>&type=<128|320|flac>`
- 歌词（支持原文 + 中文翻译 + 罗马音，自动解码 Base64 与 HTML 实体）：`/lyric?songmid=<songmid>`
- 我喜欢与自建歌单：`/user/songlist?id=<uin>`
- 收藏歌单：`/user/collect/songlist?id=<uin>`
- 歌单曲目：`/songlist?id=<playlistId>`

> **合规提示**：本插件仅做标准 HTTP 协议转换与数据映射，不包含任何 VIP 绕过或 DRM 解密逻辑；请仅用于你本人合法登录的账号在个人设备上自用。
