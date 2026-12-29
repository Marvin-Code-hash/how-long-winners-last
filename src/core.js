// A winner has proved itself: this many sales, at or under the target cost per sale.
const PROOF = 10;
// It is finished when its spend over 7 days falls under a third of its best 7 days, and its share of the account's
// spend too (so neither the end of a sale period nor a growing account ends an ad),
// or when its last 14 days cost 1.4 times the target or more, with sales too few for bad luck (1 chance in 1,000).
const FADED = 1 / 3,
  OVER = 1.4,
  UNLUCKY = 0.001;
const FIRST_WEEK = 7; // an ad already spending in the first week of the file may be older than the file
const AHEAD = 30; // days

// Chance of n sales or fewer when e are expected (Poisson).
function atMost(n, e) {
  if (e > 400) {
    // Wilson and Hilferty's approximation, then the normal curve
    const k = n + 1,
      z = 3 * Math.sqrt(k) * (1 - 1 / (9 * k) - Math.cbrt(e / k)),
      t = 1 / (1 + 0.2316419 * Math.abs(z)),
      tail =
        (Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI)) *
        t *
        (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return z > 0 ? 1 - tail : tail;
  }
  let term = Math.exp(-e),
    sum = term;
  for (let i = 1; i <= n; i++) sum += term *= e / i;
  return Math.min(1, sum);
}

// The share of winners still going after each number of days (Kaplan and Meier, 1958). A winner still running
// counts for the days it has lasted so far, no more. The range holds the true figure 9 times in 10.
function survival(lives) {
  const list = [...lives].sort((a, b) => a.days - b.days),
    steps = [];
  let left = 1,
    spread = 0,
    half = Infinity,
    low = Infinity,
    high = Infinity;
  for (let i = 0; i < list.length;) {
    const days = list[i].days,
      going = list.length - i;
    let over = 0;
    for (; i < list.length && list[i].days === days; i++) over += list[i].over ? 1 : 0;
    if (!over) continue;
    left *= 1 - over / going;
    spread += going > over ? over / (going * (going - over)) : 0;
    const away = left > 0 && left < 1 ? (1.645 * Math.sqrt(spread)) / Math.abs(Math.log(left)) : 0,
      floor = left > 0 ? left ** Math.exp(away) : 0,
      roof = left > 0 ? left ** Math.exp(-away) : 0;
    steps.push({ days, left });
    if (left <= 0.5 + 1e-9) half = Math.min(half, days);
    if (floor <= 0.5) low = Math.min(low, days);
    if (roof <= 0.5 && left > 0) high = Math.min(high, days);
  }
  return { steps, half, low, high };
}

// Follows every ad day by day. What is decided on a day only uses the days before it.
function follow({ ads, spend, length }, target) {
  const winners = [];
  for (const ad of ads) {
    let sales = 0,
      cost = 0,
      week = 0,
      all = 0,
      sales14 = 0,
      cost14 = 0,
      best = 0,
      most = 0,
      start = -1,
      end = -1,
      why = "",
      on = false;
    if (ad.total < PROOF) continue;
    for (let t = 0; t < length; t++) {
      const s = ad.sales[t],
        e = ad.spend[t];
      sales += s;
      cost += e;
      week += e - (t >= 7 ? ad.spend[t - 7] : 0);
      all += spend[t] - (t >= 7 ? spend[t - 7] : 0);
      sales14 += s - (t >= 14 ? ad.sales[t - 14] : 0);
      cost14 += e - (t >= 14 ? ad.spend[t - 14] : 0);
      if (all < 0.01) continue; // the whole account is off
      const share = week / all;
      best = Math.max(best, share);
      most = Math.max(most, week);
      const faded = share < best * FADED && week < most * FADED,
        dear = sales14 * target * OVER < cost14 && atMost(Math.round(sales14), cost14 / target) < UNLUCKY;
      on = !faded && !dear;
      if (start < 0) {
        if (on && sales >= PROOF && cost <= target * sales) start = t;
      } else if (end < 0 && !on) {
        end = t;
        why = dear ? "cost" : "spend";
        if (faded) {
          // the day it really stopped: the one after its last good day
          const good = (d) =>
            ad.spend[d] > 0 && (ad.spend[d] >= spend[d] * best * FADED || ad.spend[d] >= (most / 7) * FADED);
          while (end > start + 1 && !good(end - 1)) end--;
          if (!(ad.spend[t] + ad.spend[t - 1] + ad.spend[t - 2] > 0)) why = "off";
        }
      }
    }
    if (start < 0) continue;
    winners.push({
      ad,
      name: ad.name,
      start,
      end,
      why,
      over: end >= 0,
      on, // on the last day of the file, even after a pause
      days: Math.max(1, (end < 0 ? length : end) - start),
      old: ad.first < FIRST_WEEK,
      cost: ad.cost / ad.total,
      spend: ad.cost,
    });
  }
  return winners;
}

// The part of the running winners that will be finished within 30 days. It follows the curve as long as at least
// 5 winners lasted that far, then the pace seen after the first month.
function leaving({ dated, winners, steps }, length) {
  const left = (days) => steps.reduce((l, s) => (s.days <= days ? s.left : l), 1);
  let lived = 0,
    over = 0;
  for (const w of winners) {
    const young = w.old ? 0 : AHEAD;
    if (w.days <= young) continue;
    lived += w.days - young;
    over += w.over ? 1 : 0;
  }
  const later = lived ? 1 - Math.exp((-AHEAD * over) / lived) : 0;
  return winners
    .filter((w) => w.on)
    .reduce((sum, w) => {
      const age = length - w.start,
        known = !w.old && dated.filter((d) => d.days >= age + AHEAD / 2).length >= 5 && left(age) > 0;
      return sum + (known ? 1 - left(age + AHEAD) / left(age) : later);
    }, 0);
}

// Everything the page shows.
function read(account, target) {
  const winners = follow(account, target),
    dated = winners.filter((w) => !w.old).sort((a, b) => a.days - b.days || b.over - a.over),
    curve = survival(dated),
    all = { winners, dated, ...curve };
  return {
    ...all,
    running: winners.filter((w) => w.on).length,
    leaving: leaving(all, account.length),
    found: winners.filter((w) => w.start >= account.length - AHEAD).length,
  };
}

// ---- Reading a report ----
function table(text) {
  text = text.replace(/^\uFEFF/, "");
  const top = text.slice(0, 4000),
    many = (c) => top.split(c).length,
    delim = ["\t", ";", ","].reduce((a, c) => (many(c) > many(a) ? c : a), ","),
    rows = [];
  let row = [],
    field = "",
    quoted = false;
  const endRow = () => {
    row.push(field);
    if (row.some((x) => x.trim())) rows.push(row);
    row = [];
    field = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') field += text[++i];
      else quoted = false;
    } else if (c === '"' && !field) quoted = true;
    else if (c === delim) {
      row.push(field);
      field = "";
    } else if (c === "\n") endRow();
    else if (c !== "\r") field += c;
  }
  endRow();
  return rows;
}
// 1234.56, 1,234.56, 1 234,56 or 1.234,56. NaN when it is not a number.
function number(t) {
  if (typeof t === "number") return t;
  t = String(t ?? "").replace(/[^\d.,-]/g, "");
  const dot = t.lastIndexOf("."),
    comma = t.lastIndexOf(",");
  if (comma > dot && !(dot < 0 && /^-?[1-9]\d{0,2}(,\d{3})+$/.test(t)))
    t = t.replace(/\./g, "").replace(",", ".");
  else t = t.replace(/,/g, "");
  return t === "" ? NaN : Number(t);
}
const HEAD = {
  name: [
    /^ad name$/,
    /^nom de la publicite$/,
    /^nom de l'annonce$/,
    /^(ad|publicite|annonce|creative name)$/,
  ],
  day: [/^(day|date|jour)$/],
  start: [/^reporting starts$/, /^debut des rapports$/],
  end: [/^reporting ends$/, /^fin des rapports$/],
  spend: [
    /^(amount spent|montant depense)/,
    /^(spend|total cost|cost|cout|cout total|depenses?)( ?\(.*\))?$/,
  ],
  sales: [
    /^(purchases|achats)$/,
    /^(website purchases|achats sur le site web)$/,
    /^(results|resultats)$/,
    /^(conversions|sales|ventes|orders|commandes)$/,
  ],
  kind: [/^result (indicator|type)$/, /^(indicateur|type) de resultats?$/],
  currency: [/^(currency( code)?|devise|code de devise)$/],
};
const plain = (t) =>
  String(t)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u2019/g, "'")
    .trim()
    .toLowerCase();
const findColumns = (head) => {
  const h = Array.from(head, (x) => plain(x ?? "")),
    out = {};
  for (const k in HEAD) out[k] = HEAD[k].map((r) => h.findIndex((x) => r.test(x))).find((i) => i >= 0) ?? -1;
  if (out.day < 0) out.day = out.start;
  return out;
};
const missing = (cols) =>
  [
    ["day", "day"],
    ["name", "ad name"],
    ["spend", "amount spent"],
    ["sales", "purchases"],
  ]
    .filter(([k]) => cols[k] < 0)
    .map((m) => m[1]);
// Finds the header row and the columns in rows of cells.
function openRows(rows) {
  if (rows.length < 2) throw new Error("There is no table in this file.");
  let best = 0;
  for (let i = 1; i < Math.min(10, rows.length); i++)
    if (missing(findColumns(rows[i])).length < missing(findColumns(rows[best])).length) best = i;
  const cols = findColumns(rows[best]),
    miss = missing(cols);
  if (miss.length === 4)
    throw new Error("There is no table with ads, days, spend and purchases in this file.");
  if (cols.day < 0)
    throw new Error("This file is not split by day. Export it again with one row per ad and per day.");
  if (cols.name < 0) throw new Error("This file is not split by ad. Export it from the Ads tab, by day.");
  if (miss.length) throw new Error(`Column not found: ${miss.join(", ")}.`);
  return { head: rows[best], rows: rows.slice(best + 1), cols };
}

// An Excel file is a zip of XML pages. The browser can unzip it, no library needed.
async function unzip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    files = {};
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("This Excel file is damaged.");
  let at = v.getUint32(end + 16, true);
  for (let i = v.getUint16(end + 10, true); i > 0; i--) {
    const packed = v.getUint16(at + 10, true),
      size = v.getUint32(at + 20, true),
      name = v.getUint16(at + 28, true),
      from = v.getUint32(at + 42, true),
      path = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name));
    files[path] = async () => {
      const start = from + 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true),
        part = bytes.subarray(start, start + size);
      if (!packed) return new TextDecoder().decode(part);
      return new Response(
        new Blob([part]).stream().pipeThrough(new DecompressionStream("deflate-raw")),
      ).text();
    };
    at += 46 + name + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return files;
}
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const written = (xml) =>
  [...xml.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([^<]*)</g)]
    .map((m) => m[1])
    .join("")
    .replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) =>
      hex || dec ? String.fromCodePoint(hex ? parseInt(hex, 16) : +dec) : (NAMED[name] ?? all),
    );
function sheet(xml, shared) {
  const rows = [];
  for (const [, inside] of xml.matchAll(/<(?:\w+:)?row\b[^>]*[^/]>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
    const row = [];
    for (const [, how, cell = ""] of inside.matchAll(
      /<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g,
    )) {
      const ref = /\br="([A-Z]+)/.exec(how),
        type = /\bt="(\w+)"/.exec(how)?.[1],
        raw = /<(?:\w+:)?v[^>]*>([^<]*)</.exec(cell)?.[1] ?? "",
        col = ref ? [...ref[1]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1 : row.length;
      row[col] =
        type === "s" ? shared[+raw] : type === "inlineStr" ? written(cell) : type || raw === "" ? raw : +raw;
    }
    const full = Array.from(row, (x) => x ?? "");
    if (full.some((x) => x !== "")) rows.push(full);
  }
  return rows;
}
async function openExcel(bytes) {
  const files = await unzip(bytes),
    pages = Object.keys(files).filter((f) => /^xl\/worksheets\/[^/]+\.xml$/.test(f)),
    strings = files["xl/sharedStrings.xml"] ? await files["xl/sharedStrings.xml"]() : "",
    shared = [...strings.matchAll(/<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)].map((m) =>
      written((m[1] || "").replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, "")),
    );
  let problem = new Error("There is no table in this file.");
  for (const f of pages.sort((a, b) => a.length - b.length || (a < b ? -1 : 1)))
    try {
      return openRows(sheet(await files[f](), shared));
    } catch (e) {
      problem = e;
    }
  throw problem;
}
// The bytes of a file, Excel or text.
async function openReport(data) {
  const b = new Uint8Array(data);
  if (b[0] === 0x50 && b[1] === 0x4b) return openExcel(b);
  if (b[0] === 0xd0 && b[1] === 0xcf) throw new Error("This is an old Excel file. Save it as .xlsx or CSV.");
  return openRows(table(new TextDecoder(b[0] === 0xff && b[1] === 0xfe ? "utf-16le" : "utf-8").decode(b)));
}

// ---- Days ----
const DAY = 864e5,
  MONTHS = "jan fev|feb mar avr|apr mai|may juin|jun juil|jul aou|aug sep oct nov dec"
    .split(" ")
    .map((m) => new RegExp("^(" + m + ")"));
const dayOf = (y, m, d) => {
  const t = Date.UTC(y, m - 1, d),
    x = new Date(t);
  return x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? t / DAY : null;
};
// A day as a number of days since 1970. For 3/4/2026, both readings: the whole column decides.
function dayIn(t) {
  if (t === "" || t == null) return null;
  if (typeof t === "number") return t > 20000 && t < 80000 ? Math.floor(t) - 25569 : null; // Excel counts from 1900
  t = plain(t);
  let m = /^(\d{4})-?(\d{2})-?(\d{2})(?!\d)/.exec(t);
  if (m) return dayOf(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(t);
  if (m) return { us: dayOf(+m[3], +m[1], +m[2]), eu: dayOf(+m[3], +m[2], +m[1]) };
  const year = /\b(20\d{2})\b/.exec(t)?.[1],
    d = /(?:^|\D)(\d{1,2})(?!\d)/.exec(t.replace(year, ""))?.[1],
    month = MONTHS.findIndex((r) => t.split(/[^a-z]+/).some((w) => r.test(w)));
  return year && d && month >= 0 ? dayOf(+year, month + 1, +d) : null;
}
const FEWEST = 56; // days in the file
// Copies of an ad add up with the original: "Demo - Copy 2" is "Demo".
const original = (name) => name.replace(/(\s*[-\u2013\u2014]\s*(copy|copie)(\s*\d+)?)+$/i, "").trim() || name;
// One line per ad, with its spend and its sales on each day of the file.
function readAds({ head, rows, cols }) {
  const cell = (r, k) => (cols[k] < 0 ? "" : (r[cols[k]] ?? "")),
    read = rows.map((r) => dayIn(cell(r, "day"))),
    both = read.filter((d) => d && typeof d === "object"),
    way = both.every((d) => d.us != null) && !both.every((d) => d.eu != null) ? "us" : "eu",
    byName = new Map(),
    byDay = new Map(),
    money = new Set(),
    kinds = new Set();
  let odd = 0,
    sold = 0;
  rows.forEach((r, i) => {
    const day = read[i] && typeof read[i] === "object" ? read[i][way] : read[i],
      name = original(String(cell(r, "name")).trim()),
      spend = number(cell(r, "spend"));
    if (day == null || !name) return; // a total
    const end = cols.day === cols.start && cols.end >= 0 ? dayIn(cell(r, "end")) : null,
      last = end && typeof end === "object" ? end[way] : end;
    if (last != null && last !== day) return;
    if (!Number.isFinite(spend)) return void (/\d/.test(cell(r, "spend")) && odd++);
    if (spend <= 0) return;
    const sales = number(cell(r, "sales")) || 0,
      ad = byName.get(name) || { name, first: day, total: 0, cost: 0, list: [] };
    ad.first = Math.min(ad.first, day);
    ad.total += sales;
    ad.cost += spend;
    ad.list.push([day, spend, sales]);
    byName.set(name, ad);
    byDay.set(day, (byDay.get(day) || 0) + spend);
    sold += sales;
    if (cell(r, "currency")) money.add(String(cell(r, "currency")).trim().toUpperCase());
    if (cell(r, "kind")) kinds.add(cell(r, "kind"));
  });
  if (byDay.size < 2)
    throw new Error("This file is not split by day. Export it again with one row per ad and per day.");
  let from = Infinity,
    to = -Infinity;
  for (const d of byDay.keys()) [from, to] = [Math.min(from, d), Math.max(to, d)];
  const length = to - from + 1;
  if (length < FEWEST)
    throw new Error(`Only ${length} days in this file. It takes at least ${FEWEST}, and 6 months is better.`);
  if (!sold) throw new Error("No sale in this file, so there is no winner.");
  if (money.size > 1) throw new Error("This file mixes several currencies. Export one account at a time.");
  if (/^result/.test(plain(head[cols.sales])) && kinds.size > 1)
    throw new Error("This file mixes several kinds of results. Export purchases instead.");
  const spend = new Float64Array(length);
  for (const [d, s] of byDay) spend[d - from] = s;
  const ads = [...byName.values()].map(({ list, ...ad }) => {
    ad.first -= from;
    if (ad.total < PROOF) return ad; // it cannot be a winner
    ad.spend = new Float64Array(length);
    ad.sales = new Float64Array(length);
    for (const [d, s, n] of list) {
      ad.spend[d - from] += s;
      ad.sales[d - from] += n;
    }
    return ad;
  });
  return {
    ads,
    spend,
    length,
    from,
    average: spend.reduce((a, b) => a + b, 0) / sold,
    odd,
    currency: [...money][0] || /\(([A-Z]{3})\)/.exec(head[cols.spend])?.[1] || null,
  };
}

// ---- An invented account ----
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// A number of events around m, by adding up waiting times.
function events(r, m) {
  let n = 0;
  for (let at = -Math.log(1 - r()); at <= m; at -= Math.log(1 - r())) n++;
  return n;
}
// Eight months. A new ad every two days, about one in four sells at a good price, and none of them lasts for ever.
const IDEAS =
  "Unboxing|Before and after|Street interview|Three reasons|Customer review|Price comparison|How it works|Problem first|Morning routine|Founder story".split(
    "|",
  );
function inventedReport(seed = 11) {
  const r = random(seed),
    bell = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()),
    out = ["Day,Ad name,Amount spent (USD),Purchases"],
    rows = [],
    made = {};
  for (let born = -40; born < 242; born += 1 + Math.floor(r() * 3)) {
    const idea = IDEAS[Math.floor(r() * IDEAS.length)],
      name = `${idea} ${(made[idea] = (made[idea] || 0) + 1)}`,
      good = r() < 0.27,
      cost = (good ? 24 : 46) * Math.exp(0.14 * bell()),
      size = (good ? 95 : 42) * Math.exp(0.35 * bell()),
      life = good ? 46 * Math.exp(0.75 * bell()) : 6 + 9 * r(),
      cut = r() < 0.4; // switched off at once, or left to fade
    for (let day = Math.max(0, born); day < 242; day++) {
      const age = day - born,
        late = age - life;
      if (late > 0 && (cut || !good || late > 14)) break;
      const spend = size * Math.min(1, 0.35 + age / 8) * Math.exp(0.2 * bell() - Math.max(0, late) / 5);
      rows.push([
        day,
        name,
        spend,
        events(r, (spend / cost) * Math.exp(0.12 * bell() - Math.max(0, late) / 20)),
      ]);
    }
  }
  for (const [day, name, spend, sales] of rows.sort((a, b) => a[0] - b[0]))
    out.push(
      [new Date(Date.UTC(2026, 3, 1 + day)).toISOString().slice(0, 10), name, spend.toFixed(2), sales].join(
        ",",
      ),
    );
  return out.join("\n") + "\n";
}
