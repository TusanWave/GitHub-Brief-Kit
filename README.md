# GitHub Brief Kit

**简体中文** · [English](README.en.md)

**把 GitHub 仓库动态做成一份可直接分享的项目简报。**

GitHub Brief Kit 实时读取 PR、Issues、版本更新和仓库统计，生成一张 PNG 海报和配套文案。每个仓库都可以独立选择栏目，并自定义背景、字体和液态玻璃卡片。

支持本地生成、从 GitHub Actions 下载成品，也能在 QQ 群里用指令按需生成。提供中英文简报，整个流程无需 AI。

![GitHub Brief Kit 中文生成示例](docs/example.zh-CN.png)

[桌面版](#桌面版) · [本地生成](#本地生成) · [GitHub Actions](#github-actions) · [QQ 机器人](#qq-机器人) · [自定义](#自定义)

## 桌面版

打开 [GitHub Releases](https://github.com/TusanWave/GitHub-Brief-Kit/releases)，在 **Assets** 中下载对应系统的包。macOS 解压后打开应用，Windows 运行 .exe，Linux 给 .AppImage 添加执行权限后运行。首次打开已预填公开示例仓库，内置思源宋体和思源黑体，点击「生成简报」即可预览并导出。也可直接粘贴 GitHub 仓库链接，或在设置里改用自己的字体和背景。构建产物未签名。

## 本地生成

安装 Node.js 22 或更新版本。在项目目录执行：

```sh
npm ci
cp brief.example.json brief.config.json
npm run brief -- --locale zh-CN BR
```

Windows PowerShell 中用 `Copy-Item brief.example.json brief.config.json` 复制配置。

打开 `dist/brief.png` 和 `dist/caption.txt`。示例使用公开的 `nodejs/node`。修改 `brief.config.json` 中的 `repo` 即可换仓库。可以在 `projects` 下添加多个项目，例如 `app` 和 `backend`，再用 `npm run brief -- backend BR` 选择。用 `--out dist/backend` 可以指定输出目录。

公开仓库可匿名读取。遇到 GitHub 限流时，可以通过进程环境提供 `GITHUB_TOKEN`。私有仓库需要具有目标仓库读取权限的令牌，且生成的图文会包含私有仓库内容。配置 QQ 群前请确认群成员有权查看。

## GitHub Actions

1. Fork 这个项目。打开 fork 的 **Actions** 页面，有启用提示时先启用工作流。
2. 选择 **Generate a brief → Run workflow**。填入目标仓库 `owner/repo`、语言（中文选 `zh-CN`）和指令（如 `BR IS RL`）。
3. 工作流结束后打开本次运行，从 **Artifacts** 下载 `github-brief`，解压即可看到 PNG 和文案。

默认工作流适用于公开仓库。需要自定义外观时，把可公开的主题和相对路径资源放进 fork，修改 `brief.example.json` 里的主题。

## 自定义

| 配置 | 用途 |
| --- | --- |
| `locale` | `en`（默认）或 `zh-CN`，支持全局或按项目设置，也可通过 `--locale` 临时切换 |
| `name` | 海报抬头和文案署名，默认使用仓库名 |
| `repo` | GitHub 的 `owner/repo` |
| `prAuthor` | 可选，按 GitHub 用户名筛选 PR |
| `sections` | `BR` 默认生成的栏目及排列顺序 |
| `limits` | 综合海报里各栏目最多显示几项，支持 1–7 |
| `captionPrefix` | 文案开头的自定义纯文本 |
| `theme.background` | PNG 或 JPEG 路径。设为 `null` 使用内置渐变 |
| `theme.fontFiles` | 自定义 TTF 或 OTF 文件路径数组 |
| `theme.titleFont`、`cardFont`、`brandFont` | 对应标题、玻璃卡片内容及品牌文字的字体家族名 |
| `theme.tint`、`page` | 卡片染色及页面底色 |
| `theme.blur`、`radius`、`glassOpacity` | 背景模糊强度、卡片圆角、卡片染色透明度 |
| `theme.timeZone` | 海报时间的 IANA 时区 |

图片和字体路径相对于配置文件。可以把自己的素材放在 `custom/`。字体名称填字体查看器里的家族名，例如 `Noto Serif SC`，文件路径仍要放进 `fontFiles`。渲染默认安装了思源宋体和思源黑体，在其他操作系统和云函数里也能显示中文。请使用你有权用于生成和分享的图片与字体。

```json
{
  "background": "custom/sky.jpg",
  "fontFiles": ["custom/MyFont.ttf"],
  "titleFont": "My Font",
  "cardFont": "Noto Serif SC",
  "tint": "#193A5E",
  "blur": 10
}
```

## 指令

| 指令 | 内容 |
| --- | --- |
| `BR` | 综合简报，使用项目配置的栏目 |
| `BR IS RL` | 仅生成 Issues 和版本更新，按传入顺序 |
| `PR M 3` | 最近更新的 3 个已合并 PR。也支持 `A` 全部、`O` 开放、`C` 已关闭且未合并 |
| `IS O 3` | 最近更新的 3 个开放 Issue。也支持 `A` 全部、`C` 已关闭 |
| `RL 2` | 最近发布的 2 个版本，包含预发行 |
| `OV` | Stars、Forks、开放 Issue 和 PR 数 |
| `PI` | 项目信息 |
| `H` | 显示帮助 |

命令不区分大小写。在 QQ 群里先 @ 机器人，再输入指令。多个仓库可以写成 `@机器人 backend BR`。

## QQ 机器人

先在 [QQ 开放平台](https://q.qq.com/qqbot/) 创建机器人，在开发设置取得 AppID 和 AppSecret，并将机器人加入要接收简报的群。完成上面的本地配置后，可以选择 CloudBase、自己的 Node.js 主机或 Docker 部署 Webhook。

### CloudBase

1. 创建腾讯云 CloudBase 环境，复制环境 ID。首次运行 CLI 时按页面提示登录授权。
2. 将 QQ 应用 ID、AppSecret 和 CloudBase 环境 ID 设置为环境变量。密钥只通过本地环境和云函数环境变量传递。可把下列变量保存在本地 `.env.local`，然后执行下面的命令。请勿提交此文件。

   ```sh
   # .env.local
   CLOUDBASE_ENV=你的环境ID
   CLOUDBASE_ROUTE=/github-brief
   QQ_APP_ID=你的机器人AppID
   QQ_APP_SECRET=你的机器人AppSecret
   QQ_SETUP_CODE=自己生成的一次性随机码
   # QQ_GROUP_OPENIDS=已知的群OpenID，多个用英文逗号隔开
   # GITHUB_TOKEN=可选的GitHub令牌
   ```

   ```sh
   set -a
   . ./.env.local
   set +a
   npm run deploy:cloudbase
   ```

3. 在 CloudBase 的 HTTP 网关复制默认域名和路由，拼成完整回调地址。在 QQ 开放平台的「事件订阅」填写该地址，并开启 `GROUP_AT_MESSAGE_CREATE`（群聊中 @ 机器人）。 [QQ 回调文档](https://bot.q.qq.com/wiki/develop/api-v2/dev-prepare/interface-framework/event-emit.html)
4. 如果还不知道群 OpenID，在目标群输入 `@机器人 ID <一次性随机码>`，然后在 CloudBase 函数日志里查 `QQ_GROUP_OPENID`。把日志中的值填到 `QQ_GROUP_OPENIDS`，删除 `QQ_SETUP_CODE`，新开终端载入更新后的 `.env.local` 再部署一次。更新时可省略 `CLOUDBASE_ROUTE`，现有网关路由仍可用。
5. 在群里试 `@机器人 H`，再试 `@机器人 BR`。机器人先发文案，再发海报。部署成功后由云函数处理，电脑可以关机。

程序会验证 QQ 的事件签名，并仅响应允许列表中的群。CloudBase 是否收费取决于你的套餐、额度和超额设置。

### 自建 Node.js 或 Docker

Node.js 主机完成本地配置后，载入上面的 `.env.local`，运行 `npm start`。Docker 可直接在项目目录运行：

```sh
docker build -t github-brief-kit .
docker run --rm -p 9000:9000 --env-file .env.local \
  -e BRIEF_CONFIG=/config/brief.config.json \
  -v "$PWD:/config:ro" github-brief-kit
```

这两种方式都需要把你自己的公网 HTTPS 地址反向代理到服务端口（默认 `9000`）。用浏览器打开回调地址，服务就绪时会显示 `{"ok":true,"service":"github-brief-kit"}`。然后按 CloudBase 第 3–5 步配置 QQ 事件和验收。自建服务通过进程或容器日志读取群 OpenID，更新环境变量后重启进程或容器即可。

### 群里没有回复

先确认 `GROUP_AT_MESSAGE_CREATE` 已订阅，群 OpenID 在 `QQ_GROUP_OPENIDS` 里，并用 QQ 的 @ 菜单选中机器人。再发 `H` 测试事件和文字回复，随后用 `BR` 测试 GitHub 读取和图片上传。步骤失败时查看云函数日志、进程日志或 `docker logs`。

## 开发与验证

`npm test` 验证多仓库命令、GitHub 取数、海报渲染与 QQ 回调。包含的字体各自按 SIL Open Font License 分发，项目代码按 MIT 分发。
