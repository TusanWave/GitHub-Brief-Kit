const { parseArgs } = require("node:util");
const { mkdir, writeFile } = require("node:fs/promises");
const { join } = require("node:path");
const { loadConfig } = require("./config");
const { selectCommand } = require("./commands");
const { translate, format, resolveLocale } = require("./i18n");
const { createReporter } = require("./report");

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      config: { type: "string" },
      locale: { type: "string" },
      out: { type: "string", default: "dist" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    const { usage, help } = translate(values.locale);
    console.log(usage + "\n" + help.join("\n"));
    return;
  }
  const config = loadConfig(values.config);
  const scope = selectCommand(positionals.join(" ") || "BR", config);
  const project = config.projects.get(scope?.project ?? config.defaultProject);
  const locale = resolveLocale(values.locale ?? project.locale);
  const messages = translate(locale);
  if (!scope || scope.help) {
    console.log(messages.help.join("\n"));
    if (!scope || scope.invalid) process.exitCode = 1;
    return;
  }
  const reporter = createReporter({ ...project, locale });
  const report = await reporter.fetchReport(fetch, scope);
  const png = await reporter.poster(report);
  await mkdir(values.out, { recursive: true });
  await Promise.all([
    writeFile(join(values.out, "brief.png"), png),
    writeFile(join(values.out, "caption.txt"), reporter.caption(report) + "\n"),
  ]);
  console.log(format(messages.generated, { image: join(values.out, "brief.png"), caption: join(values.out, "caption.txt") }));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
