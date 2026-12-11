const commandStatuses = { O: "open", M: "merged", C: "closed" };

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
  const status = commandStatuses[scope];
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

module.exports = { selectCommand };
