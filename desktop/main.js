const { app, BrowserWindow, dialog, ipcMain, net } = require("electron");
const { mkdtemp, writeFile, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { parseConfig } = require("../config");
const { selectCommand } = require("../commands");
const { createReporter } = require("../report");

function normalizeRepo(value) {
  const repo = value.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\/+$/, "");
  return repo.replace(/\.git$/i, "");
}

async function generate(input) {
  const dir = await mkdtemp(join(tmpdir(), "github-brief-desktop-"));
  try {
    const theme = { timeZone: input.timeZone, blur: input.blur };
    async function asset(data, name) {
      if (typeof data !== "string") throw Error("Invalid asset.");
      const path = join(dir, name);
      await writeFile(path, Buffer.from(data, "base64"));
      return path;
    }
    if (input.background) theme.background = await asset(input.background, "background");
    if (input.font) {
      if (typeof input.fontFamily !== "string" || !input.fontFamily.trim()) throw Error("Enter the font family name.");
      theme.fontFiles = [await asset(input.font, "custom-font")];
      theme.cardFont = theme.titleFont = theme.brandFont = input.fontFamily.trim();
    }
    const config = parseConfig({
      defaultProject: "desktop",
      locale: input.locale,
      projects: { desktop: { repo: normalizeRepo(input.repo), name: input.name || undefined, theme } },
    }, dir);
    const scope = selectCommand(input.command, config);
    if (!scope || scope.help) throw Error("Use a report command such as BR, BR IS RL, or PR M 3.");
    const reporter = createReporter(config.projects.get(scope.project), { githubToken: input.githubToken || undefined });
    const report = await reporter.fetchReport(net.fetch, scope);
    const png = await reporter.poster(report, net.fetch);
    return { caption: reporter.caption(report), png: png.toString("base64") };
  } finally {
    await rm(dir, { force: true, recursive: true });
  }
}


let window;
let result;
let busy = false;

function createWindow() {
  window = new BrowserWindow({
    width: 860, height: 720, minWidth: 525, minHeight: 490,
    ...(process.platform === "darwin" ? { titleBarStyle: "hiddenInset", trafficLightPosition: { x: 15, y: 22 } } : {}),
    backgroundColor: "#1e2122", show: false, icon: join(__dirname, "icon.png"),
    webPreferences: {
      preload: join(__dirname, "preload.js"),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", event => event.preventDefault());
  window.once("ready-to-show", () => window.show());
  window.on("closed", () => { window = undefined; result = undefined; });
  void window.loadFile(join(__dirname, "index.html"));
}

function checkSender(event) {
  if (!window || event.senderFrame !== window.webContents.mainFrame) throw Error("Unexpected sender.");
}

ipcMain.handle("brief:generate", async (event, input) => {
  checkSender(event);
  if (busy) throw Error("A brief is already generating.");
  if (!input || typeof input !== "object") throw Error("Invalid report settings.");
  const files = [input.background, input.font];
  if (files.some(value => typeof value !== "string") ||
      files.reduce((total, value) => total + value.length, 0) > 42 * 1024 * 1024) {
    throw Error("The selected files are too large.");
  }
  busy = true;
  try {
    const generated = await generate(input);
    if (!window || event.sender !== window.webContents) return null;
    result = generated;
    return generated;
  } finally {
    busy = false;
  }
});

ipcMain.handle("brief:save", async (event, type) => {
  checkSender(event);
  if (!result || (type !== "png" && type !== "txt")) return false;
  const data = type === "png" ? Buffer.from(result.png, "base64") : result.caption + "\n";
  const { filePath, canceled } = await dialog.showSaveDialog(window, {
    defaultPath: type === "png" ? "brief.png" : "caption.txt",
    filters: [{ name: type === "png" ? "PNG" : "Text", extensions: [type] }],
  });
  if (canceled || !filePath) return false;
  await writeFile(filePath, data);
  return true;
});

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
