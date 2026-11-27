# 塵封的財富・可玩原型 v5.1（企劃 v5.0＋v5.1 核心規則修訂）

v5 是新的一版，v1–v4 都沒有動。外觀沿用 v4（大正浪漫素材），規則照 2026-11-27 和 Sammi 確認的 v5 規則（`../v5_planning/v5規則草案.md`）。

- 開啟：在這個資料夾執行 `python3 -m http.server 8769`，打開 http://localhost:8769/
- 測試：`PORT=8769 node tests/e2e.js desk`、`PORT=8769 node tests/e2e.js mobile`；`node tools/check_paths.mjs` 檢查資料與可達性（並模擬 2000 個隨機玩家）
- 存檔鍵 `dalin-sealed-proto-v5_1`（v5.0 的版本打包在 `../塵封的財富_原型v5.0.zip`）

## v5.1 改了什麼（Sammi 2026-11-27 23:01 的修訂）
- 前置查找分三種：深度探索（打開幾個地方翻找）、圖資查找（從圖資目錄調資料）、快速準備（三選一）；可以多次操作，選錯不扣分。
- 資料目錄 `data/catalog.json`：用過的資料會存起來，每份都標已驗證／待考證／DEMO／虛構劇情。
- 證據卡記錄主張、年代、位置、驗證狀態、取得事件與補充來源。
- A20 讓玩家選要查哪一面牌子，依查證內容給 C03 或 C09；A23 要先選對資料、再答查證題才給。
- D1–D5 五組都必要；D3 的關係依 C05 從哪個事件取得而定（A08 矛盾，A14、A23 證據不足）。
- 寶箱：三道機關各給一枚印記（歷史之印、地景之印、變遷之印），依 C10 放進凹槽。
- 事件時間依操作複雜度各自設定（2–5 分鐘）。

## v5 規則在哪裡
| 規則 | 檔案 |
|---|---|
| 24 個事件、開放日、四階段（開場對話、三張資料卡、三階段提示）、給的證據與道具 | data/investigations.json |
| 每天格數 2／3／3／3／3，第 6 天起 4 | data/days.json |
| 證據取得路線（同一份只拿一次；A06＋A07 合成 C04；A20 有 C03 時改給 C09；A23 自選） | data/clues.json |
| 道具 I01–I12（說明文字等 Sammi 寫，先留空） | data/items.json |
| 提示代價（預設 0，可改）| data/rules.json |
| 證據關聯網 D1–D5（草案）| data/deductions.json |
| 寶箱三道機關與時間線開箱（草案）| data/chest.json |

## 標「暫代玩法」的事件
正式玩法還在設計，先用 v3 已有的玩法代替，畫面上會標出來：A03、A10、A14、A20（等 11/28 的照片）、A05、A13（路線規劃）、A06（斷線拼接）、A11（控制點對位）、A12、A16（自己塗色分類）、A19（證詞攻防）、A21（三層疊圖）。

---

# 塵封的財富・可玩原型 v4（v3 內容＋大正浪漫美術素材）

v4 是把 Sammi 提供的美術素材（Dalin-Prototype-Assets.zip）套到 v3 上。劇情、對話、線索、事件、推理、機關、進度判定與存檔都沿用 v3，沒有改動 `js/engine.js` 與 `data/`。

- 開啟：在這個資料夾執行 `python3 -m http.server 8768`，打開 http://localhost:8768/
- 測試：`PORT=8768 node tests/e2e.js desk`、`PORT=8768 node tests/e2e.js mobile`（各 52 項）
- 存檔鍵沿用 v3 的 `dalin-sealed-proto-v3`（不同網址埠的存檔彼此分開）

## 套用的素材（assets/）
| 素材 | 用在哪裡 |
|---|---|
| img/room.jpg | 封面背景（書桌近景）、事務所、寶箱特寫、外勤「阿蘭的書桌」 |
| img/library.jpg | 室內調查地點：圖書館資料室、地圖室、文史工作室 |
| img/planner-book.jpg | 調查日誌（桌機兩頁；手機改單頁紙） |
| img/envelope.svg、journal.svg | 事務所書桌上的委託信與調查日誌 |
| img/camellia.svg | 委託信信尾 |
| img/cursor-magnifier*.svg | 滑鼠游標（可點的東西換成帶光點的放大鏡） |
| fonts/ThenKhung、HinaMincho（OFL） | 標題與按鈕／內文與對白 |
| 色彩見本 | css/taisho.css 的色票 |

外觀全部寫在 `css/taisho.css`（蓋在 proto.css 上）；`js/ui.js` 只改了房間、室內場景、委託信、調查日誌與寶箱的畫法。

---

# 塵封的財富｜偵探原型 v3（依《正式遊戲內容企劃 v1.0》）

獨立原型，不動正式遊戲 `game/`，也不覆蓋 `detective_prototype/`（v1）與 `detective_prototype_v2/`。存檔鍵 `dalin-sealed-proto-v3`。

## 怎麼開
```
cd detective_prototype_v3
python3 -m http.server 8767
```
瀏覽器開 http://localhost:8767/

## 和 v2 的差別（修正活動耗盡）
- 地點（`data/places.json`）、玩法（`play`）、調查事件（`data/investigations.json`，A01–A16）分開管理。地點可以重複去，同一事件完成後不能再排。
- 線索條件改成「完成哪些事件」（`done:A03`），十份線索都有取得路徑；C01、C03、C04、C09 各有替代路線。
- 推理 R1–R5：選對兩份線索後還要回答一題。R1、R3、R4 是最後調查手稿（C10）的必要推理。
- 行程狀態 A～E：沒有事件可排時不會讓日期空轉；做完所有內容會出現原型結束畫面。
- 每日格數 2／5／4／4，第 5 天以後只在還有事件時才出現；不必排滿。
- 寶箱：隨時可以觀察；取得 C10 後三道機關（地圖框、煙囪、田格）都能挑戰；答錯不鎖；三個數字依 C10 排序後開箱。結局留空。

## 檢查與測試
```
node tools/check_paths.mjs              # 循環依賴、可達性（隨機 2000 種排程）、輸出 docs/dependency.md
PORT=8767 node tests/e2e.js desk        # 52 項，一路玩到開箱
PORT=8767 node tests/e2e.js mobile      # 52 項
```

## 仍是 DEMO 或待補
- C07、C08、A12、A13、田格機關：土地利用資料是 DEMO（答案由 DEMO 資料即時計算，不寫死）。
- A04：示意插畫，正式版要換成經授權的實地照片。
- A16：台糖官方大林工場介紹原文待補。
- C03、煙囪機關：只有糖廠與車站兩處有可靠點位，其他建築待查證。
- 地圖題的判定範圍是糖廠代表點周邊 350 公尺，不是歷史廠區界線。
- 1939／1953 鐵路是否為糖鐵：待確認。
- 中研院 WMTS、國土測繪中心圖磚的公開展示授權：待確認。
- 劇情：阿蘭、林伯、陳小姐、委託人、《糖鄉夜話報》都是虛構。
