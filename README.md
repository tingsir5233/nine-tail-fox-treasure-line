# 九尾狐寶藏 LineGame

原創 5 軸 × 3 列、20 條固定連線 Slot 示範（虛擬點數，無真實金錢）。純 HTML / CSS / JavaScript，無框架、無建置步驟。

- 線上玩：https://tingsir5233.github.io/nine-tail-fox-treasure-line/
- 本機：雙擊 `index.html` 用瀏覽器開啟即可

| 檔案 | 用途 |
| --- | --- |
| `index.html` | 畫面結構與 SVG 符號 |
| `style.css` | 樣式與動畫 |
| `engine.js` | 遊戲引擎：符號表 `SYMBOLS`、連線 `LINES`、參數 `DEFAULT`、連線判定、狐火擴展、免費旋轉、統計（網頁與 Node 共用） |
| `app.js` | 介面、連線動畫、音訊、存檔、網頁內 RTP 模擬 |
| `sim.js` | 命令列 RTP 模擬：`node sim.js <局數> <種子> '<設定JSON>'`，例：`node sim.js 1000000 2026 '{}'` |
| `遊戲規格書.md` | 完整規則、數學模型、模擬結果、維護指南 |

QA 備註：種子只影響模擬抽樣（xoshiro128**），RTP 由 engine.js 的權重與賠付表決定。
