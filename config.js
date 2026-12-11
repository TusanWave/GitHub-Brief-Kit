const { readFileSync } = require("node:fs");
const { dirname, resolve } = require("node:path");

const { resolveLocale } = require("./i18n");

const sections = ["PR", "IS", "RL", "OV", "PI"];
const defaults = Object.freeze({
  timeZone: "UTC", background: null, fontFiles: [],
  titleFont: "Noto Serif SC", cardFont: "Noto Serif SC", brandFont: "Noto Sans SC",
  tint: "#182B46", page: "#111D36", blur: 8, radius: 25, glassOpacity: .24,
});

function loadConfig(file = process.env.BRIEF_CONFIG || "brief.config.json") {
  const path = resolve(file);
  return parseConfig(JSON.parse(readFileSync(path, "utf8")), dirname(path));
}

function parseConfig({ defaultProject, projects, locale }, assetRoot) {
  if (!projects || !Object.hasOwn(projects, defaultProject)) throw Error("defaultProject must match a key in projects.");
  const defaultLocale = resolveLocale(locale);
  const list = new Map();
  for (const [key, raw] of Object.entries(projects)) {
    if (!/^[a-z0-9-]{1,24}$/.test(key) || !/^[\w.-]+\/[\w.-]+$/.test(raw?.repo ?? "")
      || raw.repo.split("/").some(part => part === "." || part === "..")) throw Error("Invalid project alias or repository name.");
    if (raw.prAuthor && !/^[a-z0-9-]+$/i.test(raw.prAuthor)) throw Error("prAuthor must be a GitHub username.");
    const selected = raw.sections ?? sections;
    if (!Array.isArray(selected) || !selected.length || selected.some(section => !sections.includes(section))) {
      throw Error("sections must contain one or more of PR, IS, RL, OV, PI.");
    }
    const limits = { PR: 2, IS: 2, RL: 1, ...raw.limits };
    if (Object.values(limits).some(n => !Number.isInteger(n) || n < 1 || n > 7)) throw Error("limits must be integers from 1 to 7.");
    const theme = { ...defaults, ...raw.theme };
    const projectLocale = resolveLocale(raw.locale ?? defaultLocale);
    new Intl.DateTimeFormat(projectLocale, { timeZone: theme.timeZone });
    for (const field of ["tint", "page"]) {
      if (!/^#[a-f0-9]{6}$/i.test(theme[field])) throw Error(field + " must be a six-digit hexadecimal color.");
    }
    for (const [field, min, max] of [["blur", 0, 24], ["radius", 8, 36], ["glassOpacity", 0, 1]]) {
      if (!Number.isFinite(theme[field]) || theme[field] < min || theme[field] > max) throw Error(field + " is outside the supported range.");
    }
    for (const field of ["titleFont", "cardFont", "brandFont"]) {
      if (typeof theme[field] !== "string" || !theme[field].trim()) throw Error(field + " must be a font family name.");
    }
    if (!Array.isArray(theme.fontFiles) || theme.fontFiles.some(path => typeof path !== "string")) {
      throw Error("fontFiles must be an array of paths.");
    }
    list.set(key, {
      locale: projectLocale, repo: raw.repo, name: String(raw.name ?? raw.repo.split("/")[1]),
      prAuthor: raw.prAuthor, captionPrefix: String(raw.captionPrefix ?? ""),
      sections: [...new Set(selected)], limits,
      theme: {
        ...theme,
        background: theme.background ? resolve(assetRoot, theme.background) : null,
        fontFiles: theme.fontFiles.map(file => resolve(assetRoot, file)),
      },
    });
  }
  return { defaultProject, projects: list };
}

module.exports = { loadConfig, parseConfig, sections };
