# Web Ink

**在 Chrome 本机为网页和 PDF 划重点、写笔记。无需账号，标注不上传。**

[下载预览版](https://github.com/Kinono1/web-ink/releases) · [English](README.en.md) · [使用说明与支持范围](docs/USAGE.zh-CN.md) · [隐私说明](PRIVACY.md)

![Web Ink PDF 选区标注](docs/images/v032-pdf-selection.png)

## 安装：第一次使用

1. 从 Releases 下载 `web-ink-<版本>-chrome.zip`。解压后得到 `web-ink` 文件夹，将它放在固定位置；版本号只保留在 ZIP 文件名中。
2. 打开 `chrome://extensions`，开启开发者模式，点击 **加载已解压的扩展程序**，选择包含 `manifest.json` 的 `web-ink` 文件夹。
3. 打开普通网页，点击 Chrome 工具栏的 Web Ink，按提示授权网页访问。选中文字后，可从侧栏选择颜色或添加笔记；也可在设置中开启自动提醒，让当前网页和新网页选字后直接显示工具条。

Chrome 120 起支持网页标注，PDF 阅读器要求 Chrome 125 或更高。当前为预览版；源码、本机开发构建和公开下载包可能不同，请在 **资料库 → 设置与数据** 查看版本与构建标识。每个发布包的实际验收范围见 Release 说明。

## 更新：保留原来的安装目录

1. 在 **资料库 → 设置与数据** 下载 JSON 备份。超过单份限额时，选 **下载分卷备份**。
2. 解压新版本，将 `web-ink` 文件夹**里面的文件和子文件夹**复制到原安装目录，替换同名文件。不要把整个 `web-ink` 再套进原目录。如果旧版安装文件夹带版本号，继续保留原来的名称和路径。
3. 在 `chrome://extensions` 找到 Web Ink，点击该扩展的 **重新加载**，重新打开侧栏。若浏览器拒绝重新注入当前网页，按提示刷新该页后重试。

**不要卸载旧扩展：卸载会删除本地数据。** 保持同一个浏览器 profile 和安装目录；不要把源码目录当作扩展安装目录。

本项目开发者只在主检出运行更新命令。Chrome 当前加载的目录保留为 `.output/chrome-mv3`；构建暂存到 `.build-output/chrome-mv3`，安装收据和恢复备份保存在 `.local-install/`。已确认的旧安装先运行一次 `npm run register:local`，核对现有身份、文件和旧收据后登记；随后运行 `npm run update:local`。更新只接受干净提交对应的构建，逐文件覆盖并核对哈希，失败会回滚。linked worktree 在构建和写入前会被拒绝。首次安装仍由上面的步骤明确选择目录。

## 日常使用

- **网页高亮与笔记：** 选中文字后选择颜色；点击已有标注可查看笔记、删除，删除后可撤销。
- **自定义外观：** 在「设置与数据」调整悬浮铅笔大小（40–64px）和默认高亮颜色。Apple 五色保留；选择五色之外的自定义色后，侧栏会增加独立色块，不会更改已有标注。
- **控制选区提示：** 「自动显示标注工具」默认关闭。开启后，已授权的当前网页和新网页选字即可显示工具条；手动关闭的页面与暂停的网站保持关闭。关闭自动提醒后，仍可通过笔按钮或侧栏手动标注，已有记录保留。
- **快捷标注与专注阅读：** 选区可使用可编辑的颜色／标签预设；PDF「更多 → 专注阅读」收起顶栏，保留翻页、标注和退出入口。
- **图片绘制（待开发）：** 侧栏保留入口，但暂不可点击。已有图片标注和笔记继续保留。
- **PDF：** 点击纸张右下角的笔按钮，选择 **用 Web Ink 标注当前 PDF**；没有笔按钮时，从 Chrome 工具栏打开 Web Ink 侧栏。已打开 IEEE PDF 时使用同一入口：先在原页面读取并校验，成功后才切换；读取失败保留原页面，可查看原因或重试。只有论文信息或下载链接时，先在 IEEE 打开全文。文件在当前标签页打开，选中文字后选择颜色或添加笔记，记录统一放在现有侧栏。**返回原阅读器**回到原地址。无法直接读取的来源仍可选择已下载文件。
- **分享带标注的 PDF：** 原文件标记和笔记可在侧栏只读查看；新增标注后，从阅读器「更多」导出独立 PDF，原文件不覆盖。也可导出当前文件的 AI 笔记快照。
- **找回与导出。** 可直接打开本地资料库和设置，从文档或搜索结果找回标注。打开 PDF 标注可跳回原页和标注位置。资料库可导出筛选结果，侧栏可导出当前页的 Markdown。 [资料库与备份说明](docs/USAGE.zh-CN.md#存储备份与升级)
- **PDF 版本变化：** 提示旧版本标注时，可按需查找文字或框选区域，核对后复制旧笔记到新文件；旧记录不会删除，也不会自动绑定到新文件。

数据仅保存在当前浏览器。重新选择原来的本地 PDF 可恢复标注和阅读位置，PDF 原文件不会存入资料库。阅读位置与悬浮按钮位置是本机偏好，不进入 JSON 标注备份。回程会话在浏览器重启或扩展 Reload 后可能失效，此时提供 PDF 来源或重新选文件入口。没有跨设备同步；清理浏览器数据或更换设备前请先导出。

## 让大模型读取标注

从 **设置与数据 → 下载 JSON** 导出快照，使用仓库中的 [web-ink-annotations skill](skills/web-ink-annotations/SKILL.md) 查询该文件。它支持关键词、标签、创建时间和标注 ID，保留原文地址、摘录、笔记及 PDF 页码。只读你指定的 JSON，不访问 Chrome profile、不联网、不写回；模型获得的是导出摘录，不是全文。包内含查询脚本和测试，本轮不自动安装 skill，也没有实时 MCP。

## 支持边界

支持普通网页文字、已有图片标注，以及基础 PDF 文字和区域标注。iframe、网页自身 Shadow DOM、canvas、浏览器内部页不属于网页标注范围。PDF 单文件上限 50 MiB；不支持 OCR 或修改 PDF 原文件。普通在线 PDF 使用公开 HTTPS 读取；IEEE 支持明确操作启用的同源登录会话读取，不泛化到其他网站。登录、跳转或密码加密文档的边界请参考[详细说明](docs/USAGE.zh-CN.md)。

## 项目结构

```text
entrypoints/       扩展入口与页面
src/
  background/      后台消息、存储和 PDF 请求
  content/         网页交互与标注引擎
  core/            共用数据模型、校验与定位
  pdf/             PDF 阅读、标注与导出
  ui/              侧栏、资料库与设置
tests/             单元测试与浏览器回归
scripts/           构建、安装和发布工具
docs/              产品、设计和使用说明
skills/            只读标注查询 skill
```

[模块边界与内部 API](docs/ARCHITECTURE.md) · [代码审查与技术债](docs/CODE-AUDIT.md)

## 开发与验证

在仓库根目录使用 Node.js 24.15.0 或 `package.json` 支持的版本。运行 `npm ci` 后，使用 `npm run dev` 启动 WXT 开发模式。手动验证时运行 `npm run build`，在测试用 Chrome 配置文件的扩展页面加载 `.build-output/chrome-mv3`。正式安装和更新按[发布流程](docs/RELEASING.md)执行。

提交前可运行以下检查。

```sh
npm ci
npm run check
npm run lint
npm run test:coverage
npm run test:skill
npm run test:bulk
npm run test:release
npm run test:benchmark:tools
npm run build
npm run test:e2e
npm run test:benchmark
npm run zip
```

`npm run test:coverage` 同时运行单元测试，统计 `src/` 和 `entrypoints/`；行覆盖率门槛为 85%，语句为 80%，函数为 75%，分支为 70%。报告默认写入 `coverage/`，可用 `WEB_INK_COVERAGE_DIR` 指定临时目录。只运行单元测试时使用 `npm test`。

`npm run test:benchmark` 使用合成网页、万条标注和最高 1000 页 PDF，在独立临时 profile 中测量。CI 检查样本数量、最多 3 个页面 canvas，以及关闭文档后没有残留 PDF worker。耗时和 GC 后的主页面堆大小供同环境比较；主页面堆不代表整个浏览器内存，耗时也不作为跨机器的固定门槛。运行基准时避免同时构建或测试。

完整浏览器回归使用 Playwright Chromium，需要两份已核验的旧构建。`WEB_INK_OLD_BUILD` 指向校验过的 v0.3.0 解压包，`WEB_INK_RELOAD_OLD_BUILD` 指向提交 `d37555855f4d3f8cec0bbd27d28de8afa12f49fc` 的 v0.3.1 构建。CI 自动准备，缺少基线时会失败。本地缺少基线时，对应测试会跳过并给出提示。准备方法见[发布流程](docs/RELEASING.md)。

**清理构建产物：** 清理超过七天的暂存 ZIP 和校验文件，不清理安装目录、恢复备份或浏览器 profile：

```sh
npm run clean:artifacts
```

`npm run build` 会检查运行入口、静态资源引用及 PDF 资源，并生成 `runtime-integrity.json`。安装和打包前会逐项核对文件清单与哈希，缺失、修改或多出的文件都会被拒绝。旧版完整安装目录仍可升级。

`npm run zip` 只归档已构建且通过完整性检查的运行文件，并验证压缩包内容和 SHA-256，不会再次构建。发布必须来自干净、已验收的提交；构建信息中的时间是可复现构建基准时间。

[验证记录](docs/VALIDATION.md) · [性能及测量边界](docs/PERFORMANCE.md) · [发布流程](docs/RELEASING.md) · [第三方许可](THIRD_PARTY_NOTICES.md)

[产品定位](docs/PRODUCT.md) · [设计规范](docs/DESIGN.md) · [贡献指南](.github/CONTRIBUTING.md)

## 许可

[MIT](LICENSE)。
