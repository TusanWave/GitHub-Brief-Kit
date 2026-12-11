const labels = {
  en: {
    workspace: "Workspace", preview: "Preview", settings: "Settings", saved: "File saved.",
    language: "Interface language", locale: "Brief language", repo: "GitHub repository", count: "Items",
    customize: "Custom command", report: "Report", full: "Project brief", activity: "Repository activity",
    project: "Project details", pulls: "Pull requests", issues: "Issues", releases: "Release notes",
    overview: "Overview", about: "About the project", caption: "Caption", poster: "Poster",
    repoHelp: "Try the example, or paste your GitHub repository URL.", typeface: "Poster font", bundled: "Built-in Noto fonts", customFont: "Custom font", fontNeeded: "Choose a file and enter its font family name.",
    brand: "Project name", brandPlaceholder: "Use repository name", timezone: "Time zone",
    background: "Poster background", font: "Font file", fontFamily: "Font family name",
    blur: "Glass blur", token: "GitHub read token", optional: "Optional",
    generate: "Generate brief", empty: "The poster and caption will appear here.", png: "Save poster",
    txt: "Save caption", working: "Fetching GitHub data and rendering…", done: "Brief ready.",
    size: "Choose files totaling no more than 30 MB.", error: "Generation failed.",
  },
  "zh-CN": {
    workspace: "工作台", preview: "成品预览", settings: "设置", saved: "文件已保存。",
    language: "界面语言", locale: "简报语言", repo: "GitHub 仓库", count: "条目数量",
    customize: "自定义指令", report: "报告内容", full: "综合简报", activity: "仓库动态",
    project: "项目资料", pulls: "PR 动态", issues: "Issues 动态", releases: "版本更新",
    overview: "项目概览", about: "项目信息", caption: "文案", poster: "海报",
    repoHelp: "可直接用示例生成，也可粘贴 GitHub 仓库链接。", typeface: "海报字体", bundled: "内置思源字体", customFont: "自定义字体", fontNeeded: "请选择字体文件并填写字体家族名称。",
    brand: "项目名", brandPlaceholder: "使用仓库名", timezone: "时区",
    background: "海报背景", font: "字体文件", fontFamily: "字体家族名称",
    blur: "玻璃模糊", token: "GitHub 读取令牌", optional: "选填",
    generate: "生成简报", empty: "生成的海报和文案会显示在这里", png: "保存海报",
    txt: "保存文案", working: "正在读取 GitHub 并生成海报…", done: "简报已生成。",
    size: "所选文件合计不能超过 30 MB。", error: "生成失败。",
  },
};
const form = document.querySelector("form");
const status = document.querySelector("#status");
const language = form.elements.language;
const button = document.querySelector("#generate");
const quickSave = document.querySelector("#quick-save");
const pages = document.querySelectorAll("[data-page]");
let previewUrl;

if (window.brief.platform === "darwin") document.body.classList.add("macos");

function showPage(page) {
  for (const tab of pages) {
    const active = tab.dataset.page === page;
    tab.setAttribute("aria-pressed", String(active));
    document.getElementById(tab.dataset.page).hidden = !active;
  }
  document.querySelector("main").scrollTop = 0;
}

function displayStatus(text, state = "info") {
  status.textContent = text;
  status.dataset.state = state;
}

function updateLanguage() {
  document.documentElement.lang = language.value;
  const msg = labels[language.value];
  for (const label of document.querySelectorAll("[data-label]")) label.textContent = msg[label.dataset.label];
  for (const input of document.querySelectorAll("[data-placeholder]")) input.placeholder = msg[input.dataset.placeholder];
  document.querySelector("#preview").alt = msg.poster;
  quickSave.title = msg.png;
  quickSave.setAttribute("aria-label", msg.png);
}

language.addEventListener("change", updateLanguage);
for (const tab of pages) tab.addEventListener("click", () => showPage(tab.dataset.page));
for (const scope of form.elements.scope) scope.addEventListener("change", () => {
  const value = form.elements.scope.value;
  document.querySelector("#activity-row").hidden = value !== "activity";
  document.querySelector("#count-row").hidden = value !== "activity";
  document.querySelector("#project-row").hidden = value !== "project";
  form.elements.count.disabled = value !== "activity";
});
form.elements.count.disabled = true;
form.elements.typeface.addEventListener("change", () => {
  for (const row of document.querySelectorAll(".custom-font")) row.hidden = form.elements.typeface.value !== "custom";
});
form.elements.blur.addEventListener("input", () => {
  const slider = form.elements.blur;
  document.querySelector("#blur-value").value = slider.value;
  slider.style.setProperty("--level", (100 * Number(slider.value) / Number(slider.max)) + "%");
});

function fileData(file) {
  if (!file.size) return Promise.resolve("");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.readAsDataURL(file);
  });
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  if (button.disabled) return;
  const data = new FormData(form);
  const msg = labels[language.value];
  const background = data.get("background");
  const font = data.get("typeface") === "custom" ? data.get("font") : null;
  if (font && (!font.size || !data.get("fontFamily").trim())) {
    showPage("settings");
    displayStatus(msg.fontNeeded, "error");
    return;
  }
  if (background.size + (font?.size ?? 0) > 30 * 1024 * 1024) {
    displayStatus(msg.size, "error");
    return;
  }
  const scope = data.get("scope");
  const command = data.get("command").trim() || (scope === "activity" ? data.get("activity") + " " + data.get("count")
    : scope === "project" ? data.get("project") : scope);
  button.disabled = true;
  displayStatus(msg.working);
  try {
    const result = await window.brief.generate({
      repo: data.get("repo").trim(), name: data.get("brand").trim(), command,
      locale: data.get("locale"), timeZone: data.get("timeZone").trim(), blur: Number(data.get("blur")),
      githubToken: data.get("githubToken").trim(), background: await fileData(background),
      font: font ? await fileData(font) : "", fontFamily: data.get("fontFamily"),
    });
    if (!result) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const png = Uint8Array.from(atob(result.png), char => char.charCodeAt(0));
    previewUrl = URL.createObjectURL(new Blob([png], { type: "image/png" }));
    document.querySelector("#preview").src = previewUrl;
    document.querySelector("#caption").value = result.caption;
    document.querySelector("#output").hidden = false;
    document.querySelector("#empty").hidden = true;
    quickSave.disabled = false;
    displayStatus(labels[language.value].done);
    showPage("previewPage");
  } catch (error) {
    displayStatus(labels[language.value].error + " " + error.message.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, ""), "error");
  } finally {
    button.disabled = false;
  }
});

async function save(type) {
  try {
    if (await window.brief.save(type)) displayStatus(labels[language.value].saved);
  } catch (error) {
    displayStatus(error.message, "error");
  }
}
document.querySelector("#png").addEventListener("click", () => save("png"));
document.querySelector("#txt").addEventListener("click", () => save("txt"));
quickSave.addEventListener("click", () => save("png"));
updateLanguage();
