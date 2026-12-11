const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const builtInFont = name => readFileSync(join(__dirname, "assets", name));
const escape = value => String(value).replace(/[&<>"']/g,
  c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"})[c]);
function short(value, limit) {
  const chars = Array.from(String(value));
  return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
}

const statusFilters = {
  开放: "is:open",
  待合并: "is:open",
  已合并: "is:merged",
  已关闭: "is:closed is:unmerged",
};

const sections = {
  PR: { title: "PR 进展", heading: "PR 动态", icon: "⏳" },
  IS: { title: "Issues 动态", heading: "Issues 动态", icon: "📌" },
  RL: { title: "版本更新", heading: "版本更新", icon: "📦" },
  OV: { title: "项目概览", heading: "项目概览", icon: "📈" },
  PI: { title: "项目信息", heading: "项目信息", icon: "📌" },
};
const brief = { title: "项目简报", heading: "项目动态", icon: "📋" };
let baseFonts;
function defaultFonts() {
  return baseFonts ??= ["NotoSansSC-Regular.ttf", "NotoSerifSC-Regular.ttf", "NotoSerifSC-Display.ttf"].map(builtInFont);
}

let engine;
function renderer() {
  engine ??= import("@resvg/resvg-wasm").then(async module => {
    await module.initWasm(readFileSync(join(__dirname, "node_modules/@resvg/resvg-wasm/index_bg.wasm")));
    return module;
  });
  return engine;
}

function createReporter(project, { githubToken = process.env.GITHUB_TOKEN } = {}) {
  const { repo, name, prAuthor, theme } = project;
  const repoUrl = "https://github.com/" + repo;
  const cardType = { family: theme.cardFont + ", Noto Sans SC", color: "#E2EAF5", spacing: .4 };
  let background;
  if (theme.background) {
    const image = readFileSync(theme.background);
    const mime = image.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) ? "image/png"
      : image[0] === 255 && image[1] === 216 ? "image/jpeg" : null;
    if (!mime) throw Error("背景须为 PNG 或 JPEG");
    background = "data:" + mime + ";base64," + image.toString("base64");
  }


  function plain(value = "") {
    return String(value ?? "").replace(/<!--[^]*?-->|<[^>]*>/g, "")
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\*\*|__|`/g, "").replace(/\s+/g, " ").trim();
  }

  async function github(fetcher, path, params = {}) {
    const url = new URL("https://api.github.com" + path);
    url.search = new URLSearchParams(params);
    const response = await fetcher(url, {
      headers: { "User-Agent": "github-brief-kit", ...(githubToken && { Authorization: "Bearer " + githubToken }), Accept: "application/vnd.github+json", "Cache-Control": "no-cache" },
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) throw new Error("GitHub HTTP " + response.status);
    return response.json();
  }

  async function search(fetcher, qualifiers, limit) {
    const data = await github(fetcher, "/search/issues", {
      q: "repo:" + repo + " " + qualifiers.join(" "), sort: "updated", order: "desc", per_page: limit,
    });
    if (data.incomplete_results || !Array.isArray(data.items)) throw new Error("GitHub 结果不完整");
    return data;
  }

  function contributor(user, fallback = "GitHub") {
    return { user: user?.login || fallback, avatar: user?.avatar_url };
  }

  async function activities(fetcher, kind, status, limit) {
    const pull = kind === "PR";
    const qualifiers = pull ? ["is:pr"] : ["is:issue"];
    if (pull && prAuthor) qualifiers.push("author:" + prAuthor);
    if (status) qualifiers.push(statusFilters[status]);
    const { items } = await search(fetcher, qualifiers, limit);
    return items.map(item => {
      const title = plain(item.title);
      const summary = plain(String(item.body ?? "").split(/\r?\n/).find(line => line.trim() && !/^\s*(?:[#<!]|---)/.test(line)));
      const status = item.pull_request?.merged_at ? "已合并" : item.state === "closed" ? "已关闭" : pull ? "待合并" : "开放";
      const labels = pull ? "" : item.labels?.slice(0, 2).map(label => plain(label.name)).join(" / ");
      return {
        title: short(title, 72), summary: short(summary || labels || "", 85), status,
        number: item.number, badge: "#" + item.number, labels: short(labels || "", 44),
        link: repoUrl + (pull ? "/pull/" : "/issues/") + item.number,
        ...contributor(item.user, prAuthor || "GitHub"),
      };
    });
  }

  async function releases(fetcher, limit) {
    const list = await github(fetcher, "/repos/" + repo + "/releases", { per_page: 100 });
    if (!Array.isArray(list)) throw new Error("GitHub 结果不完整");
    return list.filter(item => !item.draft && item.published_at)
      .sort((a, b) => b.published_at.localeCompare(a.published_at)).slice(0, limit).map(item => {
        const notes = String(item.body ?? "").replace(/<!--[^]*?-->/g, "")
          .split(/\r?\n/).map(line => line.trim())
          .filter(line => line && !/^(?:#|---|\*\*Full Changelog|\[!)/i.test(line))
          .map(line => plain(line.replace(/^(?:[-*+]\s+|\d+\.\s+)/, "")
            .replace(/\s+by @\S+ in https:\/\/github\.com\/\S+\s*$/i, ""))).filter(Boolean)
          .slice(0, 3).map(line => short(line, 83));
        return {
          title: short(plain(item.name) || item.tag_name, 72),
          summary: notes[0] || "暂无更新说明",
          notes, date: item.published_at.slice(0, 10), status: item.prerelease ? "预发行" : "已发布",
          link: repoUrl + "/releases/tag/" + encodeURIComponent(item.tag_name),
          ...contributor(item.author),
        };
      });
  }

  async function fetchReport(fetcher = fetch, { kind = "PR", status, limit = 7, selected } = {}) {
    const kinds = kind === "BR" ? selected ?? project.sections : [kind];
    const projectInfo = kinds.some(key => key === "PI" || key === "OV")
      ? github(fetcher, "/repos/" + repo) : undefined;
    const data = await Promise.all(kinds.map(async key => {
      const count = kind === "BR" ? project.limits[key] : limit;
      let items;
      if (key === "PR" || key === "IS") {
        items = await activities(fetcher, key, status, count);
      } else if (key === "RL") {
        items = await releases(fetcher, count);
      } else if (key === "PI") {
        const info = await projectInfo;
        items = [{
          title: info.full_name,
          summary: short(plain(info.description) || "仓库未填写简介。", 145),
          status: info.language || "GitHub", link: repoUrl, ...contributor(info.owner),
        }];
      } else {
        const [info, issues, pulls] = await Promise.all([
          projectInfo, search(fetcher, ["is:issue", "is:open"], 1), search(fetcher, ["is:pr", "is:open"], 1),
        ]);
        items = [
          { stats: [["Stars", info.stargazers_count], ["Forks", info.forks_count],
            ["开放 Issue", issues.total_count], ["开放 PR", pulls.total_count]],
            title: "Stars " + info.stargazers_count + "  ·  Forks " + info.forks_count,
            summary: "开放 Issues " + issues.total_count + "  ·  开放 PR " + pulls.total_count,
            status: "GitHub 统计", link: repoUrl, ...contributor(info.owner) },
        ];
      }
      return { kind: key, ...sections[key], items };
    }));
    return { kind, ...(kind === "BR" ? brief : sections[kind]), sections: data };
  }

  function caption(report) {
    const blocks = [project.captionPrefix, "📋 " + report.heading + " - " + name].filter(Boolean);
    for (const section of report.sections) {
      if (report.sections.length > 1) blocks.push(section.icon + " " + section.heading);
      if (!section.items.length) {
        blocks.push("当前范围没有可展示的" + section.heading + "。");
        continue;
      }
      const limit = section.kind === "RL" ? 3 : 4;
      for (const row of section.items.slice(0, limit)) {
        const icon = { 已合并: "✅", 已关闭: "⚪" }[row.status] || section.icon;
        const title = section.kind === "IS" ? "Issue " + row.badge : row.badge;
        const detail = section.kind === "RL"
          ? (row.notes.length ? row.notes.slice(0, report.kind === "BR" ? 2 : 3).map(note => "    • " + note) : ["    " + row.summary])
          : row.summary && !row.labels ? ["    " + row.summary] : [];
        blocks.push([
          [icon, row.status, title, row.title, row.date].filter(Boolean).join(" ") + (row.labels ? " 🏷️ " + row.labels : ""),
          ...detail, "    👤 " + row.user + " | 🔗 " + row.link,
        ].join("\n"));
      }
    }
    const counts = report.sections.filter(s => ["PR", "IS", "RL"].includes(s.kind));
    if (report.kind === "PR") {
      const rows = report.sections[0].items;
      blocks.push("📊 海报展示 " + rows.length + " 个 PR，" + rows.filter(row => row.status === "已合并").length + " 个已合并。");
    } else if (counts.length) blocks.push("📊 海报展示 " + counts.map(s => s.items.length + " 个" +
      ({ PR: " PR", IS: " Issue", RL: "版本" })[s.kind]).join("、"));
    return blocks.join("\n\n");
  }

  async function avatarData(url, fetcher) {
    try {
      const address = new URL(url);
      if (address.origin !== "https://avatars.githubusercontent.com") return "";
      address.searchParams.set("s", "64");
      const r = await fetcher(address, { redirect: "error", signal: AbortSignal.timeout(3500) });
      const type = (r.headers.get("content-type") || "").split(";")[0];
      if (!r.ok || !["image/jpeg", "image/png"].includes(type)) return "";
      const bytes = Buffer.from(await r.arrayBuffer());
      return bytes.length < 131072 ? "data:" + type + ";base64," + bytes.toString("base64") : "";
    } catch { return ""; }
  }

  const fonts = [...theme.fontFiles.map(path => readFileSync(path)), ...defaultFonts()];



  function text(value, x, y, size, { color = "#F5F7FF", family = "Inter, Noto Sans SC", weight = 400, spacing = 0, anchor = "start" } = {}) {
    return '<text x="' + x + '" y="' + y + '" fill="' + color + '" font-size="' + size +
      '" font-family="' + escape(family) + '" font-weight="' + weight + '" letter-spacing="' + spacing + '" text-anchor="' + anchor + '">' +
      escape(value) + '</text>';
  }

  function wrap(value, width, maxLines) {
    const lines = [""];
    const closingPunctuation = /^[，。；：！？、）】》」』”’]/u;
    let used = 0;
    for (const char of value) {
      const cost = char === " " ? .36 : /[ilI1.,:|]/.test(char) ? .36 : /[MW@#]/.test(char) ? .88
        : /^[ -~]$/.test(char) ? .64 : 1.04;
      if (used + cost > width && !(closingPunctuation.test(char) && used + cost <= width + 1.1)) {
        if (lines.length === maxLines) {
          lines[lines.length - 1] = lines.at(-1).trimEnd() + "…";
          break;
        }
        lines.push("");
        used = 0;
      }
      if (!used && char === " ") continue;
      lines[lines.length - 1] += char;
      used += cost;
    }
    if (lines.length === 2 && Array.from(lines[1].trim()).length < 6) {
      const previous = Array.from(lines[0].trimEnd());
      let split = previous.length - 6;
      while (split > 0 && closingPunctuation.test(previous[split])) split--;
      lines[0] = previous.slice(0, split).join("").trimEnd();
      lines[1] = previous.slice(split).join("").trimStart() + lines[1];
    }
    return lines;
  }

  function portrait(row, avatars, y, id, accent) {
    const avatar = avatars.get(row.avatar);
    const ring = '<circle cx="75" cy="' + y + '" r="18" fill="#243C61" stroke="' + accent + '" stroke-opacity=".42"/>';
    if (!avatar) return ring + text(Array.from(row.user)[0]?.toUpperCase() || "G", 75, y + 5, 15,
      { ...cardType, color: accent, anchor: "middle" });
    return ring + '<clipPath id="' + id + '"><circle cx="75" cy="' + y + '" r="16"/></clipPath>' +
      '<image href="' + avatar + '" x="59" y="' + (y - 16) + '" width="32" height="32" clip-path="url(#' + id + ')"/>';
  }

  function renderSection(section, avatars, top, composite) {
    const small = cardType;
    const meta = { ...small, color: "#C6D3E6", spacing: .35 };
    const divider = y => '<path d="M58 ' + y + 'H582" stroke="#A7BCD9" stroke-opacity=".15"/>';
    let cursor = top + (composite ? 59 : 27);
    let content = "";
    for (const [index, row] of section.items.entries()) {
      if (index || composite) content += divider(cursor - 6);
      if (section.kind === "OV") {
        for (const [i, [label, value]] of row.stats.entries()) {
          const x = 60 + i * 132;
          content += text(Number(value).toLocaleString("en-US"), x, cursor + 34, 29,
            { ...cardType, color: "#F5F7FF" });
          content += text(label, x, cursor + 59, 17, small);
        }
        cursor += 73;
        continue;
      }
      content += portrait(row, avatars, cursor + 34, "avatar-" + section.kind + "-" + index, meta.color);
      cursor += 26;
      for (const line of wrap(row.title, composite ? 22 : 20, 2)) {
        content += text(line, 107, cursor, composite ? 21 : 23,
          { ...cardType, color: "#F5F7FF" });
        cursor += 27;
      }
      const notes = row.notes?.length ? row.notes.slice(0, composite ? 1 : 2) : [row.summary];
      for (const note of notes.filter(Boolean)) {
        for (const line of wrap(note, 26, composite && section.kind !== "PI" ? 1 : 2)) {
          content += text(line, 107, cursor - 1, 18, small);
          cursor += 26;
        }
      }
      const metadata = [row.badge, row.status, row.date, row.user].filter(Boolean).join("   ·   ");
      content += text(wrap(metadata, 29, 1)[0], 107, cursor + 1, 16, meta);
      cursor += 23;
    }
    if (!section.items.length) {
      content += text("当前范围暂无结果", 58, cursor + 15, 17, small);
      cursor += 37;
    }
    const height = cursor - top + 9;
    const count = ["PR", "IS", "RL"].includes(section.kind) ? section.items.length + " 项" : "";
    const shape = '<rect x="36" y="' + top + '" width="568" height="' + height + '" rx="' + theme.radius + '"';
    const bevel = '<rect x="38.5" y="' + (top + 2.5) + '" width="563" height="' + (height - 5) + '" rx="' + (theme.radius - 2.5) + '"';
    const heading = composite ? text(section.heading, 58, top + 37, 22,
      { ...cardType, color: "#F5F7FF" }) +
      text(count, 580, top + 36, 16, { ...meta, anchor: "end" }) : "";
    return {
      height,
      shape: shape + "/>",
      bevel: bevel + ' fill="none" stroke="white" stroke-width="8"/>',
      surface: shape + ' fill="url(#glass)" stroke="url(#edge)"/>' +
        bevel + ' fill="none" stroke="url(#gleam)" filter="url(#gleam-softness)"/>',
      content: heading + content,
    };
  }

  async function poster(report, fetcher = fetch) {
    const unique = [...new Set(report.sections.flatMap(section =>
      section.items.map(row => row.avatar).filter(Boolean)))];
    const [render, pictures] = await Promise.all([renderer(), Promise.all(unique.map(url => avatarData(url, fetcher)))]);
    const avatars = new Map(unique.map((url, i) => [url, pictures[i]]));

    let cursor = 386;
    const cards = report.sections.map(section => {
      const card = renderSection(section, avatars, cursor, report.sections.length > 1);
      cursor += card.height + 14;
      return card;
    });
    const height = cursor + 69;
    const time = new Intl.DateTimeFormat("sv-SE", {
      timeZone: theme.timeZone, dateStyle: "short", timeStyle: "short",
    }).format(new Date());
    const parts = time.split(" ");
    const visibleHeight = Math.min(870, height);
    const art = background
      ? '<image href="' + background + '" width="640" height="870" preserveAspectRatio="xMidYMid slice"/>'
      : '<rect width="640" height="870" fill="' + theme.page + '"/>' +
        '<ellipse cx="510" cy="310" rx="620" ry="390" fill="url(#ambient)"/>' +
        '<ellipse cx="550" cy="440" rx="360" ry="520" transform="rotate(32 550 440)" fill="url(#artColor)"/>' +
        '<path d="M270 660Q255 422 624 232" fill="none" stroke="#A9DCFF" stroke-opacity=".13" stroke-width="52" filter="url(#artSoftness)"/>';
    // The original, blurred, and refracted samples share the same background.
    // Scaling around the center offsets opposite edges in opposite directions.
    const defs = '<defs><clipPath id="artBounds"><rect width="640" height="' + visibleHeight + '"/></clipPath>' +
      '<clipPath id="cards">' + cards.map(card => card.shape).join("") + '</clipPath>' +
      '<mask id="bevel" maskUnits="userSpaceOnUse" x="0" y="366" width="640" height="' + (height - 366) +
      '"><g filter="url(#rim-softness)">' + cards.map(card => card.bevel).join("") + '</g></mask>' +
      '<filter id="rim-softness"><feGaussianBlur stdDeviation="1.8"/></filter>' +
      '<filter id="gleam-softness"><feGaussianBlur stdDeviation=".55"/></filter>' +
      '<filter id="blur" filterUnits="userSpaceOnUse" x="0" y="360" width="640" height="' + (height - 360) +
      '"><feGaussianBlur stdDeviation="' + theme.blur + '"/></filter>' +
      '<filter id="refraction" filterUnits="userSpaceOnUse" x="0" y="368" width="640" height="' + (height - 368) +
      '"><feGaussianBlur stdDeviation="2.8"/></filter>' +
      '<linearGradient id="edge" x2=".85" y2="1"><stop stop-color="#E4F3FF" stop-opacity=".7"/>' +
      '<stop offset=".31" stop-color="#D6E9FF" stop-opacity=".24"/>' +
      '<stop offset=".61" stop-color="#D6E9FF" stop-opacity=".12"/>' +
      '<stop offset="1" stop-color="#C5E0FF" stop-opacity=".48"/></linearGradient>' +
      '<linearGradient id="gleam" x2=".94" y2="1"><stop stop-color="#F2FAFF" stop-opacity=".39"/>' +
      '<stop offset=".25" stop-color="#E2F0FF" stop-opacity="0"/>' +
      '<stop offset=".76" stop-color="#D8EBFF" stop-opacity="0"/>' +
      '<stop offset="1" stop-color="#C1DCFF" stop-opacity=".3"/></linearGradient>' +
      '<radialGradient id="ambient"><stop stop-color="#477BB4" stop-opacity=".24"/>' +
      '<stop offset="1" stop-color="#477BB4" stop-opacity="0"/></radialGradient>' +
      '<filter id="artSoftness"><feGaussianBlur stdDeviation="19"/></filter>' +
      '<linearGradient id="artColor" x2="1" y2="1"><stop stop-color="#617DFA" stop-opacity=".72"/>' +
      '<stop offset=".49" stop-color="#63C6D8" stop-opacity=".32"/><stop offset="1" stop-color="#5278B0" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="shade"><stop stop-color="#0A1532"/><stop offset=".37" stop-color="#0A1532" stop-opacity=".93"/>' +
      '<stop offset=".65" stop-color="#0A1532" stop-opacity=".28"/>' +
      '<stop offset="1" stop-color="#0A1532" stop-opacity=".03"/></linearGradient>' +
      '<linearGradient id="fade" gradientUnits="userSpaceOnUse" x2="0" y2="860"><stop offset=".31" stop-color="' + theme.page + '" stop-opacity="0"/>' +
      '<stop offset=".71" stop-color="' + theme.page + '" stop-opacity=".63"/><stop offset="1" stop-color="' + theme.page + '"/></linearGradient>' +
      '<linearGradient id="page" gradientUnits="userSpaceOnUse" x2="0" y2="' + height + '"><stop stop-color="' + theme.page + '"/>' +
      '<stop offset="' + visibleHeight / height + '" stop-color="' + theme.page + '"/><stop offset="1" stop-color="#0D182F"/></linearGradient>' +
      '<linearGradient id="glass" x2=".76" y2="1"><stop stop-color="#A4C8F0" stop-opacity=".16"/>' +
      '<stop offset=".25" stop-color="' + theme.tint + '" stop-opacity="' + theme.glassOpacity + '"/>' +
      '<stop offset="1" stop-color="#09142B" stop-opacity=".41"/></linearGradient>' +
      '<g id="artwork" clip-path="url(#artBounds)">' + art +
      '<rect width="640" height="' + visibleHeight + '" fill="url(#shade)"/>' +
      '<rect width="640" height="' + visibleHeight + '" fill="url(#fade)"/></g>' +
      '<g id="backdrop"><rect width="640" height="' + height + '" fill="url(#page)"/>' +
      '<use href="#artwork"/><ellipse cx="607" cy="' + Math.min(970, height - 45) +
      '" rx="459" ry="' + Math.max(270, height * .44) + '" fill="url(#ambient)"/></g>' +
      '</defs>';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="' + height + '">' + defs +
      '<use href="#backdrop"/>' +
      '<path d="M41 79h38" stroke="#CBD9EF" stroke-opacity=".5"/>' +
      text(short(name, 45), 41, 57, 19, { family: theme.brandFont + ", Noto Sans SC", weight: 700, spacing: .45 }) +
      text(report.title, 39, 229, 60, { family: theme.titleFont + ", Noto Serif SC, Noto Sans SC", weight: 700 }) +
      text(parts[0].replaceAll("-", " / "), 43, 285, 17, { ...cardType, color: "#D5E1F6", spacing: 1.1 }) +
      '<g clip-path="url(#cards)"><g filter="url(#blur)">' +
      '<use href="#backdrop"/></g>' +
      '<g mask="url(#bevel)"><g filter="url(#refraction)">' +
      '<use href="#backdrop" transform="translate(-12 -24) scale(1.038 1.038)"/></g></g></g>' +
      cards.map(card => card.surface + card.content).join("") +
      '<path d="M38 ' + (cursor + 15) + 'H602" stroke="#A7BCD9" stroke-opacity=".25"/>' +
      text(short("github.com/" + repo, 52), 40, cursor + 45, 16, { ...cardType, color: "#B8C9E3" }) +
      text(parts[1], 600, cursor + 45, 16, { ...cardType, color: "#B8C9E3", anchor: "end" }) +
      '</svg>';
    const output = new render.Resvg(svg, { font: { fontBuffers: fonts, defaultFontFamily: "Noto Sans SC" } });
    try {
      const result = output.render();
      try { return Buffer.from(result.asPng()); } finally { result.free(); }
    } finally { output.free(); }
  }
  return { fetchReport, caption, poster };
}

module.exports = { createReporter };
