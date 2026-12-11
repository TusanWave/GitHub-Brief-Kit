const help = [
  "BR 全部简报 · BR PR RL 只选 PR 和版本",
  "PR [O/M/C] [数量]：开放 / 已合并 / 已关闭 PR",
  "IS [O/C] [数量]：开放 / 已关闭 Issues",
  "RL [数量]：版本更新",
  "OV 项目概览 · PI 项目信息",
  "数量 1–7 · H 帮助 · 例：node BR 切换项目",
].join("\n");

const commandStatuses = { O: "待合并", M: "已合并", C: "已关闭" };

function parseCommand(content) {
  const text = content.replace(/<@!?[^>]+>/g, "").trim().normalize("NFKC").toUpperCase();
  if (text === "发送简报") return { kind: "PR", limit: 7 };
  const [kind, ...args] = text.split(/\s+/);
  if (kind === "H" && !args.length) return { help: true };
  if (!["BR", "PR", "IS", "RL", "OV", "PI"].includes(kind)) return null;
  if (args.length === 1 && args[0] === "H") return { help: true };
  const invalid = { help: true, invalid: true };
  if (kind === "BR") {
    if (args.some(arg => !["PR", "IS", "RL", "OV", "PI"].includes(arg))) return invalid;
    return { kind, selected: args.length ? [...new Set(args)] : undefined };
  }
  if (kind === "OV" || kind === "PI") return args.length ? invalid : { kind };
  const scopes = { PR: ["A", "O", "M", "C"], IS: ["A", "O", "C"], RL: [] };
  const scope = scopes[kind].includes(args[0]) ? args.shift() : undefined;
  const [count] = args;
  if (args.length > 1 || (count && !/^[1-7]$/.test(count))) return invalid;
  const status = kind === "IS" && scope === "O" ? "开放" : commandStatuses[scope];
  return { kind, status, limit: count ? Number(count) : kind === "RL" ? 3 : 7 };
}

function selectCommand(content, config) {
  const normalized = content.replace(/<@!?[^>]+>/g, "").trim().normalize("NFKC");
  const firstSpace = normalized.search(/\s/);
  const key = firstSpace < 0 ? "" : normalized.slice(0, firstSpace).toLowerCase();
  const hasAlias = config.projects.has(key);
  const scope = parseCommand(hasAlias ? normalized.slice(firstSpace).trim() : normalized);
  if (!scope) return null;
  return { ...scope, project: hasAlias ? key : config.defaultProject };
}

module.exports = { help, selectCommand };
