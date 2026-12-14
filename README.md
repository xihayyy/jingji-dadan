# 鲸记·打单

一个人用的王者荣耀代练收入账本，Android App，数据全部保存在本机。

> 只记代练收入，按接单人、渠道、接单来源、项目分类整理；内置自动手续费、周报/月报、自定义查询、优惠券抵扣和备份。

## 下载

**最新版本：v1.2.1**

- [下载 APK（GitHub Releases）](https://github.com/xihayyy/jingji-dadan/releases/latest)
- [v1.2.1 直接下载](https://github.com/xihayyy/jingji-dadan/releases/download/v1.2.1/jingji-dadan-1.2.1.apk)

安装方式：在手机浏览器下载 APK 后点开安装。当前版本与旧版本使用同一签名，可覆盖升级。

SHA256（v1.2.1 安装包）：

```text
e5dc18c848100996872fafcd9684b36256ba15bb21179a9151984a0061132086
```

## 功能

- 记一笔收入：接单人、日期、数量、渠道、代练项目、订单总金额
- **渠道**：公共频道 / 优选频道 / 内部频道，默认公共频道
- **自动手续费**：选好项目、渠道并填写订单总金额后自动计算，不再手填；优惠券只抵扣手续费、不找零
- **接单来源**：代练通 / 私人单 / 代练妈妈 / 其他渠道，会记住上次选择
- 代练区手续费：20 元以下 1 元；20–50 元公共/优选 4 元、内部 1 元；50 元起每 50 元一档递增（公共/优选 5 元起、内部 2 元起），单笔封顶 20 元
- 王者标类手续费：按订单总金额 5% 计算，最低 5 元，不封顶
- 代练项目可自定义，内置「万战」「标类」等预设
- 接单人可自由新增、改名，支持 6 种颜色
- 优惠券只抵扣手续费，不找零，历史订单保留当时的抵扣快照
- 市场价区间参考，自定义项目时可按中位价填入收入
- 周报 / 月报切换，支持上一周、下一周
- 自定义查询：关键词、日期、接单人、渠道、接单来源
- 订单作废：红叉、删除线，不计入统计，可恢复
- 导出 / 导入 JSON 备份
- **应用内检查更新**：访问本仓库的 GitHub Releases，自动检查（默认开启，每天一次），发现新版本可在 App 内下载
- 关于页：开源仓库、MIT 许可、给项目点个 Star

## 数据与隐私

- 账本数据只保存在手机本机的 WebView localStorage 中，不上传服务器。
- App 联网只用于：检查 GitHub Releases 最新版本、下载更新安装包、打开 GitHub 链接。
- 更新包下载到系统「下载」目录，安装由系统下载管理器的通知完成。
- 换手机前请先在「我的 → 数据与备份」中导出 JSON 备份。

## 技术栈与构建

- 前端：原生 HTML / CSS / JavaScript，无框架
- Android：原生 WebView 壳，assets 通过本地拦截加载
- 构建：`aapt` + `javac`/`ecj` + `dx` + `apksigner`

```bash
npm install
node tests/logic.test.js
node tests/dom.test.js
bash tools/build_apk.sh
```

输出文件：`dist/jingji-dadan-1.2.1.apk`。构建依赖 Android SDK 的平台 jar、build-tools `dx`、JDK 和 `tools/vendor` 里的 apksigner。

> 签名密钥需要自行保留在 `android/signing/`，已在 `.gitignore` 中排除；GitHub 仓库里不包含任何私钥。

更新源配置在 `app/app.js` 顶部：

```js
var GITHUB_OWNER = 'xihayyy';
var GITHUB_REPO = 'jingji-dadan';
```

发布新版本时，在 GitHub 创建 tag（如 `v1.2.1`）和 Release，并上传名为 `*.apk` 的安装包；App 会读取 `releases/latest` 的 `tag_name` 和 APK asset。

## 开源许可

[MIT License](./LICENSE)

## 作者

xihayyy · 仓库：[xihayyy/jingji-dadan](https://github.com/xihayyy/jingji-dadan)
