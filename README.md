# GitHub Brief Kit

**English** · [简体中文](README.zh-CN.md)

**Turn GitHub activity into a brief people can read and share.**

GitHub Brief Kit generates a PNG poster and a matching caption from live pull requests, issues, release notes, and repository stats. Choose the sections you want and customize the background, typography, and glass cards for each repository.

Generate a brief locally, download it from GitHub Actions, or request it from a QQ group bot. Supports English and Simplified Chinese and runs without an AI service.

![English project brief generated for Node.js](docs/example.png)

## Quick start

Install [Node.js 22 or later](https://nodejs.org/). From the project folder:

```sh
npm ci
npm run brief -- --config brief.example.json BR
```

Open `dist/brief.png` and `dist/caption.txt`. The example reads `nodejs/node`. To use your own repository, copy `brief.example.json` to `brief.config.json`, set `repo` to your `owner/repo`, and run `npm run brief -- BR`. On Windows, use Explorer to copy the file or run `Copy-Item brief.example.json brief.config.json` in PowerShell.

Public repositories can be read anonymously. Set the `GITHUB_TOKEN` environment variable for higher API limits or to read a private repository with a token that has access. Keep credentials out of the configuration file. Anyone who can access the generated artifact or destination chat can see the included repository data.

## Generate from GitHub Actions

Fork the project, enable Actions in your fork, and choose **Actions → Generate a brief → Run workflow**. Enter a repository, language, and command. Download **github-brief** from the run's **Artifacts** area. The workflow uses the fork's read-only GitHub token and can read public repositories. To apply your own theme, commit a shareable example configuration and its assets to your fork and adjust the workflow to use them.

## Commands

| Command | Output |
| --- | --- |
| `BR` | Project brief with the configured sections |
| `BR IS RL` | Issues and release notes, in that order |
| `PR M 3` | Three recently updated merged pull requests. Filters are `A` (all), `O` (open), `M` (merged), and `C` (closed without merging) |
| `IS O 3` | Three recently updated open issues. Also supports `A` (all) and `C` (closed) |
| `RL 2` | Two most recently published releases, including pre-releases |
| `OV` | Stars, forks, open issues, and open pull requests |
| `PI` | Repository information |
| `H` | Command help |

Commands are case-insensitive. Counts range from 1 to 7. Prefix any command with a project alias to switch repositories, for example `backend BR`.

## Configuration

An example with two projects:

```json
{
  "locale": "en",
  "defaultProject": "frontend",
  "projects": {
    "frontend": {
      "repo": "vitejs/vite",
      "sections": ["OV", "RL", "PR"],
      "limits": { "RL": 2, "PR": 3 },
      "theme": {
        "timeZone": "America/New_York",
        "background": "custom/sky.jpg",
        "fontFiles": ["custom/MyFont.ttf"],
        "titleFont": "My Font",
        "tint": "#214365",
        "blur": 10
      }
    },
    "backend": {
      "repo": "nodejs/node",
      "locale": "zh-CN",
      "theme": { "timeZone": "Asia/Shanghai" }
    }
  }
}
```

| Setting | Description |
| --- | --- |
| `locale` | English (`en`, default) or Simplified Chinese (`zh-CN`). Set it globally, per project, or override it for a CLI run with `--locale` |
| `name` | Poster brand and caption byline. Defaults to the repository name |
| `prAuthor` | Optional GitHub username filter for PRs |
| `sections`, `limits` | Section order and item counts for `BR` |
| `captionPrefix` | Optional plain text above the caption |
| `theme.background` | PNG or JPEG. Defaults to the built-in gradient |
| `theme.fontFiles` | TTF/OTF files loaded by the renderer |
| `theme.titleFont`, `cardFont`, `brandFont` | Font family names for each part of the poster. Noto Serif SC and Noto Sans SC are bundled |
| `theme.tint`, `page` | Glass tint and page colors |
| `theme.blur`, `radius`, `glassOpacity` | Background blur, corner radius, and tint opacity |
| `theme.timeZone` | IANA time zone, such as `Europe/Berlin`. Defaults to UTC |

Asset paths are relative to the configuration file. Locale settings apply to generated labels, dates, counts, captions, help, and bot replies. GitHub titles and release notes keep their original wording. Add a font with suitable glyph coverage when your repository uses scripts beyond those covered by the bundled fonts.

## QQ bot deployment

The webhook can run on [Tencent CloudBase](README.zh-CN.md#部署到-qq) or any Node.js host with a public HTTPS endpoint. Set `QQ_APP_ID`, `QQ_APP_SECRET`, and `QQ_GROUP_OPENIDS` (comma-separated group IDs). Set `BRIEF_CONFIG` if the config has a different path. Run `npm start` and forward HTTPS to port 9000, or configure `PORT`.

For a container deployment:

```sh
docker build -t github-brief-kit .
docker run --rm -p 9000:9000 --env-file .env.local \
  -e BRIEF_CONFIG=/config/brief.config.json \
  -v "$PWD:/config:ro" github-brief-kit
```

Set the QQ callback URL in the QQ developer console and subscribe to `GROUP_AT_MESSAGE_CREATE`. In an allowed group, mention the bot and send `H` to see the commands or `BR` to request a brief. See the [QQ webhook documentation](https://bot.q.qq.com/wiki/develop/api-v2/dev-prepare/interface-framework/event-emit.html).

## Contributing

Run `npm test` to check command parsing, report generation, localization, and signed QQ callbacks. Translation strings live in [locales](locales/). To add a language, copy `en.json`, translate its values while preserving placeholders, and register the locale in [i18n.js](i18n.js). Verify both a caption and a rendered poster with the new locale.

Code is available under the [MIT License](LICENSE). The bundled fonts are distributed under their respective SIL Open Font Licenses in [assets](assets/).
