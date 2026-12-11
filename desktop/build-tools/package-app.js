const { cpSync, mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { join, resolve } = require("node:path");
const { tmpdir } = require("node:os");
const { build, Platform, Arch } = require("electron-builder");
const tooling = require("./package.json");

const root = resolve(__dirname, "../..");
const stage = mkdtempSync(join(tmpdir(), "brief-desktop-"));
const platform = { darwin: Platform.MAC, win32: Platform.WINDOWS, linux: Platform.LINUX }[process.platform];
const target = { darwin: ["zip"], win32: ["portable"], linux: ["AppImage"] }[process.platform];
const arch = { x64: Arch.x64, arm64: Arch.arm64 }[process.argv[2] || process.arch];
if (!platform || arch === undefined) throw Error("Unsupported desktop build target.");

async function main() {
  try {
    for (const file of ["assets", "locales", "commands.js", "config.js", "i18n.js", "report.js", "LICENSE"]) {
      cpSync(join(root, file), join(stage, file), { recursive: true });
    }
    for (const file of ["main.js", "preload.js", "index.html", "style.css", "app.js", "icon.png"]) {
      cpSync(join(root, "desktop", file), join(stage, "desktop", file), { recursive: true });
    }
    const upstream = require("../../package.json");
    cpSync(join(root, "node_modules/@resvg"), join(stage, "node_modules/@resvg"), { recursive: true });
    writeFileSync(join(stage, "package.json"), JSON.stringify({
      name: upstream.name, version: upstream.version, main: "desktop/main.js",
      description: "Generate shareable GitHub briefs.", author: "GitHub Brief Kit contributors",
      dependencies: upstream.dependencies,
    }));
    await build({
      projectDir: stage,
      targets: platform.createTarget(target, arch),
      publish: "never",
      config: {
        appId: "io.github.tusanwave.githubbriefkit",
        productName: "GitHub Brief Kit",
        icon: join(stage, "desktop", "icon.png"),
        electronVersion: tooling.devDependencies.electron,
        artifactName: "GitHub-Brief-Kit-${os}-${arch}.${ext}",
        npmRebuild: false,
        directories: { output: join(root, "dist/desktop") },
        mac: { identity: null, category: "public.app-category.developer-tools" },
        win: { signAndEditExecutable: false },
        linux: { category: "Development", maintainer: "GitHub Brief Kit contributors" },
      },
    });
  } finally {
    rmSync(stage, { force: true, recursive: true });
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
