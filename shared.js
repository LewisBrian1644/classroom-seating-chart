// ============================================================================
//  班级座位表 v3.1.0 — 共享核心逻辑
//  被 index.html(学生视图) 与 admin.html(管理员) 共同加载。
//  纯逻辑 + localStorage 读写,不依赖 DOM。
//
//  本版变化(2026-12-07 起生效):
//   * 单一初始座位表(48 人 / 26 桌),不再区分 V1/V2。
//   * 方向:第 1 组靠窗(左)、第 5 组靠门(右)，与老师画的教室图一致。
//   * 滚动:每周 组号 -1(从门往窗滚)、排号 -1(往前移一排)。
//   * 教室形状不变:第1组 5 桌(2-6排)、第2/3/4组 6 桌(1-6排)、第5组 3 桌(2-4排)。
//   * 数据版本:换了初始表就让旧数据自动失效(KEY_DATA_VERSION)。
// ============================================================================

const NUM_GROUPS = 5;
const NUM_ROWS = 6;

// 数据版本：改了这个值，旧的本地/云端初始表会被忽略，回落到内置默认表
const DATA_VERSION = '2026-12-07';

// localStorage / KV 键
const KEY_START        = 'seat-semester-start';
const KEY_INITIAL      = 'seat-initial';
const KEY_SKIP         = 'seat-skip-weeks';     // 被手动跳过的换座（JSON 数组，元素是 rotationDate 的 k）
const KEY_DATA_VERSION = 'seat-data-version';

// ============================================================================
//  实际教室形状：每个组有哪些「实际排」(真实存在的桌子)
//  第 1 组靠窗、第 5 组靠门
// ============================================================================
const ACTUAL_ROWS = {
  1: [2, 3, 4, 5, 6],     // 靠窗，5 桌
  2: [1, 2, 3, 4, 5, 6],  // 6 桌
  3: [1, 2, 3, 4, 5, 6],  // 6 桌
  4: [1, 2, 3, 4, 5, 6],  // 6 桌
  5: [2, 3, 4],           // 靠门，3 桌
};

// 假期(这些日期所在的那一次换座跳过)。换座日 = 学期开始 + 7k 天。
const HOLIDAYS = [
  { from: '2026-10-01', to: '2026-10-09', name: '国庆' },
];

// 座位表的最后一天（2027 年高考）。这一天之后不再显示座位表，改显示横幅。
const CHART_END = '2027-06-08';
const FAREWELL_TEXT = '你也在怀念L16吗';

// 预先把日期字符串转成时间戳，避免每次判断都重新解析
const HOLIDAY_RANGES = HOLIDAYS.map((h) => ({
  from: parseDateOnly(h.from).getTime(),
  to: parseDateOnly(h.to).getTime(),
}));
const CHART_END_MS = parseDateOnly(CHART_END).getTime();

// 某天是否已经过了座位表的最后一天
function isAfterChartEnd(date) {
  return dayStart(date).getTime() > CHART_END_MS;
}

// ============================================================================
//  初始座位表(标准坐标)。group = 小组(1-5,固定不变),row = 该小组内的标准排号。
//  students = [左, 右],单人则右侧为 null。
//  来源:老师 2026-12 画的《座位表.xlsx》,48 人 26 桌。
// ============================================================================
function INITIAL_DESKS() {
  return [
    // 第 1 小组(靠窗，5 桌)
    { group: 1, row: 1, students: ['仝亚盈', null] },
    { group: 1, row: 2, students: ['周加灵', '隆竞瑶'] },
    { group: 1, row: 3, students: ['车俊贤', '杨曜铭'] },
    { group: 1, row: 4, students: ['李丞阳', '周钇寰'] },
    { group: 1, row: 5, students: ['余芃澄', '郭振宇'] },

    // 第 2 小组(6 桌)
    { group: 2, row: 1, students: ['鲁唐扬真', null] },
    { group: 2, row: 2, students: ['单俊杰', '鲍奕丞'] },
    { group: 2, row: 3, students: ['蒋滇粤', '王奕霖'] },
    { group: 2, row: 4, students: ['杜卓航', '刘一诺'] },
    { group: 2, row: 5, students: ['王浩宇', null] },
    { group: 2, row: 6, students: ['宋欣哲', '黄启宸'] },

    // 第 3 小组(5 桌)
    { group: 3, row: 1, students: ['李彦节', '马亚勋'] },
    { group: 3, row: 2, students: ['于昕呈', '高若元'] },
    { group: 3, row: 3, students: ['贺奥凯', '蔡磊'] },
    { group: 3, row: 4, students: ['吴子墨', '于阅'] },
    { group: 3, row: 5, students: ['桂钰欢', '唐梓耀'] },

    // 第 4 小组(6 桌)
    { group: 4, row: 1, students: ['叶恒铭', null] },
    { group: 4, row: 2, students: ['韩语哲', '邵振琦'] },
    { group: 4, row: 3, students: ['代一尘', '王传栋'] },
    { group: 4, row: 4, students: ['熊晨伊', '樊霖洁'] },
    { group: 4, row: 5, students: ['陈柯璟', '杨李吉'] },
    { group: 4, row: 6, students: ['代岑', '何炫毅'] },

    // 第 5 小组(靠门，4 桌)
    { group: 5, row: 1, students: ['刘耘松', '李梓维'] },
    { group: 5, row: 2, students: ['李庭葳', '周至柔'] },
    { group: 5, row: 3, students: ['邓轶辰', '郑光朔'] },
    { group: 5, row: 4, students: ['李博文', '刘涛'] },
  ];
}

// 全部桌（含固定桌；固定桌在轮换时会保持原位）
function buildDesks() {
  return loadInitialDesks().map((d) => ({ ...d }));
}

// ============================================================================
//  初始座位表读写(允许管理员覆盖;默认用内置表)
// ============================================================================
function defaultInitialDesks() {
  return INITIAL_DESKS();
}

// 旧版本数据（换了初始表之后）一律作废
function isStaleData() {
  return localStorage.getItem(KEY_DATA_VERSION) !== DATA_VERSION;
}

function loadInitialDesks() {
  if (isStaleData()) return defaultInitialDesks();
  try {
    const raw = localStorage.getItem(KEY_INITIAL);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length) return arr;
    }
  } catch (e) { /* ignore */ }
  return defaultInitialDesks();
}

function saveInitialDesks(desks) {
  localStorage.setItem(KEY_INITIAL, JSON.stringify(desks));
  localStorage.setItem(KEY_DATA_VERSION, DATA_VERSION);
}

// ============================================================================
//  固定桌：鲁唐扬真不参加轮换，永远坐在初始表里给他安排的那一格
// ============================================================================
const FIXED_STUDENT = '鲁唐扬真';

function isFixedDesk(desk) {
  return !!desk && Array.isArray(desk.students) && desk.students.filter(Boolean).includes(FIXED_STUDENT);
}

// 固定桌那一格对应的实际排号。标准排号 -> 该列第 n 个座位；如果那一格在教室里没有座位，返回 undefined。
function fixedSeatRow(group, row) {
  const list = ACTUAL_ROWS[group] || [];
  return list[row - 1];
}

// ============================================================================
//  小组回绕上限 = 该小组(同桌初始所在组)的标准最大排号
//  由初始桌数据推导(管理员改表后自动更新)；固定桌不参与回绕
// ============================================================================
function groupMaxRow(desks) {
  const max = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const d of desks) {
    if (isFixedDesk(d)) continue;
    if (d.row > max[d.group]) max[d.group] = d.row;
  }
  return max;
}

// 标准坐标下的可编辑形状 = 默认形状 ∪ 当前已保存桌的形状。
// 取并集是为了不丢掉历史数据里超出默认形状的桌。
function standardShape() {
  const shape = groupMaxRow(defaultInitialDesks());
  for (const d of loadInitialDesks()) {
    if (!d || !d.group || !d.row) continue;
    if (d.group < 1 || d.group > NUM_GROUPS) continue;
    if (d.row <= NUM_ROWS && d.row > shape[d.group]) shape[d.group] = d.row;
  }
  return shape;
}

// ============================================================================
//  每个组「参与轮换」的排号区间
//  固定桌占掉的格子不算：鲁唐扬真固定在(2,1)，第 2 组就在 2~6 排之间轮转，
//  也就是把第 2 排当作第 1 排，不会转到第 1 排去撞他。
// ============================================================================
function groupRowRange(desks) {
  const range = {};
  for (const d of desks) {
    if (isFixedDesk(d)) continue;
    const r = range[d.group];
    if (!r) range[d.group] = { min: d.row, max: d.row };
    else {
      if (d.row < r.min) r.min = d.row;
      if (d.row > r.max) r.max = d.row;
    }
  }
  return range;
}

// ============================================================================
//  轮换:组 -1(从门往窗滚)、排 -1(往前移一排)
//  排号在该组「参与轮换」的区间里回绕
// ============================================================================
// 对一组桌做轮换（固定桌保持原位）。range 由 groupRowRange 给出，可复用以避免重复计算。
function rotateDesks(desks, range, weeks) {
  return desks.map((d) => {
    // 固定桌：留在初始那一格，不参加轮换
    if (isFixedDesk(d)) return { ...d, group: d.group, stdRow: d.row, fixed: true };
    const g = ((d.group - 1 - weeks) % NUM_GROUPS + NUM_GROUPS) % NUM_GROUPS + 1;
    const rg = range[d.group] || { min: 1, max: 1 };
    const span = rg.max - rg.min + 1;
    const r = ((d.row - rg.min - weeks) % span + span) % span + rg.min;
    return { ...d, group: g, stdRow: r, srcGroup: d.group };
  });
}

function standardPositions(weeks) {
  const desks = buildDesks();
  return rotateDesks(desks, groupRowRange(desks), weeks);
}

// 标准排 → 实际排的映射已改为「列内位次 → 该列第 n 个座位」（见 columnSeats / getActualSeating），
// 两侧第 1 排没有桌子的情况由座位表本身表达，不再需要单独位移函数。

// ============================================================================
//  距离:两桌之间 = |组号差| + |排号差|
// ============================================================================
function distance(g1, r1, g2, r2) {
  return Math.abs(g1 - g2) + Math.abs(r1 - r2);
}

// 最小总距离(即平均值最小)的最优指派:溢出桌 -> 空桌
// 溢出桌数 n 与空桌数 m 都极小(通常 1~3),直接回溯枚举即可求最优。
function assignMinCost(costs) {
  const n = costs.length;
  const m = n ? costs[0].length : 0;
  if (n === 0) return [];
  const assign = new Array(n).fill(-1);
  const used = new Array(m).fill(false);
  let best = Infinity;
  (function dfs(i, total, path) {
    if (i === n) {
      if (total < best) { best = total; for (let k = 0; k < n; k++) assign[k] = path[k]; }
      return;
    }
    for (let j = 0; j < m; j++) {
      if (used[j]) continue;
      used[j] = true;
      path[i] = j;
      dfs(i + 1, total + costs[i][j], path);
      used[j] = false;
    }
  })(0, 0, new Array(n));
  return assign; // assign[i] = 空桌下标
}

// ============================================================================
//  靠窗规则：这 4 桌女生不坐靠窗（第 1 组），落到窗边就与第 2 组最近的普通桌交换
// ============================================================================
// 键与输入都用同一次 sort() 生成，避免手写名字顺序出错
const SPECIAL_DESK_KEYS = new Set(
  [
    ['仝亚盈'],
    ['周加灵', '隆竞瑶'],
    ['杜卓航', '刘一诺'],
    ['熊晨伊', '樊霖洁'],
  ].map((pair) => pair.slice().sort().join('|'))
);

function isSpecialDesk(students) {
  return SPECIAL_DESK_KEYS.has(students.filter(Boolean).slice().sort().join('|'));
}

// 特殊桌落到第 1 组（窗边）时，与第 2 组最近的普通桌互换位置
function swapOutOfWindow(placement) {
  const specials = [];
  for (const [key, desk] of placement) {
    if (desk.group === 1 && desk.special) specials.push({ key, desk });
  }
  const targets = [];
  for (const [key, desk] of placement) {
    if (desk.group === 2 && !desk.special && !desk.fixed) targets.push({ key, desk });
  }

  for (const { key, desk } of specials) {
    let best = null;
    for (const t of targets) {
      const d = distance(desk.group, desk.actualRow, t.desk.group, t.desk.actualRow);
      if (!best || d < best.d) best = { t, d };
    }
    if (!best) continue; // 第 2 组没有可换的普通桌（极端情况），放弃
    const { t } = best;
    const target = t.desk;
    // 互换成对：特殊桌去第 2 组，普通桌去窗边
    placement.set(t.key, { ...desk, group: 2, actualRow: target.actualRow });
    placement.set(key, { ...target, group: 1, actualRow: desk.actualRow });
    targets.splice(targets.indexOf(t), 1);
  }
}

// ============================================================================
//  每组的实际座位（按排号升序），并去掉固定桌占掉的那一格。
//  桌子落座时看的是「列内位次」而不是绝对排号：这样第 2 组的第一个座位
//  天然就是第 2 排，第 2 排就等于该组的「第一排」。
// ============================================================================
function columnSeats(desks) {
  const fixedRows = {};
  for (const d of desks) {
    if (!isFixedDesk(d)) continue;
    const ar = fixedSeatRow(d.group, d.row);
    if (ar != null) (fixedRows[d.group] = fixedRows[d.group] || []).push(ar);
  }
  const seats = {};
  for (let g = 1; g <= NUM_GROUPS; g++) {
    seats[g] = (ACTUAL_ROWS[g] || []).filter((r) => !(fixedRows[g] || []).includes(r));
  }
  return seats;
}

// ============================================================================
//  主入口:给定周数,返回「实际座位表」的完整放置结果
//  返回 Map: key = `${group},${actualRow}` -> { students, group, actualRow, special, fixed }
// ============================================================================
function getActualSeating(weeks) {
  const desks = buildDesks();
  const range = groupRowRange(desks);
  const seats = columnSeats(desks);
  const std = rotateDesks(desks, range, weeks);

  const placement = new Map();
  const overflow = [];

  // 0) 固定桌先落位，把那一格占住
  for (const d of std) {
    if (!d.fixed) continue;
    const actualRow = fixedSeatRow(d.group, d.row);
    if (actualRow == null) continue;
    placement.set(`${d.group},${actualRow}`, { students: d.students, group: d.group, actualRow, special: false, fixed: true });
  }

  // 1) 按「列内位次」落座；该列座位不够的，记为溢出交给补位
  for (const d of std) {
    if (d.fixed) continue;
    const rg = range[d.srcGroup] || { min: d.row, max: d.row };
    const idx = d.stdRow - rg.min;              // 0 = 这一列最靠前的位次
    const col = seats[d.group] || [];
    if (idx >= 0 && idx < col.length) {
      const actualRow = col[idx];
      placement.set(`${d.group},${actualRow}`, { students: d.students, group: d.group, actualRow, special: isSpecialDesk(d.students) });
    } else {
      // 概念位置放在该列最后一排之后，供「距离最小」补位使用
      const last = col.length ? col[col.length - 1] : 0;
      overflow.push({ ...d, actualRow: last + (idx - col.length + 1), special: isSpecialDesk(d.students) });
    }
  }

  // 2) 收集空的实际桌位
  const empty = [];
  for (let g = 1; g <= NUM_GROUPS; g++) {
    for (const r of ACTUAL_ROWS[g]) {
      if (!placement.has(`${g},${r}`)) empty.push({ group: g, row: r });
    }
  }

  // 3) 最优指派:溢出桌 -> 空桌(总距离最小)
  if (overflow.length && empty.length) {
    const costs = overflow.map((o) => empty.map((e) => distance(o.group, o.actualRow, e.group, e.row)));
    const assign = assignMinCost(costs);
    overflow.forEach((o, i) => {
      const j = assign[i];
      if (j >= 0) {
        const e = empty[j];
        placement.set(`${e.group},${e.row}`, { students: o.students, group: e.group, actualRow: e.row, special: o.special });
      }
    });
  }

  // 4) 靠窗规则：这 4 桌女生不坐窗边
  swapOutOfWindow(placement);

  return placement;
}

// ============================================================================
//  日期 / 周 工具
//  换座日 = 学期开始日 + 7k 天(k = 0,1,2,…)。
//  如果某次换座日落在假期里，或这一次被管理员手动「跳过」，那么这一次换座就不发生：
//  这一周沿用上一套座位，下一次换座仍在原定日期 —— 换座日永远是同一个星期几。
// ============================================================================
function getSemesterStart() {
  if (isStaleData()) return new Date('2026-12-07T00:00:00');
  const stored = localStorage.getItem(KEY_START);
  if (stored) return new Date(stored + 'T00:00:00');
  return new Date('2026-12-07T00:00:00');
}

function setSemesterStart(date) {
  localStorage.setItem(KEY_START, formatDate(date));
  localStorage.setItem(KEY_DATA_VERSION, DATA_VERSION);
}

const DAY_MS = 24 * 60 * 60 * 1000;

function parseDateOnly(str) {
  return new Date(str + 'T00:00:00');
}

function dayStart(date) {
  const d = new Date(date.getTime());
  d.setHours(0, 0, 0, 0);
  return d;
}

// 第 k 次换座的日期
function rotationDate(k, start) {
  const base = dayStart(start || getSemesterStart());
  return new Date(base.getTime() + k * 7 * DAY_MS);
}

// 日期是否落在假期里
function inHoliday(date) {
  const t = dayStart(date).getTime();
  for (const h of HOLIDAY_RANGES) {
    if (t >= h.from && t <= h.to) return true;
  }
  return false;
}

// 被手动跳过的换座序号（0 起）
function getSkippedRotations() {
  try {
    const raw = localStorage.getItem(KEY_SKIP);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return [...new Set(arr.map(Number).filter((n) => Number.isInteger(n) && n >= 0))].sort((a, b) => a - b);
  } catch (e) {
    return [];
  }
}

function setSkippedRotations(list) {
  const clean = [...new Set((list || []).map(Number).filter((n) => Number.isInteger(n) && n >= 0))]
    .sort((a, b) => a - b);
  localStorage.setItem(KEY_SKIP, JSON.stringify(clean));
  return clean;
}

// 第 k 次换座是否被跳过（假期 或 手动跳过）。
// baseMs = 学期开始日零点的时间戳，循环里复用同一个值，避免反复读 localStorage。
function isSkippedAt(k, baseMs, skipSet) {
  if (skipSet.has(k)) return true;
  const t = baseMs + k * 7 * DAY_MS;
  for (const h of HOLIDAY_RANGES) {
    if (t >= h.from && t <= h.to) return true;
  }
  return false;
}

// 第 k 次换座是否被跳过（对外保留的版本，内部循环请用 isSkippedAt）
function rotationSkipped(k, skipSet) {
  const set = skipSet || new Set(getSkippedRotations());
  return isSkippedAt(k, dayStart(getSemesterStart()).getTime(), set);
}

// 某日期属于第几套座位（0 起 = 第 1 周）；早于学期开始 → 0
function weeksSinceStart(date) {
  const baseMs = dayStart(getSemesterStart()).getTime();
  const kMax = Math.floor((dayStart(date).getTime() - baseMs) / (7 * DAY_MS));
  if (kMax < 0) return 0;
  const skipSet = new Set(getSkippedRotations());
  let n = -1;
  for (let k = 0; k <= kMax; k++) {
    if (!isSkippedAt(k, baseMs, skipSet)) n++;
  }
  return Math.max(0, n);
}

// 第 n 套座位从哪天开始
function weekStartDate(weekNum) {
  if (weekNum < 0) return rotationDate(0);
  const baseMs = dayStart(getSemesterStart()).getTime();
  const skipSet = new Set(getSkippedRotations());
  let n = -1;
  for (let k = 0; k < 520; k++) {
    if (isSkippedAt(k, baseMs, skipSet)) continue;
    n++;
    if (n === weekNum) return new Date(baseMs + k * 7 * DAY_MS);
  }
  return new Date(baseMs);
}

function formatDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// ============================================================================
//  校验:连续 N 周,每桌都落在有效实际桌位、人数不多不少
// ============================================================================
function verifyRotation(maxWeeks) {
  const desks = buildDesks();
  const expected = desks.reduce((s, d) => s + d.students.filter(Boolean).length, 0);

  for (let w = 0; w <= maxWeeks; w++) {
    const placement = getActualSeating(w);
    let people = 0;
    for (const [key, desk] of placement) {
      if (!(ACTUAL_ROWS[desk.group] || []).includes(desk.actualRow)) {
        return { ok: false, week: w, key, reason: `第${desk.group}组第${desk.actualRow}排不在教室里` };
      }
      people += desk.students.filter(Boolean).length;
    }
    if (people !== expected) {
      return { ok: false, week: w, reason: `人数不对：${people} 人（应为 ${expected} 人），有桌被漏掉或重复` };
    }
  }
  return { ok: true, weeks: maxWeeks + 1, students: expected };
}
