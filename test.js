// node test.js : runs on the script inside index.html, the one people use.
const fs = require("fs"),
  zlib = require("zlib"),
  A = require("assert"),
  src = /<script id="core">([\s\S]*?)<\/script>/.exec(fs.readFileSync(__dirname + "/index.html", "utf8"))[1];
const C = new Function(
  src + ";return{atMost,survival,follow,read,original,dayIn,openReport,readAds,random,events,inventedReport}",
)();
const near = (a, b, e = 1e-9) => A.ok(Math.abs(a - b) <= e, a + " vs " + b);
const file = async (t) => C.readAds(await C.openReport(Buffer.isBuffer(t) ? t : Buffer.from(t)));
const D = (y, m, d) => Date.UTC(y, m - 1, d) / 864e5;
const iso = (d) => new Date(d * 864e5).toISOString().slice(0, 10);
const lives = (t) => t.split(" ").map((x) => ({ days: parseInt(x), over: !x.endsWith("+") }));
const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

// An account by hand: each ad is a function from the day to [spend, sales].
function account(length, ...plans) {
  const spend = new Float64Array(length),
    ads = plans.map((plan, i) => {
      const ad = {
        name: "Ad " + i,
        first: -1,
        total: 0,
        cost: 0,
        spend: new Float64Array(length),
        sales: new Float64Array(length),
      };
      for (let t = 0; t < length; t++) {
        const [e, s] = plan(t) || [0, 0];
        if (e && ad.first < 0) ad.first = t;
        ad.spend[t] = e;
        ad.sales[t] = s;
        ad.cost += e;
        ad.total += s;
        spend[t] += e;
      }
      return ad;
    });
  return { ads, spend, length };
}
const rest = () => [1000, 10]; // the rest of the account, at 100 a sale
const from = (a, b, e, s) => (t) => t >= a && t < b && [e, s];
const table = (n, row, head) => head + "\n" + Array.from({ length: n }, (_, i) => row(i)).join("\n") + "\n";
// A real zip, compressed or not, to test the Excel reader.
function zip(files, packed = true) {
  const parts = [],
    list = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text),
      data = packed ? zlib.deflateRawSync(raw) : raw,
      h = Buffer.alloc(30),
      c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(packed ? 8 : 0, 8);
    h.writeUInt16LE(name.length, 26);
    h.writeUInt16LE(4, 28); // an extra field, as many writers add
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(packed ? 8 : 0, 10);
    c.writeUInt32LE(data.length, 20);
    c.writeUInt32LE(raw.length, 24);
    c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(at, 42);
    parts.push(h, Buffer.from(name), Buffer.alloc(4), data);
    list.push(c, Buffer.from(name));
    at += 34 + name.length + data.length;
  }
  const dir = Buffer.concat(list),
    e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0);
  e.writeUInt16LE(Object.keys(files).length, 10);
  e.writeUInt32LE(dir.length, 12);
  e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, e]);
}

const T = {
  "a known case: leukemia patients under 6-MP (Freireich, 1963)": () => {
    // Weeks in remission, + when still in remission. The published median is 23 weeks.
    const list = lives("6 6 6 6+ 7 9+ 10 10+ 11+ 13 16 17+ 19+ 20+ 22 23 25+ 32+ 32+ 34+ 35+"),
      { steps, half, low, high } = C.survival(list);
    A.equal(half, 23);
    A.deepEqual(
      steps.map((s) => [s.days, +s.left.toFixed(3)]),
      [
        [6, 0.857],
        [7, 0.807],
        [10, 0.753],
        [13, 0.69],
        [16, 0.627],
        [22, 0.538],
        [23, 0.448],
      ],
    );
    A.ok(low <= 23 && high === Infinity);
    // On finished cases only, the answer would be 10.
    A.equal(middle(list.filter((x) => x.over).map((x) => x.days)), 10);
  },
  "with no ad still running, it is the plain median": () => {
    A.equal(C.survival(lives("1 2 3 4 5 6")).half, 3);
    A.equal(C.survival(lives("1 2 3 4 5")).half, 3);
    A.equal(C.survival(lives("5+ 6+ 7")).half, 7);
    A.equal(C.survival(lives("5 6+ 7+")).half, Infinity);
    A.deepEqual(C.survival([]).steps, []);
  },
  "the range holds the true figure about 9 times in 10": () => {
    const r = C.random(2);
    let held = 0;
    for (let k = 0; k < 2000; k++) {
      const { low, high } = C.survival(
        Array.from({ length: 30 }, () => {
          const life = -Math.log(1 - r()) * 40,
            seen = r() * 120;
          return { days: Math.ceil(Math.min(life, seen)), over: life <= seen };
        }),
      );
      held += low <= 28 && high >= 28; // 40 ln 2 = 27.7
    }
    near(held / 2000, 0.9, 0.05);
  },
  "chance of few sales": () => {
    near(C.atMost(0, 3), Math.exp(-3), 1e-12);
    near(C.atMost(2, 3), Math.exp(-3) * (1 + 3 + 4.5), 1e-12);
    near(C.atMost(402, 401), 0.533, 0.005);
    near(C.atMost(340, 401) / C.atMost(340, 399.9), 0.9, 0.12); // both ways of counting meet at 400
  },
  "a winner starts at its 10th sale, if the cost is right": () => {
    const [w] = C.follow(account(80, rest, from(20, 80, 100, 2)), 60);
    A.deepEqual([w.start, w.over, w.on, w.days, w.old], [24, false, true, 56, false]);
    A.equal(C.follow(account(80, rest, from(20, 80, 100, 2)), 49).length, 0);
    A.equal(C.follow(account(80, rest, from(20, 24, 100, 2)), 60).length, 0); // 8 sales
  },
  "switched off: the last day is the last day with spend": () => {
    const [w] = C.follow(account(80, rest, from(20, 50, 100, 2)), 60);
    A.deepEqual([w.start, w.end, w.days, w.why, w.on], [24, 50, 26, "off", false]);
  },
  "spend moved to other ads": () => {
    const [w] = C.follow(
      account(80, rest, (t) => t >= 20 && (t < 50 ? [100, 2] : [20, 0.4])),
      60,
    );
    A.deepEqual([w.end, w.why], [50, "spend"]);
  },
  "too expensive for two weeks": () => {
    const [w] = C.follow(
      account(90, rest, (t) => t >= 20 && [400, t < 50 ? 8 : 3]),
      60,
    );
    A.equal(w.why, "cost");
    A.ok(w.end > 53 && w.end < 64, "" + w.end);
  },
  "a sale period or a day off for the whole account ends nothing": () => {
    const boost = (t) => (t >= 40 && t < 45 ? 6 : t >= 55 && t < 58 ? 0 : 1),
      times = (f) => (t) => (f(t) || [0, 0]).map((x) => x * boost(t));
    const [w] = C.follow(account(80, times(rest), times(from(20, 80, 100, 2))), 60);
    A.deepEqual([w.over, w.on], [false, true]);
  },
  "an account that grows ends nothing": () => {
    const more = Array.from({ length: 12 }, (_, k) => from(20 + 4 * k, 120, 100, 2)),
      list = C.follow(account(120, ...more), 60);
    A.deepEqual([list.length, list.filter((w) => w.over).length], [12, 0]);
  },
  "paused then back: finished once, and running now": () => {
    const [w] = C.follow(
      account(100, rest, (t) => t >= 20 && (t < 40 || t >= 70) && [100, 2]),
      60,
    );
    A.deepEqual([w.end, w.over, w.on], [40, true, true]);
  },
  "ads older than the file are not in the chart": () => {
    const x = C.read(account(80, rest, from(0, 80, 100, 2), from(20, 80, 100, 2)), 60);
    A.deepEqual([x.winners.length, x.dated.length, x.running], [2, 1, 2]);
  },
  "steady ads, exactly on target, seldom end by bad luck": () => {
    const r = C.random(8);
    let ended = 0,
      n = 0;
    for (let k = 0; k < 300; k++) {
      const wild = () => Math.exp(0.25 * (r() + r() + r() - 1.5)),
        a = account(
          140,
          () => [6000 * wild(), 0],
          (t) => {
            if (t < 10) return;
            const e = 500 * wild();
            return [e, C.events(r, (e / 100) * wild())];
          },
        ),
        [w] = C.follow(a, 100);
      if (!w) continue;
      n++;
      ended += w.over;
    }
    A.ok(n > 250 && ended / n < 0.08, ended + " of " + n);
  },
  "whole accounts, against what really happened next": () => {
    const r = C.random(21),
      bell = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()),
      truth = [],
      page = [],
      finished = [];
    let expected = 0,
      real = 0;
    for (let k = 0; k < 40; k++) {
      const plans = [() => [900, 0]];
      for (let born = -60; born < 180; born += 4) {
        const life = 50 * Math.exp(0.8 * bell()),
          cost = 75 * Math.exp(0.1 * bell());
        plans.push((t) => {
          if (t < born || t > born + life) return;
          const e = 300 * Math.exp(0.2 * bell());
          return [e, C.events(r, e / cost)];
        });
      }
      const whole = account(700, ...plans),
        part = (n) => ({
          length: n,
          spend: whole.spend.slice(0, n),
          ads: whole.ads
            .filter((a) => a.first >= 0 && a.first < n)
            .map((a) => {
              const sales = a.sales.slice(0, n);
              return { ...a, sales, spend: a.spend.slice(0, n), total: sales.reduce((x, y) => x + y, 0) };
            }),
        }),
        now = C.read(part(180), 100),
        later = new Map(C.follow(part(210), 100).map((w) => [w.name, w]));
      truth.push(
        ...C.follow(whole, 100)
          .filter((w) => !w.old && w.start < 180)
          .map((w) => w.days),
      );
      page.push(now.half);
      finished.push(middle(now.dated.filter((w) => w.over).map((w) => w.days)));
      expected += now.leaving;
      real += now.winners.filter((w) => w.on && later.get(w.name).over).length;
    }
    const t = middle(truth);
    near(middle(page) / t, 1, 0.12);
    A.ok(middle(finished) / t < 0.8, "finished only: " + middle(finished) + ", true: " + t);
    near(expected / real, 1, 0.12);
  },
  "copies count with the original": () => {
    for (const n of ["Demo - Copy", "Demo - Copy 2", "Demo \u2013 Copie", "Demo - Copy - Copy", "Demo"])
      A.equal(C.original(n), "Demo", n);
    A.equal(C.original("Copy test 2"), "Copy test 2");
    A.equal(C.original("- Copy"), "- Copy");
  },
  "days in every format": () => {
    for (const t of [
      "2026-11-03",
      "2026-11-03T00:00:00",
      "20261103",
      "Nov 3, 2026",
      "Tue, Nov 3, 2026",
      "3 nov. 2026",
      46329,
    ])
      A.equal(iso(C.dayIn(t)), "2026-11-03", String(t));
    A.equal(C.dayIn("5 août 2026"), D(2026, 8, 5));
    A.equal(C.dayIn("1 févr. 2026"), D(2026, 2, 1));
    A.equal(C.dayIn("7 juil. 2026"), D(2026, 7, 7));
    A.deepEqual(C.dayIn("3/11/2026"), { us: D(2026, 3, 11), eu: D(2026, 11, 3) });
    for (const t of ["", "Total", "Total: Account", " --", "2026-13-40", undefined])
      A.equal(C.dayIn(t), null);
  },
  "slashed dates follow the whole column": async () => {
    const two = (x) => String(x).padStart(2, "0"),
      at = (i) => new Date(Date.UTC(2026, 9, 1 + i));
    for (const how of [
      (d) => two(d.getUTCDate()) + "/" + two(d.getUTCMonth() + 1),
      (d) => d.getUTCMonth() + 1 + "/" + d.getUTCDate(),
    ]) {
      const g = await file(table(60, (i) => how(at(i)) + "/2026,A,10,1", "Date,Ad name,Spend,Sales"));
      A.deepEqual([g.length, iso(g.from), g.ads.length], [60, "2026-10-01", 1]);
    }
  },
  "Ads Manager export by day, with copies and a total row": async () => {
    const day = (i) => iso(D(2026, 9, 1) + (i >> 1)),
      g = await file(
        table(
          121,
          (i) =>
            i
              ? `${day(i - 1)},${day(i - 1)},"Demo, blue${i % 2 ? "" : " - Copy"}","1,010.50",2`
              : "2026-09-01,2026-10-30,,121260,240",
          "Reporting starts,Reporting ends,Ad name,Amount spent (USD),Purchases",
        ),
      );
    A.deepEqual([g.currency, g.length, g.ads.length, g.average], ["USD", 60, 1, 505.25]);
    A.deepEqual([g.ads[0].name, g.ads[0].spend[0], g.ads[0].sales[59]], ["Demo, blue", 2021, 4]);
  },
  "Ads Manager export in French": async () => {
    const g = await file(
      table(
        60,
        (i) => `"${iso(D(2026, 10, 1) + i)}";"Vidéo 1";"1 234,50";"${i % 2 ? 30 : ""}"`,
        '\ufeff"Jour";"Nom de la publicité";"Montant dépensé (EUR)";"Achats"',
      ),
    );
    A.deepEqual([g.currency, g.ads[0].name, g.spend[0], g.ads[0].total], ["EUR", "Vidéo 1", 1234.5, 900]);
  },
  "Excel file, with days as Excel numbers": async () => {
    const strings = ["Day", "Ad name", "Amount spent (EUR)", "Purchases", "Demo &amp; co"],
      cell = (col, i, v, how = "") => `<c r="${col}${i}"${how}><v>${v}</v></c>`,
      rows = Array.from(
        { length: 60 },
        (_, i) =>
          `<row r="${i + 2}">${cell("A", i + 2, 46266 + i)}${cell("B", i + 2, 4, ' t="s"')}${cell("C", i + 2, 12.5)}${cell("D", i + 2, 2)}</row>`,
      ),
      sheet = `<worksheet><sheetData><row r="1">${[0, 1, 2, 3].map((i) => cell("ABCD"[i], 1, i, ' t="s"')).join("")}</row>${rows.join("")}</sheetData></worksheet>`,
      g = await file(
        zip({
          "xl/sharedStrings.xml": `<sst>${strings.map((x) => `<si><t>${x}</t></si>`).join("")}</sst>`,
          "xl/worksheets/sheet1.xml": sheet,
        }),
      );
    A.deepEqual([g.length, iso(g.from), g.ads[0].name, g.ads[0].total], [60, "2026-09-01", "Demo & co", 120]);
  },
  "wrong files are refused with a reason": async () => {
    const no = (t, why) => A.rejects(file(t), why),
      by = (n, row, head) => table(n, (i) => iso(D(2026, 1, 1) + i) + row, head);
    await no("hello", /no table/);
    await no("", /no table/);
    await no("PK\x03\x04 not a zip", /damaged/);
    await no("Ad name,Amount spent (EUR),Purchases\nA,1,2\n", /not split by day/);
    await no(
      "Reporting starts,Reporting ends,Ad name,Amount spent (EUR),Purchases\n2026-01-01,2026-03-01,A,1,2\n",
      /not split by day/,
    );
    await no(by(60, ",5,1", "Day,Spend,Sales"), /not split by ad/);
    await no(by(60, ",A,5", "Day,Ad name,Spend"), /Column not found: purchases\./);
    await no(by(30, ",A,5,1", "Day,Ad name,Spend,Sales"), /Only 30 days/);
    await no(by(60, ",A,5,0", "Day,Ad name,Spend,Sales"), /No sale/);
    await no(
      table(
        120,
        (i) => `${iso(D(2026, 1, 1) + (i >> 1))},A,5,1,${i % 2 ? "a" : "b"}`,
        "Day,Ad name,Spend,Results,Result type",
      ),
      /several kinds/,
    );
    await no(
      table(
        120,
        (i) => `${iso(D(2026, 1, 1) + (i >> 1))},A,5,1,${i % 2 ? "EUR" : "USD"}`,
        "Day,Ad name,Spend,Sales,Currency",
      ),
      /several currencies/,
    );
  },
  "invented account": async () => {
    const x = C.read(await file(C.inventedReport()), 26);
    A.deepEqual([x.dated.length, x.half, x.low, x.high, x.running, x.found], [33, 40, 31, 76, 10, 3]);
    A.equal(Math.round(x.leaving), 4);
    A.equal(C.inventedReport(), fs.readFileSync(__dirname + "/examples/ads-by-day.csv", "utf8"));
  },
};
(async () => {
  let bad = 0;
  for (const [name, f] of Object.entries(T))
    try {
      await f();
      console.log("ok   " + name);
    } catch (e) {
      bad++;
      console.log("FAIL " + name + ": " + e.message);
    }
  console.log(bad ? bad + " failed" : Object.keys(T).length + " tests passed");
  process.exit(bad ? 1 : 0);
})();
