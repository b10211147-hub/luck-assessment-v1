// 七運以同一卦做分類觀察，不改動原占問的主用神和應期。
const fortuneTopics = [
  { id: "wealth", name: "財運", icon: "💰", topic: "財運", guide: "進財、漏財、破財、旺期、收入與守財" },
  { id: "career", name: "事業運", icon: "💼", topic: "工作事業", guide: "工作發展、轉職、升遷、創業與合作" },
  { id: "love", name: "感情運", icon: "💗", topic: "感情婚姻", guide: "桃花、正緣、相處、復合與感情波動" },
  { id: "health", name: "健康運", icon: "🌿", topic: "健康疾病", guide: "身心狀態、作息、壓力與自我照顧。僅作生活提醒，不判斷疾病。" },
  { id: "people", name: "人際貴人運", icon: "🤝", topic: "人際貴人", guide: "貴人、人脈、合作與小人防範。留意傳話失真、搶功或分工不清等具體行為。" },
  { id: "family", name: "家庭運", icon: "🏡", topic: "家宅", guide: "家庭關係、親子相處、家務分工與生活變動" },
  { id: "legal", name: "官非是非運", icon: "⚖️", topic: "官司訴訟", guide: "口舌是非、合約糾紛、利益衝突與官司文件。僅作溝通提醒，不預測訴訟結果。" }
];

function initialFortuneTopic(result) {
  const topic = result.input.topic;
  if ((!topic || topic === "一般／其他") && getUseGods(result.input)[0] === "妻財") return "wealth";
  return fortuneTopics.find(item => item.topic === topic)?.id || "all";
}

function fortuneContext(result) {
  const shi = result.rows[result.palace.shi - 1], ying = result.rows[result.palace.ying - 1];
  const candidates = Object.fromEntries(useGodOptions.map(name => [name, timingCandidates(result, name)]));
  const pick = name => preferredLine(result, candidates[name]);
  const partner = result.input.topic === "感情婚姻" && getUseGods(result.input).find(g => g === "妻財" || g === "官鬼");
  const targets = {
    wealth: pick("妻財"), career: pick("官鬼"), love: partner ? pick(partner) : ying,
    health: shi, people: ying, family: pick("父母"), legal: pick("官鬼")
  };
  const lines = Object.values(candidates).flat();
  const conditions = new Map(lines.map(row => {
    const labels = judgmentsFor(row, result.input).map(item => item.label);
    return [row, { labels, hidden: !result.rows.includes(row) }];
  }));
  return { result, shi, ying, candidates, targets, conditions, months: new Map() };
}

function fortuneLineName(ctx, row) {
  const state = ctx.conditions.get(row);
  const position = row === ctx.shi ? "世" : row === ctx.ying ? "應" : "";
  const type = state.hidden ? "伏神" : row.moving ? "動" : state.labels.includes("暗動") ? "暗動" : "靜";
  return `${position}${row.relative}${row.branch}${row.element}・第 ${row.position} 爻（${type}）`;
}

function fortuneSignal(ctx, row, branch) {
  const { labels, hidden } = ctx.conditions.get(row);
  const relation = periodRelation(branch, row);
  const direct = relation === "value";
  const strong = ["value", "same", "support"].includes(relation);
  const changed = row.moving && row.changedNaJia?.branch === branch;
  const moving = row.moving || labels.includes("暗動");
  const empty = labels.includes("空亡") && !labels.includes("填實") && !direct;
  const limited = empty || (hidden && !direct) || (labels.includes("月破") && !direct)
    || labels.includes("回頭剋") || labels.includes("化退");
  const active = !limited && relation !== "clash" && relation !== "control"
    && (direct || changed || moving || (strong && ["旺", "相"].includes(row.strength)));
  return { row, relation, strong, active, moving, empty, limited, changed, direct, hidden, labels };
}

function fortunePeriod(ctx, branch) {
  const signals = new Map();
  const signal = row => {
    if (!signals.has(row)) signals.set(row, fortuneSignal(ctx, row, branch));
    return signals.get(row);
  };
  // 同一六親多現時，互動看每一爻。已發動和當期值支優先，不讓靜爻蓋過動爻。
  const involved = name => ctx.candidates[name].map(signal)
    .filter(item => item.active)
    .sort((a, b) => Number(b.moving) - Number(a.moving) || Number(b.direct) - Number(a.direct))[0];
  const shi = signal(ctx.shi), ying = signal(ctx.ying);
  const child = involved("子孫"), officer = involved("官鬼"), peer = involved("兄弟");
  const money = involved("妻財"), parent = involved("父母");
  const controls = (a, b) => a && b && elementControls[a.row.element] === b.row.element;
  const supports = (a, b) => a && b && elementGenerates[a.row.element] === b.row.element;
  const connects = (a, b) => a && b && combineBranch[a.row.branch] === b.row.branch;
  const clashes = (a, b) => a && b && clashBranch[a.row.branch] === b.row.branch;
  const officerTarget = officer || signal(ctx.targets.career);
  const officePressure = controls(child, officerTarget) && !controls(parent, child);
  const bridge = officePressure && supports(child, money) && supports(money, officerTarget)
    && !officerTarget.limited && !["clash", "control"].includes(officerTarget.relation);
  return { signal, child, officer, peer, money, parent, shi, ying,
    controls, supports, connects, clashes, officePressure, bridge };
}

// 每類分開解讀當期與觀察爻的關係。相同的生剋不套用相同吉凶。
const fortuneReadings = {
  career: {
    value: ["income", "職位轉折", "職責或升遷安排更明朗，先談清楚權限與待遇。"],
    support: ["income", "發展有助", "適合爭取資源、提案或讓成果被看見。"],
    combine: ["deal", "合作機會", "有機會接觸新團隊，先確認分工與決策權。"],
    clash: ["loss", "職務變動", "留意調職或轉職條件，確認交接與書面承諾。"],
    control: ["caution", "升遷受阻", "考核或決策可能反覆，先釐清哪一項條件未達。"],
    drain: ["caution", "工作量增", "事情變多，留意責任是否超出可用資源。"],
    effort: ["caution", "主動布局", "想轉職或創業，先確認需求、時間和可用人力。"]
  },
  love: {
    value: ["income", "關係明朗", "想看是否適合長久相處，留意彼此是否言行一致。"],
    support: ["income", "感情升溫", "有桃花機會，留意彼此是否都願意主動聯繫。"],
    combine: ["deal", "緣分靠近", "認識新對象或談復合，先看雙方是否都有意願。"],
    clash: ["loss", "感情波動", "步調容易不同，先把誤會說開，避免急著下結論。"],
    control: ["caution", "相處有壓力", "留意承諾與界線，別用猜測代替溝通。"],
    drain: ["caution", "付出失衡", "若總是單方面維繫，先確認彼此需要什麼。"],
    effort: ["caution", "主動交流", "想認識新朋友或修復關係，從一次坦白對話開始。"]
  },
  health: {
    value: ["income", "調整作息", "留意自己的精神與睡眠，安排固定休息時間。"],
    support: ["income", "照顧自己", "把容易維持的休息和活動排進日常。"],
    combine: ["deal", "互相照應", "可以請家人或朋友分擔，給自己一點喘息空間。"],
    clash: ["loss", "作息易亂", "行程變動時，先留出吃飯、睡眠與休息時間。"],
    control: ["caution", "壓力提醒", "把事情分輕重緩急，別讓行程排滿整天。"],
    drain: ["caution", "留意疲勞", "忙碌時也要留意身心負荷，適時停下來。"],
    effort: ["caution", "留意負荷", "留意是否把太多責任攬在身上，適度分工。"]
  },
  people: {
    value: ["income", "人脈活絡", "多和熟悉你能力的人聯繫，明確說出需要的協助。"],
    support: ["income", "貴人助力", "留意有人願意引薦、分享經驗或幫忙協調。"],
    combine: ["deal", "合作牽線", "有機會認識新夥伴，先把彼此的期待說清楚。"],
    clash: ["loss", "人際摩擦", "留意資訊落差或立場不同，先向當事人查證。"],
    control: ["caution", "互信考驗", "區分事實與傳話，說清楚哪些事可以幫忙。"],
    drain: ["caution", "人情負擔", "留意過度承諾，先確認自己能負擔多少。"],
    effort: ["caution", "主動聯繫", "多交流近況，先從小規模合作建立信任。"]
  },
  family: {
    value: ["income", "家務重整", "適合討論住家、長輩照顧與家庭分工。"],
    support: ["income", "家庭和順", "多安排共同時間，讓每個人都有表達的機會。"],
    combine: ["deal", "家人協力", "共同處理家務，留意各自能負擔的時間。"],
    clash: ["loss", "家庭變動", "生活安排容易改變，搬動、修繕或照顧先協調。"],
    control: ["caution", "分工壓力", "別讓照顧與家務全落在一個人身上。"],
    drain: ["caution", "照顧負擔", "留意長輩、孩子與自己的需求是否都被照顧。"],
    effort: ["caution", "家庭協調", "先聽家人怎麼想，再一起調整生活規則。"]
  },
  legal: {
    value: ["caution", "責任確認", "釐清爭議焦點與各自承諾，整理往來紀錄。"],
    support: ["caution", "規範壓力", "留意責任與程序，確認誰負責回覆和跟進。"],
    combine: ["deal", "協商窗口", "有溝通空間，先把雙方可接受的條件列清楚。"],
    clash: ["loss", "爭議升高", "口頭說法容易反覆，先釐清事實、保存原始紀錄。"],
    control: ["caution", "爭點待釐清", "把不同說法逐一核對，避免情緒化回覆。"],
    drain: ["caution", "文書耗時", "留意文件版本與分工，先確認資料是否完整。"],
    effort: ["caution", "利益拉扯", "遇到分潤或合約爭議，先核對實際約定。"]
  }
};

function fortuneInteraction(id, p, target) {
  const { child, officer, money, peer, parent, shi, ying, controls, supports, connects, clashes, officePressure, bridge } = p;
  const message = (tone, label, text, reason) => ({ tone, label, text, reason });
  const childBlocked = controls(parent, child);
  const peerBlocked = controls(officer, peer) && !(officePressure && !bridge);
  const harm = controls(peer, target) && !peerBlocked;
  const hasSource = supports(child, target) && !childBlocked;
  const link = connects(shi, ying) && (shi.active || ying.active);
  const conflict = clashes(shi, ying) && (shi.active || ying.active);
  const support = supports(ying, shi) && ying.active;
  const pressure = controls(ying, shi) && ying.active;
  switch (id) {
    case "wealth":
      if (harm && hasSource && supports(peer, child) && !target.limited && !["clash", "control"].includes(target.relation)) return message("income", "合作生財",
        "合作能帶來客源，先談好分潤，確認收入能落袋。", "兄弟生子孫、子孫生財，分潤有機會轉為收入");
      if (harm) return message("caution", "留意漏財", "留意分潤、競爭與零碎支出，先核對實收。", hasSource ? "兄弟剋財，財爻承接力不足" : "兄弟剋財，未見子孫接力");
      if (peerBlocked && controls(peer, target)) return message("deal", "守財有助",
        "有規則可協調分潤，留意實際執行。", "官鬼制兄弟，分財壓力有緩和空間");
      if (hasSource && !target.limited) return message("income", "開源有助",
        "客源或服務能帶動收入，追蹤成交和回款。", "子孫生妻財，財源有助力");
      if (childBlocked) return message("caution", "開源受限", "流程或文件拖慢接案，留意固定成本。", "父母制子孫，財源受牽制");
      if (officer && supports(target, officer)) return message("caution", "守財優先",
        "收入可能轉為工作成本或責任，留意淨收入。", "妻財生官鬼，財力向外耗用");
      break;
    case "career":
      if (bridge) return message("income", "成果帶動職位",
        "把創意變成可量化的成果，爭取職位或合作。", "子孫生財、財生官，成果可接上職責");
      if (officePressure) return message("caution", "職位有拉扯",
        "升遷看考核與規範；轉職或創業則可發揮自主性。", "子孫制官鬼，自主與職責拉扯");
      if (childBlocked) return message("caution", "流程牽制", "留意審核進度，替創意提案補齊資料。", "父母制子孫，流程限制發揮");
      if (supports(money, target)) return message("income", "業績助力", "把業績和資源整理成具體成果，利於爭取職責。", "妻財生官鬼，成果支撐職位");
      if (supports(officer, parent)) return message("income", "考核有助", "留意主管支持、證照與正式任命流程。", "官鬼生父母，職責與文書相接");
      if (support || link) return message("deal", "合作助力", "有團隊或合作方可談，先確認權責。", support ? "應爻生世，外部有助力" : "世應相合，合作有連結");
      break;
    case "love":
      if (conflict) return message("loss", "感情波動", "互動容易忽冷忽熱，先確認彼此的步調。", "世應相沖，雙方步調有變");
      if (officePressure && target.row.relative === "官鬼" && !bridge) return message("caution", "承諾有壓力",
        "相處愉快和長期承諾需要分開談，別替對方下結論。", "子孫制官鬼，對承諾的期待有落差");
      if (harm && target.row.relative === "妻財") return message("caution", "外界干擾",
        "留意朋友意見或生活分配，先問清彼此感受。", "兄弟剋妻財，外在因素牽動關係");
      if (pressure) return message("caution", "相處有壓力", "碰到意見不合，先說清楚彼此的界線。", "應爻剋世，對方的期待帶來壓力");
      if (link || support || (supports(shi, ying) && shi.active)) return message("deal", "緣分靠近",
        "有互動窗口，認識新對象或復合都要看雙方意願。", link ? "世應相合" : support ? "應爻生世" : "世爻生應，主動投入較多");
      if (hasSource && target.row.relative === "妻財") return message("income", "桃花活絡", "多安排自在的相處，留意對方是否也願意投入。", "子孫生妻財，互動有助力");
      break;
    case "health":
      if (officePressure && !bridge) return message("income", "減壓窗口", "把休息排進日程，找出能分擔的工作。", "子孫制官鬼，留意能讓自己放鬆的事");
      if (controls(officer, shi) || (officer && officer.row === shi)) return message("caution", "留意壓力",
        "忙碌時留意睡眠與情緒，安排休息和支持。", officer.row === shi ? "官鬼持世，責任感較重" : "官鬼剋世，外在壓力較明顯");
      if (childBlocked) return message("caution", "休息不足", "留意照顧責任是否擠壓休息時間，安排分工。", "父母制子孫，休息空間受限");
      if (child && !childBlocked) return message("income", "自我照顧", "留出放鬆時間，保持規律的生活節奏。", "子孫有力，重點在舒緩壓力");
      break;
    case "people":
      if (conflict || pressure) return message("loss", "人際摩擦", "遇到傳話或立場分歧，向當事人確認，先談界線。", conflict ? "世應相沖，立場難合" : "應爻剋世，外界要求較多");
      if (support || supports(parent, shi)) return message("income", "貴人助力",
        "留意引薦、經驗分享與實際協助，說明你需要什麼。", support ? "應爻生世，外部助力較明顯" : "父母生世，長輩或前輩有助力");
      if (link || connects(peer, shi)) return message("deal", "合作牽線", "有機會建立合作，先說明各自能提供什麼。", link ? "世應相合，雙方有連結" : "兄弟合世，同輩互動增加");
      if (peer && !peerBlocked && controls(peer, money)) return message("caution", "利益摩擦", "面對競爭或分潤，先說清資源分配。", "兄弟剋財，同輩利益易有拉扯");
      if (peer && supports(peer, child)) return message("income", "人脈拓展", "透過朋友或同事交流，接觸有共同興趣的人。", "兄弟生子孫，同輩帶動交流");
      break;
    case "family":
      if (childBlocked) return message("caution", "親子磨合", "規矩與孩子的自主空間要平衡，先聽彼此的需求。", "父母剋子孫，長幼期待不同");
      if (controls(money, target)) return message("caution", "家用壓力", "先討論家用、修繕與照顧費用如何分擔。", "妻財剋父母，金錢牽動家庭安排");
      if (conflict || pressure) return message("caution", "家庭協調", "家人的步調可能不同，先談生活習慣和分工。", conflict ? "世應相沖，家人步調有差異" : "應爻剋世，外在要求較多");
      if (officePressure && !bridge) return message("income", "氣氛緩和", "安排親子或家人共處時間，減少把工作壓力帶回家。", "子孫制官鬼，親子互動有助減壓");
      if (link || support || supports(parent, shi)) return message("income", "家人協力", "一起討論家務與照顧分工，讓彼此都有休息時間。", link ? "世應相合" : support ? "應爻生世" : "父母生世，家人支援");
      break;
    case "legal":
      if (officePressure && !bridge) return message("deal", "協商窗口",
        "有緩和口舌的空間，先確認雙方願意討論的條件。", "子孫制官鬼，爭議有緩和空間");
      if (controls(officer, shi) || (officer && officer.row === shi)) return message("caution", "責任壓力",
        "留意爭議、程序與責任歸屬，整理往來紀錄。", officer.row === shi ? "官鬼持世，責任落在自己" : "官鬼剋世，外在壓力增");
      if (controls(money, parent)) return message("caution", "合約爭點",
        "留意分潤、金額與付款約定，核對文件版本。", "妻財剋父母，利益牽動文書");
      if (conflict || (peer && !peerBlocked && controls(peer, money))) return message("loss", "口舌是非",
        "先核對事實與利益分配，避免讓傳話擴大分歧。", conflict ? "世應相沖，雙方立場有分歧" : "兄弟剋財，利益分配有拉扯");
      if (parent && supports(officer, parent)) return message("caution", "文書核對",
        "整理合約、對話紀錄與版本，避免遺漏重要資訊。", "官鬼生父母，爭點牽動文書");
      if (link) return message("deal", "協商窗口", "把雙方可接受的條件寫清楚，再確認共識。", "世應相合，雙方有聯繫");
      break;
  }
  return null;
}

function fortuneBase(id, branch, target, unit) {
  if (id === "wealth") return wealthReading(branch, target.row, unit);
  const key = target.relation === "same" ? "support" : target.relation;
  const [tone, label, text] = fortuneReadings[id][key];
  return { tone, label, text };
}

function fortuneReason(branch, unit, target) {
  const { row, relation, labels } = target;
  const name = row.shiYing ? row.shiYing + "爻" + row.relative : row.relative;
  const period = branch + unit;
  const relationText = {
    value: period + "值" + name, clash: row.branch + branch + "沖", combine: row.branch + branch + "合",
    same: period + "與" + name + "同氣", support: period + "生" + name, control: period + "剋" + name,
    drain: name + "生" + period + "，有耗力之象", effort: name + "剋" + period + "，需主動投入"
  };
  const notes = [relationText[relation]];
  if (target.hidden) notes.push(target.direct ? "伏神逢值" : "伏神待引動");
  if (labels.includes("空亡")) notes.push(target.direct ? "本卦空亡，當期逢值" : labels.includes("填實") ? "起卦逢月建填實" : "本卦空亡，留意延後");
  if (labels.includes("月破")) notes.push(target.direct ? "起卦月破，當期逢值" : "起卦月破");
  for (const tag of ["回頭剋", "回頭生", "化進", "化退"]) if (labels.includes(tag)) notes.push(tag);
  if (target.changed) notes.push("變爻逢值");
  return notes.join("，");
}

function fortuneReading(ctx, period, id, branch, unit) {
  const target = period.signal(ctx.targets[id]);
  const base = fortuneBase(id, branch, target, unit);
  const interaction = fortuneInteraction(id, period, target);
  const reasons = [fortuneReason(branch, unit, target)];
  if (interaction) reasons.push(interaction.reason);
  if (period.officePressure && ["career", "health", "legal"].includes(id)
      && !interaction?.reason.includes("子孫制官鬼") && !interaction?.reason.includes("財生官")) {
    reasons.push(period.bridge ? "子孫生財、財生官，兩者有銜接" : "子孫制官鬼，留意自主與責任的平衡");
  }
  // 合沖和值期保留原標示。當期訊號與六親互動不一致時，並列提醒。
  const fixed = ["value", "clash", "combine"].includes(target.relation);
  let reading = base;
  if (interaction && !fixed && (base.tone === "income" || interaction.tone !== "income")) reading = interaction;
  if (target.limited && reading.tone === "income") {
    reading = { tone: "caution", label: "先看條件", text: "條件尚未明朗，先確認實際進展。" };
  }
  if (interaction && reading !== interaction && interaction.label !== reading.label && interaction.tone !== "income") {
    reasons.push("兼看" + interaction.label);
  }
  return { tone: reading.tone, label: reading.label, text: reading.text, reason: reasons.join("；") };
}

function fortuneEntries(ctx, segments, unit) {
  return segments.map(segment => {
    const period = fortunePeriod(ctx, segment.branch);
    const readings = Object.fromEntries(fortuneTopics.map(({ id }) =>
      [id, fortuneReading(ctx, period, id, segment.branch, unit)]));
    return { ...segment, readings };
  });
}

function fortuneYear(year) {
  const { ganZhi, branch } = yearGanZhiForDate(new Date(year, 6, 1));
  return { year, branch, title: `${year}・${ganZhi}年` };
}

function fortuneYears(ctx) {
  const first = new Date(ctx.result.input.castTime).getFullYear();
  return fortuneEntries(ctx, Array.from({ length: 13 }, (_, index) => fortuneYear(first + index)), "年");
}

function fortuneMonths(ctx, year) {
  if (!ctx.months.has(year)) {
    const segments = monthSegmentsBetween(new Date(year, 0, 1), new Date(year, 11, 31));
    const short = date => date.split("/").slice(1).map(Number).join("/");
    const boundary = dateText(yearBoundary(year));
    const [previous, current] = fortuneEntries(ctx, [fortuneYear(year - 1), fortuneYear(year)], "年");
    const entries = fortuneEntries(ctx, segments.map(item => ({
      ...item, title: `${short(item.start)}～${short(item.end)}`, year,
      annual: item.start < boundary ? previous : current
    })), "月");
    ctx.months.set(year, entries);
  }
  return ctx.months.get(year);
}

function fortuneView(id, entries) {
  if (id === "all") return entries;
  const rows = [];
  for (const entry of entries) {
    const reading = entry.readings[id];
    const previous = rows[rows.length - 1];
    if (entry.start && previous && previous.annual === entry.annual && previous.label === reading.label && previous.text === reading.text) {
      previous.end = entry.end;
      previous.title = previous.title.split("～")[0] + "～" + entry.title.split("～")[1];
      const parts = new Set([...previous.reason.split("；"), ...reading.reason.split("；")]);
      previous.reason = [...parts].join("；");
    } else {
      const annual = entry.annual?.readings[id];
      const contrast = annual && annual.tone !== reading.tone &&
        (annual.tone === "income" || annual.tone === "loss" || reading.tone === "income" || reading.tone === "loss");
      const context = contrast ? `流年「${annual.label}」，這段看「${reading.label}」` : "";
      rows.push({ ...entry, ...reading, context });
    }
  }
  return rows;
}

function fortuneBasis(ctx, id) {
  const name = row => fortuneLineName(ctx, row);
  if (id === "all") return `世爻 ${ctx.shi.relative}${ctx.shi.branch}${ctx.shi.element}　應爻 ${ctx.ying.relative}${ctx.ying.branch}${ctx.ying.element}`;
  const target = ctx.targets[id];
  const main = name(target);
  const secondary = {
    wealth: "子孫生財、兄弟分財與官鬼制兄",
    career: "子孫制官、財生官與父母文書",
    love: target === ctx.ying ? "世應合沖、雙方生剋" : "世應合沖、雙方生剋與伴侶爻",
    health: "子孫與官鬼的消長、世爻受力",
    people: "世應互動、父母與兄弟的助力",
    family: "父母與子孫、世應互動",
    legal: "官鬼與子孫、父母文書、兄弟分利"
  };
  return `主看 ${main}｜兼看${secondary[id]}`;
}

function fortuneElement(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function fortuneLine(entry, tag, id) {
  const row = fortuneElement(tag, id === "all" ? "fortune-overview" : `wealth-line wealth-${entry.tone}`);
  row.append(fortuneElement("strong", "", entry.title));
  if (id === "all") {
    const badges = fortuneElement("span", "fortune-badges");
    for (const topic of fortuneTopics) {
      const reading = entry.readings[topic.id];
      const chip = fortuneElement("span", `wealth-${reading.tone}`);
      chip.append(fortuneElement("span", "", topic.name), fortuneElement("b", "", reading.label));
      badges.append(chip);
    }
    row.append(badges);
  } else {
    const detail = fortuneElement("span", "fortune-detail", entry.text);
    detail.append(fortuneElement("small", "", entry.reason));
    if (entry.context) detail.append(fortuneElement("small", "fortune-contrast", entry.context));
    row.append(fortuneElement("b", "", entry.label), detail);
  }
  return row;
}

function fortuneSummary(ctx, id) {
  const current = ctx.years[0];
  const peak = ctx.years.filter(row => row.readings[id].tone === "income");
  const alerts = ctx.years.filter(row => row.readings[id].tone === "loss");
  const list = items => items.map(item => item.year).join("、");
  const rows = [];
  if (peak.length) rows.push(`${id === "wealth" ? "進財較順" : "較有助力"} ${list(peak)}`);
  if (alerts.length) rows.push(`${id === "wealth" ? "防破財" : "留意變動"} ${list(alerts)}`);
  return rows.length ? rows.join("　｜　") : `起卦年 ${current.year}・${current.readings[id].label}`;
}

function monthHighlights(id, months) {
  const best = months.filter(item => item.tone === "income");
  const alerts = months.filter(item => item.tone === "loss");
  const dates = entries => entries.map(item => item.title).join("、");
  const peak = id === "wealth" ? best.filter(item => item.label === "最利進財") : [];
  const tips = [];
  if (peak.length) tips.push("最利進財 " + dates(peak));
  else if (best.length) tips.push("較有助力 " + dates(best));
  if (alerts.length) tips.push((id === "wealth" ? "防破財 " : "留意變動 ") + dates(alerts));
  return tips.join("　｜　");
}

function renderFortuneAnalysis(result) {
  const panel = $("#wealthAnalysis"), list = $("#wealthYears"), nav = $("#fortuneTopics");
  const ctx = fortuneContext(result);
  ctx.years = fortuneYears(ctx);
  const initial = initialFortuneTopic(result);
  let opened = 0;
  panel.hidden = false;
  nav.replaceChildren();
  const buttons = new Map();
  const topics = [{ id: "all", name: "七運總覽", icon: "" }, ...fortuneTopics];
  function select(id) {
    const topic = topics.find(item => item.id === id);
    for (const [key, button] of buttons) button.setAttribute("aria-pressed", String(id === key));
    panel.dataset.fortune = id;
    $("#fortuneGuide").textContent = topic.guide || "逐年比較七種運勢，點年份看流月，切換分類看白話解讀和六親互動。";
    $("#wealthBasis").textContent = fortuneBasis(ctx, id);
    $("#fortuneSummary").textContent = id === "all" ? "" : fortuneSummary(ctx, id);
    list.replaceChildren();
    for (const entry of fortuneView(id, ctx.years)) {
      const details = fortuneElement("details");
      details.name = "fortune-year";
      details.dataset.year = entry.year;
      details.append(fortuneLine(entry, "summary", id));
      const showMonths = () => {
        if (details.children.length > 1) return;
        const months = fortuneElement("div", "wealth-months");
        const entries = fortuneView(id, fortuneMonths(ctx, entry.year));
        const highlights = id === "all" ? "" : monthHighlights(id, entries);
        if (highlights) months.append(fortuneElement("p", "fortune-highlights", highlights));
        const before = entries.filter(item => item.annual.year < entry.year);
        if (before.length) {
          const end = before[before.length - 1].title.split("～")[1];
          const annual = before[0].annual;
          const label = id === "all" ? "" : "・" + annual.readings[id].label;
          months.append(fortuneElement("p", "fortune-boundary", `1/1～${end} 仍屬${annual.title.split("・")[1]}${label}，立春後換年。`));
        }
        for (const month of entries) {
          months.append(fortuneLine(month, "div", id));
        }
        details.append(months);
      };
      details.addEventListener("toggle", () => {
        if (details.open) {
          opened = entry.year;
          showMonths();
        } else if (opened === entry.year) {
          opened = 0;
        }
      });
      if (opened === entry.year) {
        details.open = true;
        showMonths();
      }
      list.append(details);
    }
  }
  for (const topic of topics) {
    const button = fortuneElement("button", "", topic.icon + (topic.icon ? " " : "") + topic.name);
    button.type = "button";
    button.addEventListener("click", () => select(topic.id));
    buttons.set(topic.id, button);
    nav.append(button);
  }
  select(initial);
}

function fortuneText(result) {
  const id = $("#wealthAnalysis").dataset.fortune || initialFortuneTopic(result);
  const ctx = fortuneContext(result);
  const years = fortuneYears(ctx);
  const year = Number($("#wealthYears details[open]")?.dataset.year);
  const topic = fortuneTopics.find(item => item.id === id);
  const title = topic?.name || "七運總覽";
  const format = entry => id === "all"
    ? entry.title + "｜" + fortuneTopics.map(item => item.name + " " + entry.readings[item.id].label).join("、")
    : `${entry.title}｜${entry.label}：${entry.text}（${entry.reason}）${entry.context ? " " + entry.context : ""}`;
  const lines = ["", `【六爻${title}・流年】`, fortuneBasis(ctx, id), ...fortuneView(id, years).map(format)];
  if (year) lines.push("", `【${year} 年${title}・流月】`, ...fortuneView(id, fortuneMonths(ctx, year)).map(format));
  lines.push("流年取立春後的太歲，流月依節氣。僅供卦象參考。");
  return lines;
}
