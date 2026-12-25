const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");
const { Solar } = require("../assets/lunar.js");

// Exercise the page with synthetic casts only, without a session or network.
const elements = new Map();
function element() {
  return {
    children: [], dataset: {}, handlers: {},
    append(...children) { this.children.push(...children); },
    appendChild(child) { this.append(child); },
    replaceChildren(...children) { this.children = children; },
    addEventListener(type, handler) { this.handlers[type] = handler; },
    setAttribute(name, value) { this[name] = value; },
    querySelector: element,
    scrollIntoView() {}
  };
}
function select(selector) {
  if (selector === "#wealthYears details[open]") {
    return select("#wealthYears").children.find(item => item.open);
  }
  if (!elements.has(selector)) elements.set(selector, element());
  return elements.get(selector);
}
const teacher = vm.createContext({
  Solar, sessionStorage: { getItem: () => null },
  document: { querySelector: select, querySelectorAll: () => [], createElement: element }
});
for (const file of ["teacher-fortune.js", "teacher.js"]) {
  vm.runInContext(readFileSync(join(__dirname, "..", file), "utf8"), teacher);
}

function cast(input = {}) {
  return teacher.calculate({
    castCode: "786777", castTime: "2026-12-25T12:00", question: "財運測試",
    topic: "財運", useGods: ["妻財"], readingMode: "單次占問", timingRule: "auto", ...input
  });
}

test("妻財辰土：先列流年，再按日期顯示進財和防破財時段", () => {
  const result = cast();
  const ctx = teacher.fortuneContext(result);
  const row = ctx.targets.wealth;
  assert.equal(row.branch, "辰");
  const years = teacher.fortuneView("wealth", teacher.fortuneYears(ctx));
  assert.equal(years.length, 13);
  assert.equal(years[0].title, "2026・丙午年");
  assert.equal(years[1].title, "2027・丁未年");
  assert.equal(years[4].label, "最要防破財");
  assert.equal(years[10].label, "最利進財");

  const months = teacher.fortuneView("wealth", teacher.fortuneMonths(ctx, 2027));
  assert.equal(months.map(item => item.title).join("，"),
    "1/1～1/5，1/6～2/3，2/4～4/4，4/5～5/5，5/6～6/5，6/6～7/7，7/8～8/7，8/8～9/7，9/8～10/8，10/9～11/7，11/8～12/7，12/8～12/31");
  assert.equal(months.map(item => item.tone).join(","),
    "caution,income,caution,income,income,income,income,caution,deal,loss,caution,caution");
  assert.equal(months[3].label, "最利進財");
  assert.match(months[5].reason, /子孫生妻財/);
  assert.equal(months[9].label, "最要防破財");
  assert.equal(months[0].annual.title, "2026・丙午年");
  assert.equal(months[2].annual.title, "2027・丁未年");
  assert.match(months[9].context, /流年「進財較順」.*「最要防破財」/);
  const spring = teacher.fortuneView("wealth", teacher.fortuneMonths(ctx, 2030))
    .find(item => item.title === "4/5～5/5");
  assert.match(spring.context, /流年「最要防破財」.*「最利進財」/);
});

test("舊案例重開時保留原時間軸，展開年份後才列出流月", () => {
  const result = cast();
  const timelines = teacher.caseTimelines(result);
  const restored = JSON.parse(JSON.stringify({ ...result, timelines }));
  teacher.renderResult(restored, { fromHistory: true });
  assert.equal(JSON.stringify(restored.timelines), JSON.stringify(timelines));
  const years = select("#wealthYears").children;
  assert.equal(years.length, 13);
  assert.ok(years.every(item => !item.open && item.children.length === 1));
  const details = years[1];
  details.open = true;
  details.handlers.toggle();
  details.handlers.toggle();
  assert.equal(details.children.length, 2);
  const rows = details.children[1].children;
  assert.match(rows.find(item => item.children[0]?.textContent === "4/5～5/5").className, /wealth-income/);
  assert.match(rows.find(item => item.children[0]?.textContent === "10/9～11/7").className, /wealth-loss/);
  assert.match(teacher.resultText(restored), /【2027 年財運・流月】/);
});

test("財運獨立取妻財，可讀伏神，其他占問不沿用舊財運", () => {
  const result = cast({ useGods: ["官鬼", "妻財"] });
  assert.equal(teacher.mainTimingTarget(result).useGod, "官鬼");
  assert.equal(teacher.fortuneContext(result).targets.wealth.branch, "辰");
  teacher.renderFortuneAnalysis(cast({ castCode: "788698" }));
  assert.match(select("#wealthBasis").textContent, /妻財午火・第 3 爻（伏神）/);
  teacher.renderFortuneAnalysis(cast({ topic: "感情婚姻" }));
  assert.equal(select("#wealthAnalysis").dataset.fortune, "love");
  assert.equal(select("#wealthYears").children.length, 13);
  assert.doesNotMatch(select("#wealthBasis").textContent, /妻財午火/);
});

test("同一地支重複時，原應期取第一爻位，財運標明動爻", () => {
  const result = cast({ castCode: "888879" });
  assert.equal(teacher.mainTimingTarget(result).row.position, 3);
  const wealth = teacher.fortuneContext(result).targets.wealth;
  assert.equal(wealth.position, 6);
  assert.equal(wealth.branch, "卯");
});

test("七運總覽與分類共用數據，切換後保留年度，複製只帶所選分類", () => {
  const result = cast({ topic: "工作事業", useGods: ["官鬼", "妻財"] });
  teacher.renderResult(result);
  assert.equal(select("#wealthAnalysis").dataset.fortune, "career");
  const nav = select("#fortuneTopics").children;
  assert.equal(nav.length, 8);
  nav[0].handlers.click();
  const overview = select("#wealthYears").children[1];
  overview.open = true;
  overview.handlers.toggle();
  assert.equal(overview.children[0].children[1].children.length, 7);
  const months = overview.children[1].children.filter(item => item.className === "fortune-overview");
  assert.equal(months.length, 13);
  const april = months.find(item => item.children[0].textContent === "4/5～5/5");
  const tags = april.children[1].children;
  assert.equal(tags[0].children[1].textContent, "最利進財");
  assert.match(teacher.resultText(result), /【2027 年七運總覽・流月】/);
  for (const button of nav.slice(1)) {
    button.handlers.click();
    const next = select("#wealthYears").children[1];
    assert.equal(next.open, true);
    assert.equal(next.dataset.year, 2027);
    assert.equal(button["aria-pressed"], "true");
    assert.ok(teacher.resultText(result).includes("【2027 年" + button.textContent.split(" ")[1] + "・流月】"));
  }
  assert.deepEqual(result.input.useGods, ["官鬼", "妻財"]);
});

test("子孫制官鬼在事業、健康、官非分開判讀，財能接力時改看成果", () => {
  const ctx = teacher.fortuneContext(cast({ castCode: "888886" }));
  const entries = teacher.fortuneMonths(ctx, 2027);
  const winter = entries.find(item => item.branch === "丑").readings;
  assert.equal(winter.career.label, "職位有拉扯");
  assert.equal(winter.health.label, "減壓窗口");
  assert.equal(winter.legal.label, "協商窗口");
  for (const key of ["career", "health", "legal"]) assert.match(winter[key].reason, /子孫制官鬼/);
  const autumn = entries.find(item => item.branch === "亥").readings;
  assert.equal(autumn.career.label, "成果帶動職位");
  assert.match(autumn.career.reason, /子孫生財、財生官/);
  assert.match(autumn.wealth.reason, /本卦空亡，當期逢值/);
});

test("舊盤缺少伏神時可重建，感情用神依占問選擇，其他類別用世應", () => {
  const result = cast({ castCode: "788698", topic: "感情婚姻", useGods: ["官鬼", "妻財"] });
  delete result.hidden;
  for (const row of result.rows) delete row.fushen;
  teacher.renderResult(result, { fromHistory: true });
  const ctx = teacher.fortuneContext(result);
  assert.equal(ctx.targets.wealth.branch, "午");
  assert.equal(ctx.targets.love.relative, "官鬼");
  assert.equal(ctx.targets.health, ctx.shi);
  assert.equal(ctx.targets.people, ctx.ying);
  assert.equal(ctx.targets.family.relative, "父母");
  const other = teacher.fortuneContext(cast({ topic: "工作事業", useGods: ["官鬼"] }));
  assert.equal(other.targets.love, other.ying);
});

test("七運在不同節氣月和閏年皆完整，年度和月度順序一致", () => {
  const ctx = teacher.fortuneContext(cast());
  for (const year of [2027, 2028, 2036]) {
    const entries = teacher.fortuneMonths(ctx, year);
    assert.equal(entries[0].start, year + "/01/01");
    assert.equal(entries.at(-1).end, year + "/12/31");
    const change = entries.find(item => item.annual.year === year);
    assert.equal(change.start, teacher.dateText(teacher.yearBoundary(year)));
    for (let index = 1; index < entries.length; index++) {
      const [y, m, d] = entries[index - 1].end.split("/").map(Number);
      assert.equal(teacher.dateText(new Date(y, m - 1, d + 1)), entries[index].start);
    }
    for (const item of entries) {
      assert.equal(Object.keys(item.readings).length, 7);
      for (const note of Object.values(item.readings)) {
        assert.ok(note.label && note.text && note.reason);
        assert.doesNotMatch(note.reason, /undefined/);
      }
    }
  }
});
