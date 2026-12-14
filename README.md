# 鲸记·打单

王者荣耀代练收入账本：Android App 和网页版。只记收入、分开记录两位接单人；未登录时数据保存在本机，登录后可云同步。

> 账本、统计、商城、社区、市场价、个人中心是六个独立模块。商城下单必须注册账号，商城订单不会写入代练收入记录。

## 主要功能

- **账本**：接单人、日期、数量、代理项目、渠道、接单来源、备注、订单金额、手续费和优惠券抵扣；金额与手续费支持 `+ - × ÷ ( )` 算式键盘。
- **接单人**：固定两位接单人，可改名但不能重名；账单和统计都能按「全部 / A / B」筛选。
- **优惠券**：只抵扣手续费，最高抵到 0、不找零；可添加、编辑、删除，历史记录保留当时的抵扣快照。
- **自动手续费**：代练区按金额和渠道自动分档，标类按比例；快捷 0 / 5% / 10% / 20%。
- **统计**：净收入、订单数、平均每单、实付手续费、收入拆分、接单人占比、项目排行和每周收入图。
- **市场价**：内置 12 条王者代练参考区间，可维护自定义区间；记账时可按中位价填入收入。
- **商城（独立模块）**：商品预览、预约下单；**下单必须登录/注册**；支持合作入驻申请，游客也可以留下联系方式，管理员在管理端查看。
- **社区（独立模块）**：游客可浏览，登录用户可发帖、回复、删除自己的帖子；显示认证标签。
- **账号与同步**：注册必须填邮箱；登录后账本自动同步云端，约 5 秒拉取其他设备的修改。找回密码支持「用户名 + 代练通 ID」或「微信号 + 任意已绑定渠道邮箱」。
- **游客体验**：未登录可试用 3 天；到期后仍可查看和导出，不能新增或修改数据。
- **消息与反馈**：管理员发送的通知、VIP 天数和邮件状态可在消息中心查看；反馈可查看管理员回复，已解决记录按保留时间清理。
- **认证**：可申请打手 / 黄金 / 战神 / 管理员认证，管理员审核后账号显示对应徽章。
- **账号安全**：注册携带设备标识用于限制同一设备注册数量；管理员可封禁账号、重置密码、查看账号数据。
- **更新与网页版**：主 App 从正式服 `/api/version` 检查更新并下载安装包；「我的 → 应用与网页版」可打开网页版、安卓下载页和复制分享链接。
- **屏幕刷新率与性能**：支持的安卓设备可切换 60/90/120/144/165Hz 和均衡 / 性能 / 省电模式；网页端会提示由系统管理。
- **数据与备份**：导出 / 导入 JSON、清空账单、恢复初始状态；登录后的修改会同步云端。

## 网页版与安装包

- 网页版：<https://jingji-dadan.go.altare.global>
- 打开 / 安卓下载页：<https://jingji-dadan.go.altare.global/open>
- 管理员页面：<https://jingji-dadan.go.altare.global/admin>

**当前版本：v1.6.0**

- 主 App 安装包：[`dist/jingji-dadan-1.6.0.apk`](./dist/jingji-dadan-1.6.0.apk)
  - SHA256：`f5fcb90b80208788b4f9804e888bdf67089bea3a3e96a228303715bcbe13b326`
- 管理端安装包：[`dist/jingji-dadan-admin-1.02.apk`](./dist/jingji-dadan-admin-1.02.apk)
  - 版本号 v1.02，versionCode 102，包名 `com.dafeiyu.jingjidadan.admin`
  - SHA256：`83ba3341b201c13a8b036368658d840805752e648ee7e12810abd6ff12e26c69`

主 App 包名 `com.dafeiyu.jingjidadan`，versionCode 7，versionName 1.6.0。新旧版本使用同一签名，可直接覆盖安装。管理端 APK 仅加载线上管理员页面，不包含管理员密码。

管理端需要单独安装，登录后顶部导航的「商城」可查看：

- 合作入驻申请：联系人、联系方式、合作类型、说明、提交账号、提交时间；可标记已处理或恢复待处理。
- 商城预约订单：下单账号、商品、数量、联系方式、备注、状态。

线上管理员账号和密码由 `admin_setup.txt` 首次启动时生成；该文件不要上传到网页目录。

## 本地运行

```bash
mkdir -p /tmp/dadan-data/www
cp app/index.html app/style.css app/logic.js app/app.js \
   app/open.html app/manifest.webmanifest app/icon-192.png app/icon-512.png \
   app/apple-touch-icon.png app/robots.txt /tmp/dadan-data/www/
DATA_DIR=/tmp/dadan-data WWW_DIR=/tmp/dadan-data/www PORT=8000 python3 server/server.py
```

打开 <http://127.0.0.1:8000> 即可；默认数据库为 `/tmp/dadan-data/ledger.db`。管理员入口在 `/admin`。

## 发布新版本

1. 更新 `app/app.js` 的 `APP_VERSION`、`app/index.html` 中的版本查询参数、`android/AndroidManifest.xml` 的 versionCode/versionName，以及 `tools/build_apk.sh` 的 `VERSION`。
2. 运行测试并构建：

   ```bash
   node tests/logic.test.js
   node tests/dom.test.js
   node tests/account.test.js
   node tests/admin.test.js
   python3 tests/test_server.py
   bash tools/build_apk.sh
   bash tools/build_admin_apk.sh
   ```

3. 把 `server/server.py` 上传到 `/data/server.py`；把 `app/` 网页文件上传到 `/data/www/`；把 `admin/` 上传到 `/data/www/admin/`。
4. 把主 App APK 以 base64 上传到 `/data/binary/downloads/jingji-dadan-1.6.0.apk.b64`（启动时自动还原到 `/data/www/downloads/`），再更新 `/data/release.json`：

   ```json
   {
     "version": "1.6.0",
     "apkUrl": "/downloads/jingji-dadan-1.6.0.apk?v=1.6.0",
     "apkName": "jingji-dadan-1.6.0.apk",
     "notes": "本次更新内容",
     "publishedAt": "2026-12-15T00:00:00Z",
     "sha256": "安装包 SHA256"
   }
   ```

5. 重启服务器并检查 `/api/health`、`/api/meta`、`/api/version`、`/open` 和 `/admin`。
6. **不要上传 `admin_setup.txt`，也不要将管理端 APK 放到公开下载目录。** 管理端 APK 单独交付给管理员。

> Altare 的 `files put` 会替换非 UTF-8 字节，不能直接上传 APK / PNG。先本地转为 base64（保持无换行），上传到 `/data/binary/<相对 /data/www 的路径>.b64`；服务启动时会自动还原到 `/data/www`。图标和 APK 的 URL 带 `?v=版本号`，避免旧 CDN 缓存。`server.py` 本身和文本文件可直接上传。

## 数据与隐私

- 未登录时账本数据只保存在本机（Android 为 WebView localStorage）；登录后同步到该账号的服务器存储（SQLite）。
- 同一账号多台设备同时修改时，以最后上传的为准。
- App 联网用于：账号登录 / 注册 / 找回密码、云同步、公告和消息、社区、商城下单与入驻申请、反馈、检查更新和下载 APK。
- 设备标识用于注册设备数量限制和反馈排查，不展示在页面上。
- 换手机前请在「我的 → 数据与备份」导出 JSON 备份。

## 技术栈与构建

- 前端：原生 HTML / CSS / JavaScript，无框架；支持 PWA manifest 与 iOS 主屏幕图标。
- Android：原生 WebView 外壳，assets 通过 `https://dadan.local` 拦截离线加载；原生桥提供设备标识、文件保存、外部浏览器、分享、刷新率和更新下载。
- 服务端：Python 标准库 + SQLite，同时托管网页、管理员页面和版本发布信息。
- 构建依赖 Android SDK 平台 jar、build-tools `dx`、JDK 与 `tools/vendor` 中的 apksigner。

`tools/build_apk.sh` 输出 `dist/jingji-dadan-1.6.0.apk`；`tools/build_admin_apk.sh` 输出 `dist/jingji-dadan-admin-1.02.apk`。

## 开源许可

[MIT License](./LICENSE)

## 作者

xihayyy · 仓库：[xihayyy/jingji-dadan](https://github.com/xihayyy/jingji-dadan)
