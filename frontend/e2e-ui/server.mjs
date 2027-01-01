import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const backend = path.join(root, "..", "backend");
const data = path.join(here, ".data");
const runs = path.join(data, "runs");
const registryFile = path.join(data, "accounts.json");
const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
const steps = JSON.parse(fs.readFileSync(path.join(here, "steps.json"), "utf8"));
const PORT = Number(process.env.E2E_UI_PORT ?? 4600);
const API = "http://localhost:5000";
const WEB = "http://localhost:3000";
const types = { ".png": "image/png", ".webm": "video/webm", ".zip": "application/zip", ".txt": "text/plain; charset=utf-8" };
const children = new Set();
let active = null;
let sink = null;

fs.mkdirSync(runs, { recursive: true });

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

const registry = () => readJson(registryFile, { active: "", fresh: false, accounts: [] });

function history() {
  return fs.readdirSync(runs).sort().reverse().slice(0, 50).map((id) => {
    const meta = readJson(path.join(runs, id, "meta.json"), {});
    const prepared = readJson(path.join(runs, id, "prepare.json"), null);
    const result = readJson(path.join(runs, id, "result.json"), { tests: [] });
    let status = result.status ?? "error";
    if (active?.id === id) status = "running";
    else if (status === "running") status = "interrupted";
    const rest = result.tests.filter((t) => t.id !== "P00");
    return { id, ...meta, status, tests: prepared ? [prepared, ...rest] : result.tests };
  });
}

function track(child) {
  children.add(child);
  child.stdout.on("data", (chunk) => sink?.write(chunk));
  child.stderr.on("data", (chunk) => sink?.write(chunk));
  child.on("error", (error) => sink?.write(`${error.message}\n`));
  child.on("close", () => children.delete(child));
  return child;
}

function shell(command, cwd, env) {
  const options = { cwd, env: { ...process.env, ...env }, shell: true, detached: process.platform !== "win32" };
  return track(spawn(command, options));
}

function kill(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
    return;
  }
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    child.kill("SIGTERM");
  }
}

const finished = (child) =>
  new Promise((resolve, reject) => {
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`Command exited with code ${code}. Open the full log.`))));
  });

async function up(url) {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(60_000) })).status < 500;
  } catch {
    return false;
  }
}

async function waitFor(url, child, run) {
  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline) {
    if (run.stopped || child.exitCode !== null) break;
    if (await up(url)) return;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  kill(child);
  throw new Error(`No response from ${url}. Open the full log.`);
}

async function build(run, command, cwd, env) {
  if (run.stopped) throw new Error("Stopped");
  run.child = shell(command, cwd, env);
  await finished(run.child);
}

async function prepare(run, report) {
  const apiEnv = { PORT: "5000", TZ: "UTC", CORS_ORIGIN: WEB };
  const webEnv = { TZ: "UTC", NEXT_PUBLIC_API_URL: API, NEXT_PUBLIC_SOCKET_URL: API, NODE_OPTIONS: "--max-old-space-size=8192" };

  report("Checking the backend");
  if (await up(`${API}/check`)) {
    sink.write("Reusing the backend already running on port 5000.\n");
  } else {
    report("Generating the Prisma client");
    await build(run, "pnpm run db:generate", backend, apiEnv);
    report("Building the backend (NestJS)");
    await build(run, "pnpm run build", backend, apiEnv);
    report("Starting the backend");
    const entry = fs.existsSync(path.join(backend, "dist", "main.js")) ? "dist/main" : "dist/src/main";
    const server = shell(`node scripts/with-env.js local --no-confirm -- node ${entry}`, backend, apiEnv);
    await waitFor(`${API}/check`, server, run);
  }

  report("Checking the frontend");
  if (await up(`${WEB}/login`)) {
    sink.write("Reusing the frontend already running on port 3000.\n");
  } else {
    report("Building the frontend (Next.js)");
    await build(run, "pnpm run build", root, webEnv);
    report("Starting the frontend");
    const server = shell("pnpm run start -p 3000", root, webEnv);
    await waitFor(`${WEB}/login`, server, run);
  }
}

async function start(ids, env) {
  const id = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = path.join(runs, id);
  fs.mkdirSync(dir, { recursive: true });
  const roles = [["E", "Educator"], ["S", "Student"]].filter(([key]) => ids.some((i) => i.startsWith(key))).map(([, name]) => name);
  const suite = roles.join(" and ") || (ids[0].startsWith("A") ? "Admin" : "Accounts");
  fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify({ startedAt: Date.now(), suite }));
  const log = fs.createWriteStream(path.join(dir, "log.txt"));
  const run = { id, child: null, stopped: false };
  const startedAt = Date.now();
  let stage = "";

  const elapsed = () => {
    const seconds = Math.floor((Date.now() - startedAt) / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  };
  const record = (status, error = "") => {
    const test = { id: "P00", title: "Prepare app", status, duration: Date.now() - startedAt, step: stage, error, files: [] };
    fs.writeFileSync(path.join(dir, "prepare.json"), JSON.stringify(test));
    fs.writeFileSync(path.join(dir, "result.json"), JSON.stringify({ status: status === "passed" ? "running" : status, tests: [test] }));
  };
  const report = (text) => {
    stage = text;
    sink.write(`\n== ${text} ==\n`);
    record("running");
  };
  const heartbeat = setInterval(() => {
    if (!stage) return;
    sink?.write(`${elapsed()} still working: ${stage}\n`);
    record("running");
  }, 5000);
  const close = () => {
    clearInterval(heartbeat);
    sink = null;
    log.end();
    active = null;
  };

  active = run;
  sink = log;
  try {
    await prepare(run, report);
    if (run.stopped) throw new Error("Stopped");
    stage = "";
    record("passed");
    sink.write(`\n== App is ready (${elapsed()}) ==\n`);
    sink.write("\n== Running Playwright tests ==\n");
    const args = [cli, "test", "-c", "playwright.flows.config.ts", "--grep", `\\[(${ids.join("|")})\\]`];
    run.child = track(spawn(process.execPath, args, { cwd: root, env: { ...process.env, ...env, E2E_RUN_DIR: dir } }));
    run.child.on("close", close);
  } catch (error) {
    sink.write(`\n${error.message}\n`);
    record(run.stopped ? "interrupted" : "failed", run.stopped ? "" : error.message);
    close();
  }
}

function stop() {
  if (!active) return;
  active.stopped = true;
  kill(active.child);
}

function send(res, code, body = "{}", type = "application/json") {
  let content = body;
  if (type.startsWith("text/html")) {
    const tree = fs.readFileSync(path.join(here, "tree.json"), "utf8");
    const script = fs.readFileSync(path.join(here, "tree.js"), "utf8");
    content = String(body).replace("</body>", () => `<script>const TREE = ${tree};\n${script}</script></body>`);
  }
  res.writeHead(code, { "Content-Type": type });
  res.end(content);
}

const count = (value) => String(Math.min(200, Math.max(0, Math.floor(Number(value)) || 0)));

function handlePost(url, body, res) {
  if (url === "/api/stop") {
    stop();
    return send(res, 200);
  }
  if (active) return send(res, 409);
  if (url === "/api/run") {
    const needs = { A: ["A01"], E: ["A01", "A02", "A03", "A06"], S: ["A01", "A02", "A03", "A07"] };
    const picked = steps.filter((s) => body.ids?.includes(s.id));
    if (!picked.length) return send(res, 409);
    const wanted = new Set(picked.flatMap((s) => [...needs[s.id[0]], s.id]));
    const ids = steps.map((s) => s.id).filter((id) => wanted.has(id));
    const people = (value, key) => (picked.some((s) => s.id.startsWith(key)) ? String(Math.max(1, Number(count(value)))) : count(value));
    start(ids, { E2E_EDUCATORS: people(body.educators, "E"), E2E_STUDENTS: people(body.students, "S") });
    return send(res, 200);
  }
  if (url === "/api/account") {
    const current = registry();
    if (body.action === "new" || body.action === "use") {
      const next = body.action === "new" ? { active: "", fresh: true } : { active: body.email, fresh: false };
      fs.writeFileSync(registryFile, JSON.stringify({ ...current, ...next }, null, 2));
      return send(res, 200);
    }
    const ids = { reset: "R01", delete: "D01" };
    if (!ids[body.action] || !current.accounts.some((a) => a.email === body.email)) return send(res, 409);
    start([ids[body.action]], { E2E_TARGET: body.email });
    return send(res, 200);
  }
  return send(res, 404);
}

const server = http.createServer((req, res) => {
  if (![`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(req.headers.host)) return send(res, 403);
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (req.method === "GET" && url.pathname === "/") {
    return send(res, 200, fs.readFileSync(path.join(here, "index.html")), "text/html; charset=utf-8");
  }
  if (req.method === "GET" && url.pathname === "/logo.png") {
    const logo = path.join(root, "public", "edutool-yellow.png");
    return fs.existsSync(logo) ? send(res, 200, fs.readFileSync(logo), "image/png") : send(res, 404);
  }
  if (req.method === "GET" && url.pathname === "/api/data") {
    return send(res, 200, JSON.stringify({ steps, running: Boolean(active), runs: history(), registry: registry() }));
  }
  if (req.method === "GET" && url.pathname.startsWith("/files/")) {
    const file = path.resolve(data, decodeURIComponent(url.pathname.slice(7)));
    if (!file.startsWith(runs + path.sep) || !fs.existsSync(file)) return send(res, 404);
    res.writeHead(200, { "Content-Type": types[path.extname(file)] ?? "application/octet-stream" });
    return fs.createReadStream(file).pipe(res);
  }
  if (req.method === "POST" && req.headers["content-type"] === "application/json") {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      try {
        handlePost(url.pathname, JSON.parse(raw), res);
      } catch {
        send(res, 400);
      }
    });
    return undefined;
  }
  return send(res, 404);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    children.forEach(kill);
    setTimeout(() => process.exit(0), 1000);
  });
}

server.listen(PORT, "127.0.0.1", () => {
  const url = `http://127.0.0.1:${PORT}`;
  console.log(`E2E dashboard: ${url}`);
  const [cmd, args] = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : [process.platform === "darwin" ? "open" : "xdg-open", [url]];
  spawn(cmd, args, { stdio: "ignore" }).on("error", () => {});
});