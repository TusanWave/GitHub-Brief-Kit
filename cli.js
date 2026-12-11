const { parseArgs } = require("node:util");
const { mkdir, writeFile } = require("node:fs/promises");
const { join } = require("node:path");
const { loadConfig } = require("./config");
const { selectCommand, help } = require("./commands");
const { createReporter } = require("./report");

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      config: { type: "string" },
      out: { type: "string", default: "dist" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log("npm run brief -- [项目别名] [指令] --out dist\n" + help);
    return;
  }
  const config = loadConfig(values.config);
  const scope = selectCommand(positionals.join(" ") || "BR", config);
  if (!scope || scope.help) {
    console.log(help);
    if (!scope || scope.invalid) process.exitCode = 1;
    return;
  }
  const reporter = createReporter(config.projects.get(scope.project));
  const report = await reporter.fetchReport(fetch, scope);
  const png = await reporter.poster(report);
  await mkdir(values.out, { recursive: true });
  await Promise.all([
    writeFile(join(values.out, "brief.png"), png),
    writeFile(join(values.out, "caption.txt"), reporter.caption(report) + "\n"),
  ]);
  console.log("已生成 " + join(values.out, "brief.png") + " 和 " + join(values.out, "caption.txt"));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
