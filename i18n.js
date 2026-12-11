const dictionaries = {
  en: require("./locales/en.json"),
  "zh-CN": require("./locales/zh-CN.json"),
};

function resolveLocale(value = "en") {
  if (typeof value !== "string") throw new Error("Locale must be a language tag.");
  if (/^en(?:-|$)/i.test(value)) return "en";
  if (/^(?:zh|zh-(?:CN|Hans|Hans-CN))$/i.test(value)) return "zh-CN";
  throw new Error("Unsupported locale. Choose en or zh-CN.");
}

function translate(locale) {
  return dictionaries[resolveLocale(locale)];
}

function format(template, values) {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(values[key]));
}

module.exports = { resolveLocale, translate, format };
