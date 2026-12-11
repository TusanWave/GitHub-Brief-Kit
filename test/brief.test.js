const assert = require("node:assert/strict");
const { once } = require("node:events");
const { sign } = require("node:crypto");
const { test } = require("node:test");
const { loadConfig } = require("../config");
const { selectCommand } = require("../commands");
const { createReporter } = require("../report");
const { createServer, validationKey } = require("../index");

const config = loadConfig("brief.example.json");
const sample = config.projects.get("node");
config.projects.set("other", {
  ...sample, repo: "owner/other", name: "Another Project", sections: ["PR"],
});
const issues = { items: [{
  number: 9, title: "Playback update", body: "A new playback option",
  state: "closed", pull_request: { merged_at: "2026-04-01" }, user: { login: "contributor" },
}], total_count: 1 };

test("project aliases, ranges and selected sections", () => {
  assert.deepEqual(selectCommand("<@!bot> other pr m ３", config), {
    kind: "PR", status: "merged", limit: 3, project: "other",
  });
  assert.deepEqual(selectCommand("BR IS RL IS", config).selected, ["IS", "RL"]);
  assert.equal(selectCommand("IS M 2", config).invalid, true);
  assert.equal(selectCommand("hello", config), null);
});

test("GitHub report and PNG use the selected repository", async () => {
  const reporter = createReporter(config.projects.get("other"), { githubToken: null });
  const fake = async url => {
    assert.match(url.searchParams.get("q"), /^repo:owner\/other is:pr/);
    return Response.json(issues);
  };
  const report = await reporter.fetchReport(fake, { kind: "BR" });
  assert.equal(report.sections[0].items[0].link, "https://github.com/owner/other/pull/9");
  assert.match(reporter.caption(report), /Another Project/);
  const png = await reporter.poster(report, fake);
  assert.equal(png.readUInt32BE(16), 640);
  assert(png.length > 10000);
});

test("verified QQ callback sends text then PNG only to an allowed group", async t => {
  const sent = [];
  const completed = Promise.withResolvers();
  let githubCalls = 0;
  const fake = async (url, options) => {
    const endpoint = new URL(url);
    if (endpoint.hostname === "api.github.com") {
      githubCalls++;
      assert.match(endpoint.searchParams.get("q"), /repo:owner\/other/);
      return Response.json(issues);
    }
    if (endpoint.hostname === "bots.qq.com") return Response.json({ access_token: "test", expires_in: 7200 });
    assert.equal(endpoint.pathname.split("/")[3], "allowed");
    const body = JSON.parse(options.body);
    if (endpoint.pathname.endsWith("/files")) {
      assert.equal(Buffer.from(body.file_data, "base64").readUInt32BE(16), 640);
      assert.equal(body.srv_send_msg, false);
      return Response.json({ file_info: "test-png" });
    }
    sent.push(body);
    if (body.msg_type === 7) completed.resolve();
    return Response.json({ id: "sent" });
  };
  const secret = "test-secret";
  const server = createServer({ appId: "test", secret, groups: ["allowed"], config, fetcher: fake });
  t.after(() => server.close());
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const stamp = String(Math.floor(Date.now() / 1000));
  const key = validationKey(secret);
  async function event(group, signed = true) {
    const body = JSON.stringify({ op: 0, t: "GROUP_AT_MESSAGE_CREATE", d: {
      id: "message", group_openid: group, content: "other PR M 1",
    } });
    const headers = { "x-signature-timestamp": stamp };
    if (signed) headers["x-signature-ed25519"] = sign(null, Buffer.from(stamp + body), key).toString("hex");
    return fetch("http://127.0.0.1:" + server.address().port, { method: "POST", headers, body });
  }
  assert.equal((await event("allowed", false)).status, 401);
  assert.equal((await event("other")).status, 200);
  assert.equal(githubCalls, 0);
  assert.deepEqual(await (await event("allowed")).json(), { op: 12, d: 0 });
  const timer = setTimeout(() => completed.reject(Error("QQ PNG timeout")), 4000);
  try { await completed.promise; } finally { clearTimeout(timer); }
  assert.deepEqual(sent.map(message => message.msg_type), [0, 7]);
  assert.match(sent[0].content, /Another Project/);
  assert.equal((await event("allowed")).status, 200);
  assert.equal(githubCalls, 1);
});

test("English and Chinese use the same status keys with localized captions", async () => {
  for (const [locale, expected, counter] of [
    ["en", "✅ Merged", "1 PR."],
    ["zh-CN", "✅ 已合并", "1 个 PR。"],
  ]) {
    const reporter = createReporter({ ...sample, locale });
    const report = await reporter.fetchReport(async () => Response.json(issues), { kind: "PR" });
    assert.equal(report.sections[0].items[0].status, "merged");
    assert(reporter.caption(report).includes(expected));
    assert(reporter.caption(report).includes(counter));
    assert.equal((await reporter.poster(report)).readUInt32BE(16), 640);
  }
});

test("closed issues do not use pull-request-only search qualifiers", async () => {
  const reporter = createReporter(sample);
  for (const kind of ["IS", "PR"]) {
    const scope = selectCommand(kind + " C 2", config);
    await reporter.fetchReport(async url => {
      const query = url.searchParams.get("q");
      assert.match(query, /is:closed/);
      assert.equal(query.includes("is:unmerged"), kind === "PR");
      return Response.json({ items: [] });
    }, scope);
  }
});
