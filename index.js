const http = require("node:http");
const { createHmac, createPrivateKey, createPublicKey, sign, timingSafeEqual, verify } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");
const { createReporter } = require("./report");
const { loadConfig } = require("./config");
const { translate } = require("./i18n");
const { selectCommand } = require("./commands");

function validationKey(secret) {
  if (!secret) throw new Error("Missing QQ bot secret.");
  const source = Buffer.from(secret);
  const seed = Buffer.alloc(32).fill(source);
  return createPrivateKey({
    key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]),
    format: "der",
    type: "pkcs8",
  });
}

const validTimestamp = stamp => typeof stamp === "string" && /^\d{10}$/.test(stamp)
  && Math.abs(Date.now() / 1000 - Number(stamp)) <= 300;

async function post(fetcher, action, url, data, token) {
  const response = await fetcher(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token && { Authorization: "QQBot " + token }) },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(5000),
  });
  const result = await response.json();
  if (!response.ok || (typeof result.code === "number" && result.code !== 0)) {
    const code = Number.isInteger(result.code) ? "/" + result.code : "";
    throw new Error(action + " HTTP " + response.status + code);
  }
  return result;
}

function createServer({ appId, secret, groups, config, setupCode, fetcher = fetch }) {
  const allowedGroups = new Set(groups);
  const reporters = new Map();
  function reporter(key) {
    if (!reporters.has(key)) reporters.set(key, createReporter(config.projects.get(key)));
    return reporters.get(key);
  }
  const privateKey = validationKey(secret);
  const publicKey = createPublicKey(privateKey);
  let cachedToken;
  let tokenUntil = 0;
  let previewJob;
  const replies = new Map();
  const ack = { op: 12, d: 0 };

  async function accessToken() {
    if (Date.now() < tokenUntil) return cachedToken;
    const result = await post(fetcher, "QQ token", "https://bots.qq.com/app/getAppAccessToken", {
      appId, clientSecret: secret,
    });
    if (typeof result.access_token !== "string" || !result.access_token) throw new Error("QQ token response");
    cachedToken = result.access_token;
    tokenUntil = Date.now() + Math.max(0, Number(result.expires_in) - 60) * 1000;
    return cachedToken;
  }

  const groupApi = group => "https://api.sgroup.qq.com/v2/groups/" + encodeURIComponent(group);
  async function upload(group, png, token) {
    const result = await post(fetcher, "QQ upload", groupApi(group) + "/files", {
      file_type: 1, srv_send_msg: false, file_data: png.toString("base64"),
    }, token);
    if (typeof result.file_info !== "string" || !result.file_info) throw new Error("QQ upload response");
    return result.file_info;
  }

  async function send(group, msgId, seq, message, token) {
    const result = await post(fetcher, "QQ message " + seq, groupApi(group) + "/messages", {
      msg_id: msgId, msg_seq: seq, ...message,
    }, token);
    if (!result.id) throw new Error("QQ message response " + seq);
  }

  async function sendReport(group, msgId, state, scope) {
    const { fetchReport, caption, poster } = reporter(scope.project);
    const [report, token] = await Promise.all([fetchReport(fetcher, scope), accessToken()]);
    if (!state.textSent) {
      await send(group, msgId, 1, { msg_type: 0, content: caption(report) }, token);
      state.textSent = true;
    }
    const png = await poster(report, fetcher);
    const fileInfo = await upload(group, png, token);
    await send(group, msgId, 2, { msg_type: 7, media: { file_info: fileInfo } }, token);
    console.info("QQ brief: text and image sent");
  }

  async function runReport(group, msgId, command) {
    const state = {};
    const messages = translate(config.projects.get(command.project).locale);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        if (command.help) {
          const text = [...(command.invalid ? [messages.invalid] : []), ...messages.help].join("\n");
          await send(group, msgId, 1, { msg_type: 0, content: text }, await accessToken());
        } else {
          await sendReport(group, msgId, state, command);
        }
        return;
      } catch (error) {
        console.error("QQ brief failed:", safeError(error));
        if (attempt === 0) await delay(400);
      }
    }
    try {
      await send(group, msgId, 3, {
        msg_type: 0,
        content: state.textSent ? messages.imageFailed : messages.replyFailed,
      }, await accessToken());
    } catch (error) {
      console.error("QQ brief error notice failed:", safeError(error));
    }
  }

  async function generatePreview(job) {
    try {
      const { fetchReport, poster } = reporter(job.scope.project);
      const [report, token] = await Promise.all([fetchReport(fetcher, job.scope), accessToken()]);
      job.png = await poster(report, fetcher);
      await upload(groups[0], job.png, token);
    } catch (error) {
      job.error = safeError(error);
      job.png = undefined;
      console.error("QQ preview failed:", job.error);
    } finally {
      job.finished = Date.now();
    }
  }

  return http.createServer(async (req, res) => {
    const reply = (status, body, contentType = "application/json") => {
      res.writeHead(status, { "content-type": contentType, "cache-control": "no-store" });
      res.end(Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };
    if (req.method === "GET") return reply(200, { ok: true, service: "github-brief-kit" });
    if (req.method !== "POST") return reply(405, { ok: false });
    let raw;
    let event;
    try {
      const buffers = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        if (length > 32768) return reply(413, { ok: false });
        buffers.push(chunk);
      }
      raw = Buffer.concat(buffers);
      event = JSON.parse(raw);
    } catch {
      return reply(400, { ok: false });
    }
    if (!event || typeof event !== "object") return reply(400, { ok: false });

    if (event.op === 13) {
      const { plain_token: token, event_ts: stamp } = event.d ?? {};
      if (req.headers["x-bot-appid"] !== appId || typeof token !== "string"
        || !/^[A-Za-z0-9_-]{1,256}$/.test(token) || !/^\d{10}$/.test(stamp)
        || typeof stamp !== "string") return reply(400, { ok: false });
      return reply(200, { plain_token: token, signature: sign(null, Buffer.from(stamp + token), privateKey).toString("hex") });
    }

    const timestamp = req.headers["x-signature-timestamp"];
    const signature = req.headers["x-signature-ed25519"];
    if (!validTimestamp(timestamp)) return reply(401, { ok: false });

    if (event.diagnostic === "preview" || event.diagnostic === "preview-result") {
      const mac = req.headers["x-brief-diagnostic"];
      const expected = createHmac("sha256", secret).update("github-brief-preview\n" + timestamp + "\n").update(raw).digest();
      if (typeof mac !== "string" || !/^[a-f0-9]{64}$/i.test(mac)
        || !timingSafeEqual(Buffer.from(mac, "hex"), expected)) return reply(401, { ok: false });
      if (typeof event.id !== "string" || !/^[a-f0-9]{32}$/.test(event.id)) return reply(400, { ok: false });
      if (event.diagnostic === "preview-result") {
        if (previewJob?.id !== event.id) return reply(404, { ok: false });
        if (!previewJob.finished) return reply(202, { accepted: true });
        if (previewJob.error) return reply(502, { ok: false, error: previewJob.error });
        res.setHeader("x-brief-finished-at", previewJob.finished);
        return reply(200, previewJob.png, "image/png");
      }
      if (previewJob && !previewJob.finished) return reply(409, { ok: false });
      if (!groups.length) return reply(409, { ok: false });
      const scope = selectCommand(typeof event.command === "string" ? event.command : "BR", config);
      if (!scope || scope.help) return reply(400, { ok: false });
      const job = { id: event.id, scope };
      previewJob = job;
      reply(202, { accepted: true });
      void generatePreview(job);
      return;
    }

    if (typeof signature !== "string" || !/^[a-f0-9]{128}$/i.test(signature)
      || !verify(null, Buffer.concat([Buffer.from(timestamp), raw]), publicKey, Buffer.from(signature, "hex"))) {
      return reply(401, { ok: false });
    }
    const message = event.d;
    if (event.op !== 0 || event.t !== "GROUP_AT_MESSAGE_CREATE"
      || typeof message?.id !== "string" || !message.id || typeof message.content !== "string") return reply(200, ack);
    const group = message.group_openid;
    if (typeof group !== "string" || !group) return reply(200, ack);
    if (setupCode && !allowedGroups.size) {
      const attempt = message.content.replace(/<@!?[^>]+>/g, "").trim();
      const match = /^ID\s+(\S+)$/i.exec(attempt);
      if (match) {
        const candidate = Buffer.from(match[1]);
        const expected = Buffer.from(setupCode);
        if (candidate.length === expected.length && timingSafeEqual(candidate, expected)) {
          console.info("QQ_GROUP_OPENID=" + JSON.stringify(group));
        }
        return reply(200, ack);
      }
    }
    const command = selectCommand(message.content, config);
    if (!command) return reply(200, ack);
    if (!allowedGroups.has(group)) {
      console.info("QQ brief: command from an unbound group");
      return reply(200, ack);
    }

    const now = Date.now();
    for (const [id, expires] of replies) {
      if (expires < now) replies.delete(id);
    }
    const replyId = group + ":" + message.id;
    if (replies.has(replyId)) return reply(200, ack);
    replies.set(replyId, now + 300000);
    reply(200, ack);
    void runReport(group, message.id, command);
  });
}

function safeError(error) {
  const message = error?.message ?? "";
  return /^(?:QQ (?:token|upload|message \d)(?: (?:HTTP \d+(?:\/\d+)?|response(?: \d+)?))|GitHub HTTP \d+|Incomplete GitHub results)$/.test(message)
    ? message : error?.name ?? "Error";
}

if (require.main === module) {
  const { QQ_APP_ID: appId, QQ_APP_SECRET: secret, QQ_GROUP_OPENIDS, QQ_GROUP_OPENID, QQ_SETUP_CODE, PORT = "9000" } = process.env;
  const groups = (QQ_GROUP_OPENIDS ?? QQ_GROUP_OPENID ?? "").split(",").map(group => group.trim()).filter(Boolean);
  if (!appId || !secret || (!groups.length && !QQ_SETUP_CODE)) throw new Error("Missing QQ bot configuration.");
  createServer({ appId, secret, groups, config: loadConfig(), setupCode: QQ_SETUP_CODE }).listen(Number(PORT), "0.0.0.0");
}

module.exports = { createServer, validationKey };
