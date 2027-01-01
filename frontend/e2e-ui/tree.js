(() => {
  const css = `
  .tree-page{height:100%;display:flex;flex-direction:column;gap:12px}
  .tree-scroll{flex:1;overflow:auto;padding:16px}
  .tree{width:max-content;margin:0 auto}
  .tree ul{display:flex;justify-content:center;margin:0;padding:24px 0 0;position:relative}
  .tree>ul{padding:0}
  .tree li{list-style:none;display:flex;flex-direction:column;align-items:center;position:relative;padding:24px 6px 0}
  .tree li::before,.tree li::after{content:"";position:absolute;top:0;right:50%;width:50%;height:24px;border-top:2px solid var(--line)}
  .tree li::after{right:auto;left:50%;border-left:2px solid var(--line)}
  .tree li:first-child::before,.tree li:last-child::after{border:0}
  .tree li:first-child::after{border-radius:10px 0 0 0}
  .tree li:last-child::before{border-right:2px solid var(--line);border-radius:0 10px 0 0}
  .tree li:only-child::after{border:0;border-left:2px solid var(--line);border-radius:0}
  .tree>ul>li{padding-top:0}
  .tree>ul>li::before,.tree>ul>li::after{display:none}
  .tree ul ul::before{content:"";position:absolute;top:0;left:50%;height:24px;border-left:2px solid var(--line)}
  .tree ul.stack{flex-direction:column;align-items:center}
  .tree ul.stack>li{padding:0 0 10px}
  .tree ul.stack>li::before{display:none}
  .tree ul.stack>li::after{display:block;top:auto;bottom:0;height:10px;width:0;border:0;border-left:2px solid var(--line)}
  .tree ul.stack>li:last-child::after{display:none}
  .node{width:190px;background:var(--card);border:1px solid var(--line);border-top:6px solid var(--muted);border-radius:10px;padding:8px 10px;text-align:center;font-size:12px;box-shadow:0 2px 8px #0002}
  .node.s-passed{border-top-color:#3CB371}.node.s-failed{border-top-color:#E5484D}
  .node.s-ready,.node.s-partial,.node.s-running{border-top-color:#FFCC00}
  .node.s-unavailable{border-style:dashed;opacity:.65}
  .node b{display:block;font-size:13px}
  .node small{display:block;opacity:.75}
  .node progress{width:100%;height:6px}
  .node button{font-size:11px;padding:1px 8px;margin:4px 2px 0}`;
  document.head.insertAdjacentHTML("beforeend", `<style>${css}</style>`);
  document.querySelector("nav").insertAdjacentHTML("beforeend", '<button data-view="tree">Hierarchy</button>');

  const closed = new Set();
  let zoom = 0.8;
  const childrenOf = (id) => TREE.filter((n) => n.needs[0] === id);
  const branch = (node) => [node, ...childrenOf(node.id).flatMap(branch)];

  function statuses() {
    const memo = {};
    const of = (id) => {
      if (memo[id]) return memo[id];
      const node = TREE.find((n) => n.id === id);
      if (!node.run) return (memo[id] = { key: "unavailable", text: "not built" });
      const results = node.run.map(latest);
      const waiting = node.needs.filter((need) => !["passed", "partial"].includes(of(need).key));
      let value = { key: "passed", text: "passed" };
      if (results.includes("running")) value = { key: "running", text: "running" };
      else if (waiting.length) value = { key: "blocked", text: `blocked by ${waiting.join(", ")}` };
      else if (results.some((r) => r === "failed" || r === "timedOut")) value = { key: "failed", text: "failed" };
      else if (!results.every((r) => r === "passed")) value = { key: "ready", text: "ready to run" };
      else if (node.partial) value = { key: "partial", text: `partial: ${node.partial}` };
      return (memo[id] = value);
    };
    TREE.forEach((n) => of(n.id));
    return memo;
  }

  function paint() {
    const status = statuses();
    const percent = (list) => Math.round((100 * list.filter((n) => status[n.id].key === "passed").length) / list.length);
    const item = (node) => {
      const { key, text } = status[node.id];
      const children = childrenOf(node.id);
      const list = branch(node);
      const also = node.needs.slice(1);
      const stack = children.every((c) => !childrenOf(c.id).length) ? "stack" : "";
      return `<li><div class="node s-${key}"><b>${node.id}</b>${esc(node.title)}<small>${esc(text)}</small>
        ${node.run ? `<small>console ${node.run.join(", ")}</small>` : ""}
        ${also.length ? `<small>also needs ${also.join(", ")}</small>` : ""}
        ${children.length ? `<progress max="100" value="${percent(list)}"></progress><small>${percent(list)}% of ${list.length}</small>` : ""}
        ${node.run ? `<button data-go="${node.id}" ${state.running ? "disabled" : ""}>Run</button>` : ""}
        ${children.length ? `<button data-fold="${node.id}">${closed.has(node.id) ? "Show" : "Hide"}</button>` : ""}</div>
        ${children.length && !closed.has(node.id) ? `<ul class="${stack}">${children.map(item).join("")}</ul>` : ""}</li>`;
    };
    const old = app.querySelector(".tree-scroll");
    const position = old ? [old.scrollLeft, old.scrollTop] : null;
    const built = TREE.filter((n) => n.run).length;
    app.innerHTML = `<div class="tree-page"><div class="card head"><h2>Passed ${percent(TREE)}%</h2>
      <span class="tag">built ${built} of ${TREE.length}</span>
      <button data-zoom="-0.1">Zoom out</button><button data-zoom="0.1">Zoom in</button></div>
      <div class="card tree-scroll"><div class="tree" style="zoom:${zoom}"><ul>${TREE.filter((n) => !n.needs.length).map(item).join("")}</ul></div></div></div>`;
    const box = app.querySelector(".tree-scroll");
    if (position) [box.scrollLeft, box.scrollTop] = position;
    else box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2;
  }

  const base = render;
  render = () => {
    if (view !== "tree") return base();
    document.querySelectorAll("[data-view]").forEach((b) => b.classList.toggle("on", b.dataset.view === view));
    paint();
  };

  app.addEventListener("click", (event) => {
    const data = event.target.closest("button")?.dataset;
    if (!data) return;
    if (data.fold && !closed.delete(data.fold)) closed.add(data.fold);
    if (data.zoom) zoom = Math.min(1.4, Math.max(0.4, zoom + Number(data.zoom)));
    if (data.go) post("/api/run", { ids: TREE.find((n) => n.id === data.go).run, ...counts });
  });
})();