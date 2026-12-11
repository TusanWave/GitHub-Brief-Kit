const { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { join, resolve } = require("node:path");
const { tmpdir } = require("node:os");
const { execFileSync } = require("node:child_process");
const { build, Platform, Arch } = require("electron-builder");
const tooling = require("./package.json");

const root = resolve(__dirname, "../..");
const stage = mkdtempSync(join(tmpdir(), "brief-desktop-"));
const os = process.argv[3] === "mac" ? "darwin" : process.platform;
const platform = { darwin: Platform.MAC, win32: Platform.WINDOWS, linux: Platform.LINUX }[os];
const target = { darwin: ["zip"], win32: ["portable"], linux: ["AppImage"] }[os];
const archName = process.argv[2] || process.arch;
const arch = { x64: Arch.x64, arm64: Arch.arm64 }[archName];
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
    if (os === "darwin" && process.platform !== "darwin") {
      const { packager } = await import("@electron/packager");
      const icon = join(stage, "desktop", "icon.icns");
      const png = readFileSync(join(stage, "desktop", "icon.png"));
      const header = Buffer.alloc(16);
      header.write("icns", 0);
      header.writeUInt32BE(png.length + 16, 4);
      header.write("ic09", 8);
      header.writeUInt32BE(png.length + 8, 12);
      writeFileSync(icon, Buffer.concat([header, png]));
      const [appDirectory] = await packager({
        dir: stage, out: join(stage, "packaged"), platform: "darwin", arch: archName,
        name: "GitHub Brief Kit", appBundleId: "io.github.tusanwave.githubbriefkit",
        electronVersion: tooling.devDependencies.electron, icon, asar: true, prune: false,
        ignore: /^\/packaged(?:\/|$)/,
      });
      const output = join(root, "dist/desktop");
      mkdirSync(output, { recursive: true });
      const archive = join(output, "GitHub-Brief-Kit-mac-" + archName + ".zip");
      rmSync(archive, { force: true });
      execFileSync("zip", ["-qry", archive, "GitHub Brief Kit.app"], { cwd: appDirectory });
      execFileSync("unzip", ["-tq", archive]);
      console.log("Created", archive);
      return;
    }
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
