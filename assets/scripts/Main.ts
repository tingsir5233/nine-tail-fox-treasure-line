/* 九尾狐寶藏 LineGame — Cocos 版進入點：20 條連線、狐火擴展 WILD。共用介面在 SlotBase.ts，數學在 engine.js。 */
import { _decorator, Node, Graphics, tween } from 'cc';
import { SlotBase, GameDef, StepPlayer, REEL_STOP_MS } from './SlotBase';
import { fmt, round2, hsl, gfx, mk, rr, circle, poly, text, col, C, opacity, setAlpha } from './ui';

const { ccclass } = _decorator;

const lineColor = (i: number) => hsl((i * 47) % 360, 90, 62); // 每條連線的顏色

@ccclass('Main')
export class Main extends SlotBase {
  def: GameDef = {
    name: 'LineGame',
    gameId: 'line',
    storeKey: 'foxslot-line',
    boardInner: { land: 760, port: 680 },
    tabletTitle: '固定連線',
    tabletRows: 1,
    payTitle: '賠付表（單位：單線投注倍數，單線投注 = 總投注 ÷ 20）',
    rtpNote: '理論回報率（RTP）約 96%，由 Node 模擬 3,000 萬局估算，仍有隨機誤差，並非保證。',
    simNote: '結果最後一行的「統計誤差」就是這次模擬 RTP 的可信範圍；局數越多越準，要更精確請改用 Node 腳本。',
  };

  onLoad() {
    super.onLoad();
    this.def.payTitle = `賠付表（單位：單線投注倍數，單線投注 = 總投注 ÷ ${this.E.LINES.length}）`;
  }

  protected idleSymbol(i: number) { return [7, 4, 0, 5, 6][(i + ((i / this.COLS) | 0)) % 5]; } // 開場展示盤面
  protected tabletValues() { return [String(this.E.LINES.length)]; }
  protected payHead(n: number) { return `${n} 連`; }

  protected ruleLines() {
    const E = this.E, CFG = this.CFG;
    return [
      `5 軸 × 3 列，固定 ${E.LINES.length} 條連線，總投注平均分配到每條線。`,
      '同一條線上，從最左邊第 1 軸起連續 3 個或以上相同符號即為獲勝；每條線只算最高的一組，各條線贏分相加。',
      'WILD 只出現在第 2、3、4 軸，可替代任何一般符號；BONUS 會中斷連線。',
      `BONUS 只出現在第 1、3、5 軸，出現 3 個觸發 ${E.lookupCount(CFG.fsSpins, Infinity)} 次免費旋轉。`,
      '狐火擴展：免費旋轉中，只要某軸出現 WILD，整軸都會變成 WILD。',
      `免費旋轉中再出現 3 個 BONUS，追加 ${E.lookupCount(CFG.fsRetrigger, Infinity)} 次（每回合最多 ${CFG.fsMax} 次）。`,
      `單回合最高贏分為投注的 ${fmt(CFG.cap)} 倍，達到即結束該回合。`,
      '鍵盤空白鍵可快速旋轉。',
    ];
  }

  // 連線圖（說明頁）
  protected extraInfo(c: Node, y: number, w: number): number {
    y = this.h3(c, '連線圖', y, w);
    const LINES: number[][] = this.E.LINES, perRow = Math.max(4, Math.floor((w + 8) / 100));
    const fw = (w - (perRow - 1) * 8) / perRow, k = fw / 50, fh = 30 * k;
    LINES.forEach((rows, i) => {
      const cx = -w / 2 + fw / 2 + (i % perRow) * (fw + 8), top = y - Math.floor(i / perRow) * (fh + 30);
      const n = mk('fig', c, fw, fh, cx, top - fh / 2);
      const g = gfx(n);
      rr(g, 0, 0, fw, fh, 6, C.field, col('#ffffff', 0.1), 1);
      const P = (cc: number, r: number) => [(cc * 10 + 5 - 25) * k, (15 - (r * 10 + 5)) * k];
      for (let cc = 0; cc < 5; cc++) for (let r = 0; r < 3; r++) circle(g, P(cc, r)[0], P(cc, r)[1], 1.6 * k, col('#45507a'));
      g.lineJoin = Graphics.LineJoin.ROUND;
      poly(g, rows.map((r, cc) => P(cc, r)), null, lineColor(i), 2.2 * k, false);
      text(c, `第 ${i + 1} 線`, 12, C.mute, cx, top - fh - 12);
    });
    return y - Math.ceil(LINES.length / perRow) * (fh + 30);
  }

  /** 在盤面上畫出中獎連線 */
  private drawLines(wins: any[]) {
    const n = mk('lines', this.overlay);
    const g = gfx(n);
    g.lineJoin = Graphics.LineJoin.ROUND; g.lineCap = Graphics.LineCap.ROUND;
    for (const w of wins) {
      const pts = (this.E.LINES[w.line] as number[]).map((r, c) => { const p = this.cellPos(r * this.COLS + c); return [p.x, p.y]; });
      poly(g, pts, null, col('#000000', 0.55), 9, false);
      poly(g, pts, null, lineColor(w.line), 5, false);
    }
    setAlpha(n, 0);
    tween(opacity(n)).to(0.35, { opacity: 255 }).start();
  }

  protected players(): Record<string, StepPlayer> {
    const E = this.E;
    return {
      spin: async st => {
        if (st.free) this.fsbar(`免費旋轉 ${st.index} / ${st.total}`);
        this.spinReels(st.grid);
        this.sfx('spin');
        await this.sleep(REEL_STOP_MS); // 等最後一軸停好
        if (st.grid.includes(E.BONUS)) this.sfx('pop');
      },
      expand: async st => { // 狐火擴展：整軸變 WILD
        this.sfx('wild');
        for (const c of st.reels) {
          for (let r = 0; r < this.ROWS; r++) {
            const i = r * this.COLS + c;
            this.setTile(i, E.WILD);
            this.spawnCell(i);
          }
          await this.sleep(160);
        }
        await this.sleep(300);
      },
      win: async (st, ctx) => {
        this.showWins(st.wins.map((w: any) => w.cells));
        this.drawLines(st.wins);
        st.wins.forEach((w: any) => this.floatText(w.cells[w.cells.length - 1], '+' + fmt(round2(w.pay * ctx.bet))));
        this.sfx('win', Math.min(4, st.wins.length));
        this.showStep(ctx, st.stepWin);
        await this.sleep(1000);
        this.clearWins();
      },
      freeStart: async st => {
        this.sfx('bonus');
        await this.banner(`免費旋轉 ×${st.spins}`, '狐火擴展：WILD 會佔滿整軸', 1500);
        this.fsbar(`免費旋轉 0 / ${st.spins}`);
      },
      retrigger: async st => {
        this.sfx('bonus');
        await this.banner(`追加免費旋轉 +${st.add}`, `共 ${st.total} 次`, 1200);
      },
    };
  }
}

