import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const runs = path.join(here, ".data", "runs");
const PORT = 4601;
const failures = ["failed", "timedOut"];

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function latestResults() {
  const found = new Map();
  if (!fs.existsSync(runs)) return found;
  for (const run of fs.readdirSync(runs).sort().reverse()) {
    for (const test of readJson(path.join(runs, run, "result.json"), { tests: [] }).tests) {
      const done = test.status === "passed" || failures.includes(test.status);
      if (done && !found.has(test.id)) found.set(test.id, test.status);
    }
  }
  return found;
}

function render() {
  const nodes = readJson(path.join(here, "tree.json"), []);
  const latest = latestResults();
  const memo = new Map();

  const statusOf = (id) => {
    if (memo.has(id)) return memo.get(id);
    const node = nodes.find((n) => n.id === id);
    const waiting = node.needs.filter((need) => statusOf(need).key !== "passed");
    let value = { key: "passed", text: "passed" };
    if (!node.run) value = { key: "unavailable", text: "unavailable, not built" };
    else if (waiting.length) value = { key: "blocked", text: `blocked by ${waiting.join(", ")}` };
    else if (node.run.some((s) => failures.includes(latest.get(s)))) value = { key: "failed", text: "failed" };
    else if (!node.run.every((s) => latest.get(s) === "passed")) value = { key: "ready", text: "ready to run" };
    else if (node.partial) value = { key: "partial", text: `partial, ${node.partial}` };
    memo.set(id, value);
    return value;
  };

  const childrenOf = (id) => nodes.filter((n) => n.needs[0] === id);
  const branch = (node) => [node, ...childrenOf(node.id).flatMap(branch)];
  const percent = (list) => Math.round((100 * list.filter((n) => statusOf(n.id).key === "passed").length) / list.length);

  const item = (node) => {
    const status = statusOf(node.id);
    const children = childrenOf(node.id);
    const also = node.needs.slice(1);
    const label = `<b>${node.id}</b> ${node.title} <span class="${status.key}">${status.text}</span>`
      + (also.length ? ` <small>also needs ${also.join(", ")}</small>` : "");
    if (!children.length) return `<li>${label}</li>`;
    const list = branch(node);
    return `<li>${label} <small>branch ${percent(list)}% of ${list.length}</small><ul>${children.map(item).join("")}</ul></li>`;
  };

  const built = nodes.filter((n) => n.run).length;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="refresh" content="5">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Test hierarchy</title><style>
:root { color-scheme: light dark; }
body { font: 14px/2 system-ui, sans-serif; margin: 24px; }
ul { list-style: none; margin: 0; padding-left: 22px; border-left: 2px solid #8884; }
span { padding: 1px 8px; border-radius: 4px; background: #8883; font-size: 12px; }
.passed { background: #98FB98; color: #0B1E3A; }
.failed { background: #FF6B6B; color: #0B1E3A; }
.ready, .partial { background: #FFD166; color: #0B1E3A; }
small { opacity: .7; }
progress { width: 260px; }
</style></head><body><h2>Test hierarchy</h2>
<p>Passed ${percent(nodes)}% <progress max="100" value="${percent(nodes)}"></progress></p>
<p>Built ${built} of ${nodes.length}</p>
<ul>${nodes.filter((n) => !n.needs.length).map(item).join("")}</ul></body></html>`;
}

http
  .createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(render());
  })
  .listen(PORT, "127.0.0.1", () => console.log(`Test hierarchy: http://127.0.0.1:${PORT}`));