# GitHub Brief Kit

**简体中文** · [English](README.en.md)

**把 GitHub 仓库动态做成一份可直接分享的项目简报。**

GitHub Brief Kit 实时读取 PR、Issues、版本更新和仓库统计，生成一张 PNG 海报和配套文案。每个仓库都可以独立选择栏目，并自定义背景、字体和液态玻璃卡片。

支持本地生成、从 GitHub Actions 下载成品，也能在 QQ 群里用指令按需生成。提供中英文简报，整个流程无需 AI。

![GitHub Brief Kit 中文生成示例](docs/example.zh-CN.png)

## 本地生成

安装 Node.js 22 或更新版本。在项目目录执行：

```sh
npm ci
cp brief.example.json brief.config.json
npm run brief -- --locale zh-CN BR
```

打开 `dist/brief.png` 和 `dist/caption.txt`。示例使用公开的 `nodejs/node`。修改 `brief.config.json` 中的 `repo` 即可换仓库。可以在 `projects` 下添加多个项目，例如 `app` 和 `backend`，再用 `npm run brief -- backend BR` 选择。用 `--out dist/backend` 可以指定输出目录。

公开仓库可匿名读取。遇到 GitHub 限流时，可以通过进程环境提供 `GITHUB_TOKEN`。私有仓库需要具有目标仓库读取权限的令牌，且生成的图文会包含私有仓库内容。配置 QQ 群前请确认群成员有权查看。

也可在 GitHub fork 中使用 **Actions → Generate a brief → Run workflow**，选择仓库和语言，再下载生成的海报及文案。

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

## 部署到 QQ

1. 在腾讯云 CloudBase 创建环境，准备一个可公网访问的 HTTPS HTTP 云函数路由。第一次运行 CLI 时按页面提示登录授权。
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

## 开发与验证

`npm test` 验证多仓库命令、GitHub 取数、海报渲染与 QQ 回调。包含的字体各自按 SIL Open Font License 分发，项目代码按 MIT 分发。
