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
vm.runInContext(readFileSync(join(__dirname, "../teacher.js"), "utf8"), teacher);

function cast(input = {}) {
  return teacher.calculate({
    castCode: "786777", castTime: "2026-12-25T12:00", question: "財運測試",
    topic: "財運", useGods: ["妻財"], readingMode: "單次占問", timingRule: "auto", ...input
  });
}

test("妻財辰土：先列流年，再按日期顯示進財和防破財時段", () => {
  const result = cast();
  const row = teacher.wealthTarget(result);
  assert.equal(row.branch, "辰");
  const years = teacher.wealthYears(result, row);
  assert.equal(years.length, 13);
  assert.equal(years[0].title, "2026・丙午年");
  assert.equal(years[1].title, "2027・丁未年");
  assert.equal(years[4].label, "最要防破財");
  assert.equal(years[10].label, "最利進財");

  const months = teacher.wealthMonths(2027, row);
  assert.equal(months.map(item => item.title).join("，"),
    "1/1～1/5，1/6～2/3，2/4～4/4，4/5～5/5，5/6～8/7，8/8～9/7，9/8～10/8，10/9～11/7，11/8～12/31");
  assert.equal(months.map(item => item.tone).join(","),
    "caution,income,caution,income,income,caution,deal,loss,caution");
  assert.equal(months[3].label, "最利進財");
  assert.equal(months[7].label, "最要防破財");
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
  assert.match(details.children[1].children[3].className, /wealth-income/);
  assert.match(details.children[1].children[7].className, /wealth-loss/);
  assert.match(teacher.resultText(restored), /【2027 年財運・流月】/);
});

test("財運獨立取妻財，可讀伏神，其他占問不沿用舊財運", () => {
  const result = cast({ useGods: ["官鬼", "妻財"] });
  assert.equal(teacher.mainTimingTarget(result).useGod, "官鬼");
  assert.equal(teacher.wealthTarget(result).branch, "辰");
  teacher.renderWealthAnalysis(cast({ castCode: "788698" }));
  assert.match(select("#wealthBasis").textContent, /妻財午火・第 3 爻（伏神）/);
  teacher.renderWealthAnalysis(cast({ topic: "感情婚姻" }));
  assert.equal(select("#wealthAnalysis").hidden, true);
  assert.equal(select("#wealthYears").children.length, 0);
});

test("同一地支重複時，原應期取第一爻位，財運標明動爻", () => {
  const result = cast({ castCode: "888879" });
  assert.equal(teacher.mainTimingTarget(result).row.position, 3);
  assert.equal(teacher.wealthTarget(result).position, 6);
  assert.equal(teacher.wealthTarget(result).branch, "卯");
});
