# Live Globe

转动地球，点一个地方，就能看当地的电视、听广播、看实景直播（Live Cams）。

- 3D 地球：黄点 = 这个国家有可播放的源，点一下飞过去
- 顶部切换 **TV / Radio / Live Cams**，搜索（按频道名或国家），收藏（存在本机）
- 底部面板：城市、国家、当地时间、频道数、**Shuffle** 随机换台、附近国家的频道
- Now Playing：HLS 电视直播（hls.js / Safari 原生）、广播音频流、YouTube 直播摄像头；
  源失效会自动换备用流，全部失败给出 Shuffle
- 宽屏（iPad / 桌面）左侧列表、右侧地球；手机上是底部抽屉
- 免登录；可"添加到主屏幕"当 App 用（PWA manifest + 图标）

## 运行

纯静态页面，没有构建步骤：

```bash
cd apps/live-globe
python3 -m http.server 8080
# 打开 http://localhost:8080
```

部署到任何静态托管（GitHub Pages / Cloudflare Pages / Vercel）即可。
iPhone 上用 Safari 打开 → 分享 → 添加到主屏幕。

## 数据

频道数据来自 [famelack/famelack-data](https://github.com/famelack/famelack-data)（MIT），
运行时直接读取 `https://data.famelack.com`（已开 CORS）。用 `?data=<url>` 可以换成自己的镜像。

数据只到国家一级，所以点位放在各国首都：`capitals.json` 由
[Natural Earth](https://www.naturalearthdata.com/) 人口地点数据生成，缺失的用国家中心点
（[world-countries](https://github.com/mledoze/countries)）补齐。

流的可用性取决于来源和你所在的地区；仅供个人使用，各来源条款适用。
