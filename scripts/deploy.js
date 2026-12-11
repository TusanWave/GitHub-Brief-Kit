const { chmodSync, cpSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { basename, join, relative, resolve } = require("node:path");
const { spawnSync } = require("node:child_process");
const { loadConfig } = require("../config");

function main() {
  const { CLOUDBASE_ENV, CLOUDBASE_ROUTE, QQ_APP_ID, QQ_APP_SECRET, QQ_GROUP_OPENIDS, QQ_SETUP_CODE, GITHUB_TOKEN } = process.env;
  if (!CLOUDBASE_ENV || !QQ_APP_ID || !QQ_APP_SECRET || (!QQ_GROUP_OPENIDS && !QQ_SETUP_CODE)) {
    throw Error("Set CLOUDBASE_ENV, QQ_APP_ID, QQ_APP_SECRET, and either QQ_GROUP_OPENIDS or QQ_SETUP_CODE.");
  }
  if (CLOUDBASE_ROUTE && !/^\/[a-z0-9][a-z0-9/-]*$/i.test(CLOUDBASE_ROUTE)) throw Error("Invalid CLOUDBASE_ROUTE.");
  const sourceConfig = resolve(process.env.BRIEF_CONFIG || "brief.config.json");
  const config = loadConfig(sourceConfig);
  const root = resolve(__dirname, "..");
  const stage = mkdtempSync(join(tmpdir(), "github-brief-kit-"));
  try {
    const name = "githubBriefKit";
    const dir = join(stage, "functions", name);
    mkdirSync(dir, { recursive: true });
    for (const file of ["assets", "locales", "commands.js", "config.js", "i18n.js", "index.js", "node_modules",
      "package.json", "package-lock.json", "report.js", "scf_bootstrap"]) {
      cpSync(join(root, file), join(dir, file), { recursive: true });
    }
    chmodSync(join(dir, "scf_bootstrap"), 0o755);
    for (const [key, project] of config.projects) {
      const files = join(dir, "custom", key);
      mkdirSync(files, { recursive: true });
      const copyAsset = (path, id) => {
        const target = join(files, id + "-" + basename(path));
        cpSync(path, target);
        return relative(dir, target);
      };
      if (project.theme.background) project.theme.background = copyAsset(project.theme.background, "background");
      project.theme.fontFiles = project.theme.fontFiles.map((path, i) => copyAsset(path, i));
    }
    writeFileSync(join(dir, "brief.config.json"), JSON.stringify({
      defaultProject: config.defaultProject, projects: Object.fromEntries(config.projects),
    }), { mode: 0o600 });
    const envVariables = { QQ_APP_ID, QQ_APP_SECRET };
    if (QQ_GROUP_OPENIDS) envVariables.QQ_GROUP_OPENIDS = QQ_GROUP_OPENIDS;
    if (QQ_SETUP_CODE) envVariables.QQ_SETUP_CODE = QQ_SETUP_CODE;
    if (GITHUB_TOKEN) envVariables.GITHUB_TOKEN = GITHUB_TOKEN;
    writeFileSync(join(stage, "cloudbaserc.json"), JSON.stringify({
      envId: CLOUDBASE_ENV, functionRoot: "functions",
      functions: [{ name, memorySize: 1024, timeout: 30, envVariables }],
    }), { mode: 0o600 });
    const args = ["--yes", "--package=@cloudbase/cli@3.10.0", "tcb", "fn", "deploy", name,
      "--httpFn", "--install-dependency", "false", "--force", "--json"];
    if (CLOUDBASE_ROUTE) args.push("--path", CLOUDBASE_ROUTE);
    const env = { ...process.env };
    for (const key of Object.keys(envVariables)) delete env[key];
    const result = spawnSync("npx", args, { cwd: stage, env, encoding: "utf8", timeout: 180000 });
    if (result.error) throw result.error;
    const output = Object.values(envVariables).reduce((text, secret) => text.replaceAll(secret, "[hidden]"),
      (result.stdout ?? "") + (result.stderr ?? ""));
    console.log(output.trim());
    if (result.status !== 0 || !/"status"\s*:\s*"success"/.test(result.stdout)) throw Error("CloudBase did not confirm a successful deployment.");
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
