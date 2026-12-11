const { readFileSync } = require("node:fs");
const { dirname, resolve } = require("node:path");

const sections = ["PR", "IS", "RL", "OV", "PI"];
const defaults = Object.freeze({
  timeZone: "Asia/Shanghai", background: null, fontFiles: [],
  titleFont: "Noto Serif SC", cardFont: "Noto Serif SC", brandFont: "Noto Sans SC",
  tint: "#182B46", page: "#111D36", blur: 8, radius: 25, glassOpacity: .24,
});

function loadConfig(file = process.env.BRIEF_CONFIG || "brief.config.json") {
  const path = resolve(file);
  const { defaultProject, projects } = JSON.parse(readFileSync(path, "utf8"));
  if (!projects || !Object.hasOwn(projects, defaultProject)) throw Error("defaultProject 必须指向 projects 中的项目");
  const list = new Map();
  for (const [key, raw] of Object.entries(projects)) {
    if (!/^[a-z0-9-]{1,24}$/.test(key) || !/^[\w.-]+\/[\w.-]+$/.test(raw?.repo ?? "")
      || raw.repo.split("/").some(part => part === "." || part === "..")) throw Error("无效的项目别名或仓库名");
    if (raw.prAuthor && !/^[a-z0-9-]+$/i.test(raw.prAuthor)) throw Error("prAuthor 必须是 GitHub 用户名");
    const selected = raw.sections ?? sections;
    if (!Array.isArray(selected) || !selected.length || selected.some(section => !sections.includes(section))) {
      throw Error("sections 必须包含 PR、IS、RL、OV、PI 中的栏目");
    }
    const limits = { PR: 2, IS: 2, RL: 1, ...raw.limits };
    if (Object.values(limits).some(n => !Number.isInteger(n) || n < 1 || n > 7)) throw Error("limits 支持 1–7");
    const theme = { ...defaults, ...raw.theme };
    new Intl.DateTimeFormat("zh-CN", { timeZone: theme.timeZone });
    for (const field of ["tint", "page"]) {
      if (!/^#[a-f0-9]{6}$/i.test(theme[field])) throw Error(field + " 必须是六位十六进制颜色");
    }
    for (const [field, min, max] of [["blur", 0, 24], ["radius", 8, 36], ["glassOpacity", 0, 1]]) {
      if (!Number.isFinite(theme[field]) || theme[field] < min || theme[field] > max) throw Error(field + " 参数超出范围");
    }
    for (const field of ["titleFont", "cardFont", "brandFont"]) {
      if (typeof theme[field] !== "string" || !theme[field].trim()) throw Error(field + " 必须是字体家族名称");
    }
    if (!Array.isArray(theme.fontFiles) || theme.fontFiles.some(path => typeof path !== "string")) {
      throw Error("fontFiles 必须是字体路径数组");
    }
    list.set(key, {
      repo: raw.repo, name: String(raw.name ?? raw.repo.split("/")[1]),
      prAuthor: raw.prAuthor, captionPrefix: String(raw.captionPrefix ?? ""),
      sections: [...new Set(selected)], limits,
      theme: {
        ...theme,
        background: theme.background ? resolve(dirname(path), theme.background) : null,
        fontFiles: theme.fontFiles.map(file => resolve(dirname(path), file)),
      },
    });
  }
  return { defaultProject, projects: list };
}

module.exports = { loadConfig, sections };
