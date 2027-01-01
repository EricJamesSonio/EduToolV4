import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const data = path.join(here, ".data");
const runs = path.join(data, "runs");
const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
const steps = JSON.parse(fs.readFileSync(path.join(here, "steps.json"), "utf8"));
const PORT = Number(process.env.E2E_UI_PORT ?? 4600);
const types = { ".png": "image/png", ".webm": "video/webm", ".zip": "application/zip", ".txt": "text/plain; charset=utf-8" };
let active = null;

fs.mkdirSync(runs, { recursive: true });

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function history() {
  return fs.readdirSync(runs).sort().reverse().slice(0, 50).map((id) => {
    const meta = readJson(path.join(runs, id, "meta.json"), {});
    const result = readJson(path.join(runs, id, "result.json"), { tests: [] });
    let status = result.status ?? "error";
    if (active?.id === id) status = "running";
    else if (status === "running") status = "interrupted";
    return { id, ...meta, status, tests: result.tests };
  });
}

function start(ids) {
  const id = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = path.join(runs, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify({ startedAt: Date.now(), selected: ids }));
  const log = fs.createWriteStream(path.join(dir, "log.txt"));
  const args = [cli, "test", "-c", "playwright.flows.config.ts", "--grep", `\\[(${ids.join("|")})\\]`];
  const child = spawn(process.execPath, args, { cwd: root, env: { ...process.env, E2E_RUN_DIR: dir } });
  child.stdout.pipe(log, { end: false });
  child.stderr.pipe(log, { end: false });
  child.on("close", () => {
    log.end();
    active = null;
  });
  active = { id, child };
}

function stop() {
  if (!active) return;
  if (process.platform === "win32") spawn("taskkill", ["/pid", String(active.child.pid), "/T", "/F"]);
  else active.child.kill("SIGINT");
}

function send(res, code, body, type = "application/json") {
  res.writeHead(code, { "Content-Type": type });
  res.end(body);
}

const server = http.createServer((req, res) => {
  if (![`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(req.headers.host)) return send(res, 403, "{}");
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (req.method === "GET" && url.pathname === "/") {
    return send(res, 200, fs.readFileSync(path.join(here, "index.html")), "text/html; charset=utf-8");
  }
  if (req.method === "GET" && url.pathname === "/api/data") {
    return send(res, 200, JSON.stringify({ steps, running: Boolean(active), runs: history() }));
  }
  if (req.method === "GET" && url.pathname.startsWith("/files/")) {
    const file = path.resolve(data, decodeURIComponent(url.pathname.slice(7)));
    if (!file.startsWith(runs + path.sep) || !fs.existsSync(file)) return send(res, 404, "{}");
    res.writeHead(200, { "Content-Type": types[path.extname(file)] ?? "application/octet-stream" });
    return fs.createReadStream(file).pipe(res);
  }
  if (req.method === "POST" && req.headers["content-type"] === "application/json") {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      if (url.pathname === "/api/stop") {
        stop();
        return send(res, 200, "{}");
      }
      let ids = [];
      try {
        const wanted = JSON.parse(body).ids;
        ids = steps.map((s) => s.id).filter((id) => wanted.includes(id));
      } catch {
        return send(res, 400, "{}");
      }
      if (url.pathname !== "/api/run" || active || ids.length === 0) return send(res, 409, "{}");
      start(ids);
      return send(res, 200, "{}");
    });
    return undefined;
  }
  return send(res, 404, "{}");
});

server.listen(PORT, "127.0.0.1", () => {
  const url = `http://127.0.0.1:${PORT}`;
  console.log(`E2E dashboard: ${url}`);
  const [cmd, args] = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : [process.platform === "darwin" ? "open" : "xdg-open", [url]];
  spawn(cmd, args, { stdio: "ignore" }).on("error", () => {});
});