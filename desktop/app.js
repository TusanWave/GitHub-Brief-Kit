const labels = {
  en: {
    setup: "Settings", preview: "Preview", saved: "File saved.", language: "Language", repo: "GitHub repository", command: "Brief command", report: "Report", full: "Project brief", pulls: "Pull requests", issues: "Issues", releases: "Release notes", overview: "Overview", about: "Project information", customCommand: "Custom selection", customize: "Customize",
    brand: "Project name", timezone: "Time zone", background: "Background image", font: "Font file",
    fontFamily: "Font family name", blur: "Glass blur", token: "GitHub read token (optional)",
    generate: "Generate brief", empty: "The poster and caption will appear here.", png: "Save poster",
    txt: "Save caption", working: "Fetching GitHub data and rendering…", done: "Brief ready.",
    size: "Choose files totaling no more than 30 MB.", error: "Generation failed.",
  },
  "zh-CN": {
    setup: "生成设置", preview: "成品预览", saved: "文件已保存。", language: "语言", repo: "GitHub 仓库", command: "简报指令", report: "报告内容", full: "综合简报", pulls: "PR 动态", issues: "Issues 动态", releases: "版本更新", overview: "项目概览", about: "项目信息", customCommand: "自定义范围", customize: "自定义",
    brand: "项目名", timezone: "时区", background: "背景图片", font: "字体文件",
    fontFamily: "字体家族名称", blur: "玻璃模糊", token: "GitHub 读取令牌（选填）",
    generate: "生成简报", empty: "生成的海报和文案会显示在这里", png: "保存海报",
    txt: "保存文案", working: "正在读取 GitHub 并生成海报…", done: "简报已生成。",
    size: "所选文件合计不能超过 30 MB。", error: "生成失败。",
  },
};
const form = document.querySelector("form");
const status = document.querySelector("#status");
const language = form.elements.language;
const button = form.querySelector("button");
let previewUrl;
function updateLanguage() {
  document.documentElement.lang = language.value;
  for (const label of document.querySelectorAll("[data-label]")) label.textContent = labels[language.value][label.dataset.label];
}
language.addEventListener("change", updateLanguage);
form.elements.preset.addEventListener("change", () => {
  document.querySelector("#command-row").hidden = form.elements.preset.value !== "custom";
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
  const data = new FormData(form);
  const msg = labels[language.value];
  const background = data.get("background");
  const font = data.get("font");
  if (background.size + font.size > 30 * 1024 * 1024) {
    status.textContent = msg.size;
    return;
  }
  button.disabled = true;
  status.textContent = msg.working;
  try {
    const result = await window.brief.generate({
      repo: data.get("repo").trim(), name: data.get("brand").trim(), command: data.get("preset") === "custom" ? data.get("command").trim() : data.get("preset"),
      locale: language.value, timeZone: data.get("timeZone").trim(), blur: Number(data.get("blur")),
      githubToken: data.get("githubToken").trim(), background: await fileData(background),
      font: await fileData(font), fontFamily: data.get("fontFamily"),
    });
    if (!result) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const png = Uint8Array.from(atob(result.png), char => char.charCodeAt(0));
    previewUrl = URL.createObjectURL(new Blob([png], { type: "image/png" }));
    document.querySelector("#preview").src = previewUrl;
    document.querySelector("#caption").value = result.caption;
    document.querySelector("#output").hidden = false;
    document.querySelector("#empty").hidden = true;
    status.textContent = msg.done;
  } catch (error) {
    status.textContent = msg.error + " " + error.message;
  } finally {
    button.disabled = false;
  }
});

for (const type of ["png", "txt"]) {
  document.getElementById(type).addEventListener("click", async () => {
    const messages = labels[language.value];
    try {
      if (await window.brief.save(type)) status.textContent = messages.saved;
    } catch (error) {
      status.textContent = error.message;
    }
  });
}
