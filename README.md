# 玉城

王者荣耀代练收入账本：Android App 和网页版。只记收入、分开记录两位接单人；未登录时数据保存在本机，登录后可云同步。

> 账本、统计、商城、社区、个人中心是五个独立模块。商城位于主导航第一位，打开 App 默认进入商城；商城下单必须注册账号，商城订单不会写入代练收入记录。代练市场价由服务器提供，只在记账表单中按需加载，不单独展示入口。

## 主要功能

- **账本**：接单人、日期、数量、代理项目、渠道、接单来源、备注、订单金额、手续费和优惠券抵扣；金额与手续费支持 `+ - × ÷ ( )` 算式键盘。
- **接单人**：固定两位接单人，可改名但不能重名；账单和统计都能按「全部 / A / B」筛选。
- **优惠券**：只抵扣手续费，最高抵到 0、不找零；可添加、编辑、删除，历史记录保留当时的抵扣快照。
- **自动手续费**：代练区按金额和渠道自动分档，标类按比例；快捷 0 / 5% / 10% / 20%。
- **统计**：净收入、订单数、平均每单、实付手续费、收入拆分、接单人占比、项目排行和每周收入图。
- **代练市场价**：参考区间由服务器统一提供（`/api/market/prices`），客户端不在本地维护价格；只有打开「记一笔」时才请求推荐价，可选择项目并按中位价填入收入。市场价不单独展示入口。
- **商城首页与商品图片**：商城改为主页式两列商品流和店铺列表；商品图、争议证据、客服二维码使用正式服绝对地址，修复 Android WebView 离线壳里图片不显示的问题。
- **商城（独立模块）**：**主导航第一位、打开 App 默认进入商城**；商品预览、预约下单；**下单必须登录/注册**；支持合作入驻申请，游客也可以留下联系方式，管理员在管理端查看。管理端「商城」提供微信扫码入口二维码，扫码直接进入商城。
- **站内下单链接**：管理端商品列表可生成 `/?tab=mall&product=商品ID&store=店铺ID` 链接，用户打开后自动进入对应商品下单页；未登录先跳登录，登录成功后继续打开下单弹层。链接下单手续费 0%，界面明确说明支付由商家收款码或付款链接完成。
- **店铺与商家端**：商城按店铺展示，支持官方自营 / 高评推荐 / 新店初到三种品级，左侧分类、右侧商品；管理员可添加店铺和商家，商家登录后只能管理自己店铺的商品、库存、订单与客服，不能进入平台管理功能。管理端可对店铺执行限制下架、封禁和降低推荐位；封禁后商家不能登录和操作，限制下架或封禁的店铺不会出现在用户商城。
- **订单与争议**：订单进度包含未付款、等待商家发货、发货成功、已完成；商家确认收款并发货，发货成功 48 小时后自动收货；用户可提交争议与证据，管理员处理争议并记录 1–3 个工作日或大额 3–7 个工作日的处理时限。
- **订单评价与商品评分**：订单完成后，下单用户可提交 1–5 星评价和最多 500 字内容；每个订单只能评价一次，评价显示在订单中，商品卡展示平均分和评价数。
- **数字 ID 与风险预警**：游客和正式用户使用 6–12 位随机数字 ID；客户端运行异常上报管理端风险预警名单，管理员可查看事件并标记处理。
- **商品与库存管理**：管理端商城支持商品分类、库存账号、单账号初始库存、按账号入库 / 盘点 / 出库、批量入库和销售统计；启用库存管理的商品下单时按账号库存扣减，取消订单自动回补。
- **管理端库存本**：管理端「库存本」页面独立保存管理员个人库存商品和出入库单据，按管理员账号隔离，每个管理员初始为空；支持导入超凡库存/库存本导出的 JSON 数据，以及导出备份、库存统计和报表。
- **管理端布局与用户分类**：管理端顶部菜单改为折叠分组，功能不变；普通用户列表只显示普通用户，游客单独进入「游客」页面查看和搜索。数据管理可按用户 ID 为该用户当前绑定设备增加注册次数，不是全局放宽限制。
- **用户使用时长**：用户登录后前台活跃时间会自动累加并在管理端用户卡片、详情和总览中显示，同时记录最近活跃时间。
- **商品排版**：管理员可调整商城商品的优先展示顺序，先预览排版效果，确认后一次性生效；只有平台管理员可以修改全局商品排版。
- **社区（独立模块）**：游客可浏览，登录用户可发帖、回复、删除自己的帖子；显示认证标签。
- **在线客服**：内置 AI 客服和人工升级；用户端客服页展示内置「加快处理问题」企业微信二维码；转人工后统一进入人工客服队列，只展示一个「人工客服」联系方式与二维码卡片；人工客服可切换上线 / 下班，任意管理员都能保存联系方式、回复和关闭人工会话。
- **人工客服下班分流**：人工客服下线或访问失败时，用户可选择转 AI 客服或提交反馈；商家客服与平台客服队列彼此隔离。
- **账号与同步**：注册必须填邮箱；登录后账本自动同步云端，约 5 秒拉取其他设备的修改。找回密码支持「用户名 + 代练通 ID」或「微信号 + 任意已绑定渠道邮箱」。
- **访问权限**：账单、统计、优惠券和「记一笔」仅对认证打手及管理员开放；普通用户和游客只显示商城、社区、我的三个底部入口。认证打手登录或获得认证后会播放解锁动画。
- **消息与反馈**：管理员发送的通知、福利和 VIP 天数在 App 内消息中心查看；福利与公告只作为 App 内消息，不发送 QQ、163 邮件或短信。反馈可查看管理员回复，已解决记录按保留时间清理。
- **认证**：可申请打手 / 黄金 / 战神 / 管理员认证，管理员审核后账号显示对应徽章。
- **账号安全**：注册携带设备标识用于限制同一设备注册数量；管理员可封禁账号、重置密码、查看账号数据。
- **更新与网页版**：主 App 从正式服 `/api/version` 检查更新并下载安装包；「我的 → 应用与网页版」可打开网页版、安卓下载页和复制分享链接。iPhone/iPad 不提示下载安卓 APK，改为引导在 Safari 中「分享 → 添加到主屏幕」。
- **屏幕刷新率与性能**：支持的安卓设备可切换 60/90/120/144/165Hz 和均衡 / 性能 / 省电模式；网页端会提示由系统管理。
- **数据与备份**：导出 / 导入 JSON、清空账单、恢复初始状态；登录后的修改会同步云端。

## 网页版与安装包

- 网页版：<https://jingji-dadan.go.altare.global>
- 打开 / 安卓下载页：<https://jingji-dadan.go.altare.global/open>
- 微信扫码进入商城：<https://jingji-dadan.go.altare.global/mall>（二维码图片：<https://jingji-dadan.go.altare.global/mall-qr.png>）
- 管理员页面：<https://jingji-dadan.go.altare.global/admin>

**当前版本：v2.5（玉城）**

- 主 App 安装包：[`jingji-dadan-2.5.apk`](https://jingji-dadan.go.altare.global/downloads/jingji-dadan-2.5.apk?v=2.5)
  - SHA256：`5a47d87f8fc15eea5104ea725f09d23b7abf1bac980727d91f8696773da84038`
- 管理端安装包：`jingji-dadan-admin-1.43.apk`（单独交付）
  - 版本号 v1.43，versionCode 143，包名 `com.dafeiyu.jingjidadan.admin`
  - SHA256：`8f0a6fa737859db37c17ff8011a69bf6207f0f5c77c7fb07ac983db44bfacb3a`（不公开放到下载目录）

主 App 包名 `com.dafeiyu.jingjidadan`，versionCode 19，versionName 2.5，应用名「玉城」，使用灰猫问号图标。新旧版本使用同一签名，可直接覆盖安装。管理端 APK 仅加载线上管理员页面，不包含管理员密码。

2.5 更新：修复从“我的 → 订单中心”进入独立订单页面后白屏、不显示订单的问题，页面切换时同步更新屏幕的 hidden 属性；订单中心继续支持按状态筛选。

2.4 更新：20 元及以上订单同一时间只允许 1 笔未结束（按含 20 元处理）；库存只在管理端确认收款成功时扣减，用户下单和点击“我已付款”都不改库存，未扣库存的取消不回补；订单中心独立 UI，与账单、商城分开；“我的”页新增订单小格子；管理端拆成概览 / 订单 / 商城 / 用户 / 系统 5 栏底部导航，商品排版可设置展示数量并输入数字直达靠前位置；微信分享增加封面图与 OG 标签。

1.9.0 完成品牌更名「玉城」与灰猫图标，重做主界面（商城首页、两列商品、搜索、店铺卡片），修复 Android WebView 中商品图片等资源不显示的问题；代练市场价改为服务器统一提供并仅在记账时请求；管理端修复删除库存确认弹窗按钮蓝色高亮，管理员预警默认折叠。

iPhone / iPad 没有 iOS 安装包，使用网页版 / PWA：Safari 打开 <https://jingji-dadan.go.altare.global>，点「分享 → 添加到主屏幕」。网页版与安卓 App 登录同一账号可同步账本。

管理端登录增加服务器端安全验证：指定负责人账号在未登记设备上登录时，需要填写完整的微信号、QQ 邮箱和手机号后四位；在登记设备上通过设备信息自动识别后可免填。验证资料只以哈希形式保存在服务器配置中，不写入网页、安装包或公开文档。负责人账号不会出现在管理员用户列表、用户详情或登录返回的账号名中。管理端 APK 会请求电话状态权限用于读取设备标识，权限被拒绝时自动回退到填写三项验证资料。

管理端需要单独安装，登录后使用底部 5 栏导航（概览 / 订单 / 商城 / 用户 / 系统），订单、商城等通过上方子功能栏切换。商城相关功能包括：

- 合作入驻申请：联系人、联系方式、合作类型、说明、提交账号、提交时间；可标记已处理或恢复待处理。
- 商城预约订单：下单账号、商品、数量、联系方式、备注、状态。
- 微信扫码入口：展示商城入口二维码，可打开商城或下载二维码；扫码后进入用户端商城，游客可浏览，预约下单需要登录。

线上管理员账号和密码由 `admin_setup.txt` 首次启动时生成；该文件不要上传到网页目录。

## 本地运行

```bash
mkdir -p /tmp/dadan-data/www
cp app/index.html app/style.css app/logic.js app/app.js \
   app/open.html app/manifest.webmanifest app/icon-192.png app/icon-512.png \
   app/apple-touch-icon.png app/robots.txt app/support-contact-qr.png \
   app/mall.html app/mall-qr.png app/share-cover.png /tmp/dadan-data/www/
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
4. 把主 App APK 以 base64 上传到 `/data/binary/downloads/jingji-dadan-1.9.0.apk.b64`（启动时自动还原到 `/data/www/downloads/`），并上传 `/data/app_guard.key` 与 `/data/admin_owner_guard.json`（只上传哈希配置，不要上传真实验证资料），再更新 `/data/release.json`：

   ```json
   {
    "version": "1.9.0",
    "versionCode": 13,
    "apkUrl": "/downloads/jingji-dadan-1.9.0.apk?v=1.9.0",
    "apkName": "jingji-dadan-1.9.0.apk",
     "notes": "本次更新内容",
     "publishedAt": "2026-12-15T00:00:00Z",
     "sha256": "安装包 SHA256",
     "allowedReleases": [
       {
        "version": "1.9.0",
        "versionCode": 13,
        "sha256": "7a738a92bbc07f62f70037cdfdfb690807deb6839089d27ddc81019d26f7424b",
        "apkUrl": "/downloads/jingji-dadan-1.9.0.apk?v=1.9.0"
       }
     ]
   }
   ```

5. 重启服务器并检查 `/api/health`、`/api/meta`、`/api/version`、`/api/market/prices`、`/open`、`/mall` 和 `/admin`。
6. **不要上传 `admin_setup.txt`，也不要将管理端 APK 放到公开下载目录。** 管理端 APK 单独交付给管理员。

> `allowedReleases` 只保留当前允许启动的版本；旧版本必须从这里移除后才会被服务器拒绝。Altare 的 `files put` 会替换非 UTF-8 字节，不能直接上传 APK / PNG。先本地转为 base64（保持无换行），上传到 `/data/binary/<相对 /data/www 的路径>.b64`；服务启动时会自动还原到 `/data/www`。图标和 APK 的 URL 带 `?v=版本号`，避免旧 CDN 缓存。`server.py` 本身和文本文件可直接上传。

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

`tools/build_apk.sh` 输出 `dist/jingji-dadan-1.9.0.apk`；`tools/build_admin_apk.sh` 输出 `dist/jingji-dadan-admin-1.09.apk`。

## 开源许可

[MIT License](./LICENSE)

## 作者

xihayyy · 仓库：[xihayyy/jingji-dadan](https://github.com/xihayyy/jingji-dadan)
