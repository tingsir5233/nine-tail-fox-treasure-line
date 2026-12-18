/* 九尾狐寶藏 LineGame — 原創 5x3、20 條連線 slot 引擎。同一份程式碼供網頁（app.js）與 Node 模擬（sim.js）使用。
 * 這裡只放遊戲邏輯與數學，不碰任何 DOM；畫面相關設定在 app.js 的 SYMBOL_VIEW。 */
(function (root) {
  'use strict';

  /* ---------- 盤面 ---------- */
  const ROWS = 3, COLS = 5, N = ROWS * COLS; // 索引 = 列 × COLS + 欄，左上為 0
  const PAY_MIN = 3;                          // 至少 3 連才有賠付；pay 欄位對應 3,4,5 連

  /* ---------- 符號表（唯一資料來源） ----------
   * id = 陣列索引。weight：每格出現權重；pay：3/4/5 連的賠付（單線投注倍數，畫面直接顯示這些數字）。 */
  const SYMBOLS = [
    { name: '玉珠',   weight: 30, pay: [10, 25, 80] },
    { name: '藍寶',   weight: 28, pay: [10, 30, 100] },
    { name: '翡翠',   weight: 26, pay: [15, 35, 125] },
    { name: '紫晶',   weight: 24, pay: [20, 45, 175] },
    { name: '貓頭鷹', weight: 14, pay: [25, 75, 250] },
    { name: '金虎',   weight: 12, pay: [35, 100, 350] },
    { name: '赤龍',   weight: 10, pay: [45, 150, 500] },
    { name: '九尾狐', weight: 8,  pay: [75, 250, 1250] },
  ];
  const SYM_COUNT = SYMBOLS.length;
  const WILD = SYM_COUNT, BONUS = SYM_COUNT + 1;

  /* ---------- 20 條連線：每條列出第 1~5 軸所在的列（0 上、1 中、2 下） ---------- */
  const LINES = [
    [1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2],
    [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [1, 0, 1, 2, 1],
    [1, 2, 1, 0, 1], [0, 1, 1, 1, 0], [2, 1, 1, 1, 2], [0, 1, 0, 1, 0], [2, 1, 2, 1, 2],
    [1, 1, 0, 1, 1], [1, 1, 2, 1, 1], [0, 0, 2, 0, 0], [2, 2, 0, 2, 2], [0, 2, 0, 2, 0],
  ];

  /* ---------- 可調參數（sim.js 可用 JSON 覆寫任一欄位） ---------- */
  const DEFAULT = {
    weights: SYMBOLS.map(s => s.weight), // 一般符號權重（預設取自 SYMBOLS）
    wildW: [0, 5, 5, 5, 0],          // 主遊戲每軸 WILD 權重（只出現在第 2~4 軸）
    bonusW: [11, 0, 11, 0, 11],      // 主遊戲每軸 BONUS 權重（只出現在第 1、3、5 軸，每軸最多 1 個）
    freeWildW: [0, 16, 16, 16, 0],   // 免費旋轉每軸 WILD 權重（較高，配合狐火擴展）
    freeBonusW: [11, 0, 11, 0, 11],  // 免費旋轉每軸 BONUS 權重（可再觸發）
    cap: 5000,                       // 單回合最高贏分（投注倍數）
    fsSpins: { 3: 10 },              // BONUS 數 → 免費旋轉次數
    fsRetrigger: { 3: 10 },          // 免費旋轉中 BONUS 數 → 追加次數
    fsMax: 100,                      // 單回合免費旋轉總數上限
  };
  const LINE_COUNT = LINES.length; // 總投注 = 單線投注 × 20

  /* ---------- 亂數 ---------- */
  // 模擬用、可重現的亂數：xoshiro128**（週期 2^128−1）。
  // 種子先經 splitmix32 展開成 128 位元狀態，不同種子的序列彼此獨立、不會重疊。
  // （舊版用 mulberry32：所有種子共用同一個 2^32 循環，大量模擬時不同種子會用到同一段亂數。）
  function makeRng(seed) {
    let x = seed >>> 0;
    const splitmix32 = () => {
      x = (x + 0x9E3779B9) >>> 0;
      let z = x;
      z = Math.imul(z ^ (z >>> 16), 0x85EBCA6B);
      z = Math.imul(z ^ (z >>> 13), 0xC2B2AE35);
      return (z ^ (z >>> 16)) >>> 0;
    };
    let a = splitmix32(), b = splitmix32(), c = splitmix32(), d = splitmix32();
    const rotl = (v, k) => (v << k) | (v >>> (32 - k));
    return function () {
      const r = Math.imul(rotl(Math.imul(b, 5), 7), 9) >>> 0;
      const t = b << 9;
      c ^= a; d ^= b; b ^= c; a ^= d; c ^= t; d = rotl(d, 11);
      return r / 4294967296;
    };
  }
  function cryptoRng() { // 實際遊玩用
    const buf = new Uint32Array(1);
    return function () {
      root.crypto.getRandomValues(buf);
      return buf[0] / 4294967296;
    };
  }

  /* ---------- 盤面 ---------- */
  function drawSymbol(rng, weights, wildW, bonusW) {
    let total = wildW + bonusW;
    for (const x of weights) total += x;
    let r = rng() * total;
    for (let i = 0; i < weights.length; i++) { r -= weights[i]; if (r < 0) return i; }
    r -= wildW;
    if (r < 0) return WILD;
    return bonusW > 0 ? BONUS : weights.length - 1; // 後者為浮點誤差保底
  }

  // 逐軸抽符號；同一軸 BONUS 最多 1 個
  function drawGrid(rng, cfg, free) {
    const wildW = free ? cfg.freeWildW : cfg.wildW, bonusW = free ? cfg.freeBonusW : cfg.bonusW;
    const g = new Array(N);
    for (let c = 0; c < COLS; c++) {
      let hasBonus = false;
      for (let r = 0; r < ROWS; r++) {
        const s = drawSymbol(rng, cfg.weights, wildW[c], hasBonus ? 0 : bonusW[c]);
        if (s === BONUS) hasBonus = true;
        g[r * COLS + c] = s;
      }
    }
    return g;
  }

  const countBonus = grid => grid.filter(s => s === BONUS).length;

  // BONUS 數 → 次數；表中最小的 key 為門檻，最大的 key 以上同值
  function lookupCount(table, count) {
    const keys = Object.keys(table).map(Number);
    if (count < Math.min(...keys)) return 0;
    return table[Math.min(count, Math.max(...keys))];
  }

  // 免費旋轉：含 WILD 的軸整軸變成 WILD。回傳變化的軸
  function expandWilds(grid) {
    const reels = [];
    for (let c = 0; c < COLS; c++) {
      let has = false;
      for (let r = 0; r < ROWS; r++) if (grid[r * COLS + c] === WILD) has = true;
      if (!has) continue;
      let changed = false;
      for (let r = 0; r < ROWS; r++) { if (grid[r * COLS + c] !== WILD) changed = true; grid[r * COLS + c] = WILD; }
      if (changed) reels.push(c);
    }
    return reels;
  }

  // 每條線由最左軸起算連續相同（WILD 可替代，BONUS 中斷）。回傳 [{ line, sym, n, cells, pay(投注倍數) }]
  function evalLines(grid, cfg) {
    const wins = [];
    LINES.forEach((rows, line) => {
      let sym = -1, n = 0;
      for (let c = 0; c < COLS; c++) {
        const s = grid[rows[c] * COLS + c];
        if (s === BONUS) break;
        if (s !== WILD) {
          if (sym < 0) sym = s;
          else if (s !== sym) break;
        }
        n++;
      }
      if (sym < 0 || n < PAY_MIN) return; // 全是 WILD 的線不賠
      const cells = rows.slice(0, n).map((r, c) => r * COLS + c);
      wins.push({ line, sym, n, cells, pay: SYMBOLS[sym].pay[n - PAY_MIN] / LINE_COUNT });
    });
    return wins;
  }

  /**
   * 玩一回合（主遊戲 + 可能的免費旋轉）。金額單位皆為「投注倍數」。
   * 回傳 { win, base, free, bonusCount, freeSpins, capped, steps }
   * steps（record 為 true 才有內容）：
   *   { type:'spin',      grid, free, index, total }   free 為 true 時 index/total 為第幾次免費旋轉
   *   { type:'expand',    reels, grid }                 WILD 擴展後的盤面
   *   { type:'win',       wins, stepWin }
   *   { type:'freeStart', spins }
   *   { type:'retrigger', add, total }
   */
  function playRound(rng, cfg, record) {
    cfg = cfg || DEFAULT;
    const out = { win: 0, base: 0, free: 0, bonusCount: 0, freeSpins: 0, capped: false, steps: [] };
    const push = st => { if (record) out.steps.push(st); };

    function spinOnce(free, index, total) {
      const grid = drawGrid(rng, cfg, free);
      push({ type: 'spin', grid: grid.slice(), free, index, total });
      const bonus = countBonus(grid);
      if (free) {
        const reels = expandWilds(grid);
        if (reels.length) push({ type: 'expand', reels, grid: grid.slice() });
      }
      const wins = evalLines(grid, cfg);
      let w = 0;
      for (const x of wins) w += x.pay;
      if (w > 0) {
        if (out.win + w >= cfg.cap) { w = cfg.cap - out.win; out.capped = true; }
        out.win += w;
        push({ type: 'win', wins, stepWin: w });
      }
      return { win: w, bonus };
    }

    const base = spinOnce(false);
    out.base = base.win;
    out.bonusCount = base.bonus;

    let total = out.capped ? 0 : lookupCount(cfg.fsSpins, base.bonus);
    if (total) {
      push({ type: 'freeStart', spins: total });
      for (let i = 0; i < total && !out.capped; i++) {
        const r = spinOnce(true, i + 1, total);
        out.free += r.win;
        const add = Math.min(lookupCount(cfg.fsRetrigger, r.bonus), cfg.fsMax - total);
        if (add > 0 && !out.capped) { total += add; push({ type: 'retrigger', add, total }); }
      }
      out.freeSpins = total;
    }
    return out;
  }

  /* ---------- 模擬統計（網頁與 sim.js 共用） ---------- */
  const WIN_BINS = [[1, '0-1'], [5, '1-5'], [20, '5-20'], [100, '20-100'], [1000, '100-1000'], [Infinity, '1000+']];

  function createStats() {
    const dist = { '0': 0 };
    for (const [, label] of WIN_BINS) dist[label] = 0;
    return { spins: 0, tot: 0, base: 0, free: 0, sq: 0, hit: 0, bonus: 0, caps: 0, max: 0, dist };
  }

  function addStats(st, r) {
    const w = r.win;
    st.spins++; st.tot += w; st.base += r.base; st.free += r.free; st.sq += w * w;
    if (w > 0) st.hit++;
    if (r.freeSpins) st.bonus++;
    if (r.capped) st.caps++;
    if (w > st.max) st.max = w;
    st.dist[w === 0 ? '0' : WIN_BINS.find(([hi]) => w < hi)[1]]++;
  }

  // 百分比欄位單位為 %；stderrRTP 為 1 個標準誤（%）
  function summarize(st) {
    const n = st.spins, mean = st.tot / n, sd = Math.sqrt(Math.max(0, st.sq / n - mean * mean));
    return {
      spins: n, RTP: mean * 100, baseRTP: st.base / n * 100, freeRTP: st.free / n * 100,
      hitFreq: st.hit / n * 100, bonusEvery: st.bonus ? Math.round(n / st.bonus) : Infinity,
      maxWin: st.max, caps: st.caps, stdev: sd, stderrRTP: sd / Math.sqrt(n) * 100, dist: st.dist,
    };
  }

  const api = {
    ROWS, COLS, N, WILD, BONUS, SYMBOLS, PAY_MIN, LINES, DEFAULT,
    makeRng, cryptoRng, playRound, evalLines, lookupCount,
    createStats, addStats, summarize,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.SlotEngine = api; // 網頁、Cocos 插件腳本（含原生平台）都從 globalThis.SlotEngine 取用
})(typeof globalThis !== 'undefined' ? globalThis : this);
