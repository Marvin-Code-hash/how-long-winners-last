"use strict";
const $ = (id) => document.getElementById(id);
let account = null,
  found = null,
  target = 0,
  cur = "USD",
  geo = null,
  late = false,
  hovered = null;

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
  money = (x) => {
    const d = x < 10 && x % 1 ? 2 : 0,
      o = { minimumFractionDigits: d, maximumFractionDigits: d };
    return x.toLocaleString("en-US", cur ? { ...o, style: "currency", currency: cur } : o);
  },
  count = (n, word) => n.toLocaleString("en-US") + " " + word + (n === 1 ? "" : "s"),
  tidy = (x) => +x.toPrecision(x < 10 ? 2 : x < 100 ? 2 : 3),
  date = (t) =>
    new Date((account.from + t) * DAY).toLocaleDateString("en-US", {
      timeZone: "UTC",
      month: "short",
      day: "numeric",
      ...(account.length > 330 ? { year: "numeric" } : {}),
    });
const el = (tag, text) => {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  return e;
};
const svg = (tag, at, text) => {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const k in at) e.setAttribute(k, at[k]);
  if (text != null) e.textContent = text;
  return e;
};
const say = (t, bad) => {
  $("msg").textContent = t;
  $("msg").className = bad ? "bad" : "";
};

function load(report, invented) {
  account = readAds(report);
  cur = account.currency;
  target = tidy(account.average);
  $("t").value = target;
  fitWidth();
  $("sign").textContent = cur ? money(0).replace(/[\d.,\s]/g, "") : "";
  say(
    invented
      ? "Invented account"
      : account.odd
        ? `${count(account.odd, "row")} could not be read.`
        : `${count(account.ads.length, "ad")}, ${date(0)} to ${date(account.length - 1)}`,
    account.odd,
  );
  draw(true);
}

const FEW = 5; // winners needed to say anything
// How long the winners last so far, when more than half of them are still running.
const atLeast = () => found.dated[found.dated.length - FEW].days;

function draw(fresh) {
  found = read(account, target);
  const { dated, half, running } = found,
    big = $("big"),
    n = dated.length;
  if (n < FEW) {
    big.textContent = "Too few winners to tell.";
    $("why").textContent =
      `${n ? `Only ${count(n, "ad")} became a winner` : "No ad became a winner"} in this file, and it takes ${FEW}. Load more months, or check the cost below.`;
  } else {
    if (half < Infinity)
      big.replaceChildren("Half of your winners are finished after ", el("b", count(half, "day")), ".");
    else big.replaceChildren("Most of your winners last more than ", el("b", count(atLeast(), "day")), ".");
    const go = Math.round(found.leaving);
    $("why").textContent = !running
      ? `None is running now. You found ${found.found || "none"} in the last 30 days.`
      : `${running} ${running === 1 ? "is" : "are"} running now. Expect ${go ? `about ${go}` : "none"} to finish in the next 30 days. You found ${found.found || "none"} in the last 30.`;
  }
  const older = found.winners.filter((x) => x.old && x.on).length;
  $("older").textContent = older
    ? `${older} more ${older === 1 ? "was" : "were"} already running when this file begins, so not drawn.`
    : "";
  paint(fresh);
}

function paint(fresh) {
  const w = $("plot").clientWidth,
    h = $("plot").clientHeight;
  late = !w && fresh; // no size yet: drawn as soon as there is one
  if (!w) return;
  const { dated, steps, half, low, high } = found,
    n = dated.length,
    longest = Math.max(28, ...dated.map((x) => x.days)),
    small = w < 600,
    L = 46,
    R = 14,
    T = 26,
    B = h - 40,
    X = (d) => L + (Math.min(d, longest) / longest) * (w - L - R),
    Y = (left) => T + (1 - left) * (B - T),
    out = [];
  geo = { w, T, B, n };
  hovered = null;
  $("tip").hidden = true;

  out.push(svg("text", { x: 0, y: 12 }, "Share of winners still going"));
  for (const [left, name] of [
    [1, "100%"],
    [0.5, "50%"],
    [0, "0%"],
  ])
    out.push(
      svg("path", { d: `M${L} ${Y(left)}H${w - R}`, stroke: "#ffffff14" }),
      svg("text", { x: L - 8, y: Y(left) + 4, "text-anchor": "end" }, name),
    );
  const step = [7, 14, 28, 56, 112, 224].find((s) => X(s) - L >= (small ? 44 : 64)) || 364;
  for (let d = 0; X(d) < w - 24 && d <= longest; d += step)
    out.push(svg("text", { x: X(d), y: B + 18, "text-anchor": "middle" }, d));
  out.push(svg("text", { x: w - R, y: h - 4, "text-anchor": "end" }, "Days as a winner"));

  // The winners, shortest life at the top. With no ad still running, their ends would draw the curve itself.
  const row = (B - T) / Math.max(1, n),
    thick = Math.min(14, row > 5 ? row - 2 : row > 2.5 ? row * 0.8 : row);
  dated.forEach((x, i) => {
    x.y = T + (i + 0.5) * row;
    x.end = X(x.days);
    x.bar = svg("rect", {
      class: x.over ? "life" : "life run",
      x: L,
      y: (x.y - thick / 2).toFixed(1),
      width: Math.max(2, x.end - L).toFixed(1),
      height: thick.toFixed(1),
      rx: Math.min(3, thick / 2),
    });
    if (fresh) x.bar.style.setProperty("--wait", ((i / n) * 0.5).toFixed(2) + "s");
    out.push(x.bar);
  });

  if (n >= FEW) {
    let line = `M${L} ${Y(1)}`;
    for (const s of steps) line += `H${X(s.days).toFixed(1)}V${Y(s.left).toFixed(1)}`;
    const top = svg("g", { class: "late", "pointer-events": "none" }),
      y = Y(0.5);
    line += `H${X(longest)}`;
    top.append(
      svg("path", { d: line, fill: "none", stroke: "#0b0b0e", "stroke-width": 7 }),
      svg("path", { d: line, fill: "none", stroke: "#f5f5f7", "stroke-width": 2.5 }),
    );
    if (half < Infinity) {
      const x = X(half),
        far = high < Infinity,
        right = x < w - R - 150,
        at = { x: right ? x + 16 : x - 16, "text-anchor": right ? "start" : "end" };
      top.append(
        svg("path", {
          d: `M${X(low)} ${y}H${far ? X(high) : w - R}`,
          stroke: "#fb923c",
          "stroke-opacity": 0.45,
          "stroke-width": 8,
        }),
        svg("path", {
          d: `M${x} ${y}V${B}`,
          stroke: "#fb923c",
          "stroke-dasharray": "2 4",
          "stroke-width": 1.5,
        }),
        svg("circle", { cx: x, cy: y, r: 7, fill: "#fb923c", stroke: "#0b0b0e", "stroke-width": 3 }),
        svg("text", { ...at, y: y - 32, class: "half" }, count(half, "day")),
        svg(
          "text",
          { ...at, y: y - 13, class: "range" },
          far ? `between ${low} and ${high}` : `at least ${low}`,
        ),
      );
    }
    out.push(top);
  }
  const box = $("svg");
  box.setAttribute("viewBox", `0 0 ${w} ${h}`);
  box.setAttribute("aria-label", `${count(n, "winner")}, by number of days. ${$("big").textContent}`);
  box.replaceChildren(...out);
  box.classList.remove("play");
  if (fresh) {
    box.getBoundingClientRect();
    box.classList.add("play");
  }
}

// ---- One winner under the pointer ----
const WHY = {
  off: "then its spend stopped.",
  spend: "then lost two thirds of its spend.",
  cost: "then cost far more than your target.",
};
function hover(x, px) {
  if (x !== hovered) {
    hovered?.bar.classList.remove("on");
    hovered = x;
    x?.bar.classList.add("on");
  }
  const tip = $("tip");
  tip.hidden = !x;
  if (!x) return;
  tip.replaceChildren(
    el("b", x.name),
    `A winner on ${date(x.start)}, ${x.over ? `lasted ${count(x.days, "day")}, ${WHY[x.why]}` : `still running after ${count(x.days, "day")}.`}`,
    el(
      "div",
      `${money(x.spend)} spent in all, ${money(x.cost)} per sale.${x.over && x.on ? " It is running again." : ""}`,
    ),
  );
  const tw = tip.offsetWidth,
    th = tip.offsetHeight;
  tip.style.left = clamp(px + 16, 0, geo.w - tw) + "px";
  tip.style.top = (x.y > th + 14 ? x.y - th - 14 : x.y + 14) + "px";
}
const point = (e) => {
  if (!geo?.n) return;
  const b = $("plot").getBoundingClientRect(),
    x = e.clientX - b.left,
    i = Math.floor(((e.clientY - b.top - geo.T) / (geo.B - geo.T)) * geo.n);
  hover(found.dated[i] ?? null, x);
};
$("plot").addEventListener("pointermove", point);
$("plot").addEventListener("pointerdown", point);
$("plot").addEventListener("pointerleave", (e) => e.pointerType === "mouse" && hover(null));

const fitWidth = () => ($("t").style.width = Math.max(2, $("t").value.length) + 0.6 + "ch");
$("t").oninput = () => {
  fitWidth();
  if (!(+$("t").value > 0)) return;
  target = +$("t").value;
  draw();
};
$("t").onblur = () => {
  $("t").value = target;
  fitWidth();
};

// ---- Files ----
const open = async (f) => {
  if (!f) return;
  try {
    load(await openReport(await f.arrayBuffer()));
  } catch (e) {
    say(e.message, true);
  }
};
$("mine").onclick = () => $("file").click();
$("file").onchange = () => {
  open($("file").files[0]);
  $("file").value = "";
};
addEventListener("dragover", (e) => {
  e.preventDefault();
  document.body.classList.add("drop");
});
addEventListener("dragleave", (e) => e.relatedTarget || document.body.classList.remove("drop"));
addEventListener("drop", (e) => {
  e.preventDefault();
  document.body.classList.remove("drop");
  open(e.dataTransfer.files[0]);
});
let size = "";
new ResizeObserver(() => {
  const now = $("plot").clientWidth + "x" + $("plot").clientHeight;
  if (now !== size && account) paint(late);
  size = now;
}).observe($("plot"));
load(openRows(table(inventedReport())), true);
