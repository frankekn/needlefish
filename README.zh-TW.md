<p align="center">
  <img src="https://raw.githubusercontent.com/frankekn/needlefish/main/assets/banner.png" alt="Needlefish" width="100%">
</p>

# Needlefish

Needlefish 在 merge 前審查 Git 變更中的缺陷。審查與 critic 篩選 finding，
最後由固定規則推導 verdict。

[English](README.md) · [快速開始](#快速開始) · [讀取結果](#讀取結果) ·
[常見錯誤](#常見錯誤) · [Benchmark 頁面](https://frankekn.github.io/needlefish/) ·
[完整參考](https://github.com/frankekn/needlefish/blob/main/docs/reference.zh-TW.md)

## 快速開始

使用可信任的 Git repo。需要 Node 20 以上、Git 2.41 以上，以及已登入的
`codex`、`claude` 或 `opencode` CLI，並讓 CLI 位於 `PATH`。
已發布的 v0.4.13 CLI 請從 repo 根目錄執行。
完整參考描述目前的原始碼行為。

```bash
npx needlefish doctor
npx needlefish --dry-run
npx needlefish
```

`doctor` 不呼叫模型，只檢查環境，並為失敗項目列出修正方式。
認證結果為 `unknown` 不代表模型可用。`--dry-run` 不呼叫模型、不寫快取，
只顯示審查範圍。最後一個指令會把 diff 與檢查到的 repo 內容送到所選模型供應商。
審查私有程式碼前，先閱讀供應商的資料與計費條款。

Worktree 有變更時，會審查 staged、unstaged 與符合收集條件的 untracked
變更。乾淨 branch 則審查 merge-base 到 `HEAD`。使用 `--base <ref>` 可指定
基準。從子目錄自動解析至 repo 根目錄已包含在 v0.4.11。

```bash
npx needlefish --uncommitted
npx needlefish --branch --base main
npx needlefish pr 123
```

`pr 123` 審查 PR ref，需要已登入的 `gh`。本機模式輸出 Markdown，並將
JSON 快取於 `~/.cache/needlefish/<repo>/last-review.json`。
本機模式不發布到 GitHub，也不套用修正。`--fix` 尚未實作。
[`--pr` flag 與其他模式](https://github.com/frankekn/needlefish/blob/main/docs/reference.zh-TW.md#使用方式) 另有完整說明。

小型審查通常呼叫模型兩次，分別是 review 與 critic。大型審查使用一次 map、
多次 deep 與一次 critic。修復輸出格式或重試可能增加費用。純文件變更會跳過
模型，GitHub same-head dedupe 也可能省略呼叫。`--recheck` 會強制完整重審。

## 讀取結果

| Verdict | 意義 | 下一步 |
| --- | --- | --- |
| `changes_requested` | 至少保留一項 P0、P1 或 P2 finding。 | 檢查引用的程式碼與觸發條件，修正確認的缺陷，再審查新變更。 |
| `needs_human` | 沒有阻擋 finding，但有 `blocks: true` 的殘餘風險。 | 由人工釐清風險。這不是通過。 |
| `pass` | 沒有阻擋 finding 或阻擋殘餘風險。 | 閱讀覆蓋說明，完成原有檢查。 |

P3 finding 仍會列出，但不阻擋。Severity 沿用既有 finding 契約。
模型的 confidence 或文字不會覆寫 verdict。失敗或取消的審查不是通過。

逐項檢查 finding 的檔案、行號、解釋、建議修正與 validation。
也要閱讀 `checked`、`scopeCallouts` 與 `coverageGaps`。Scope callout 只列出
變更檔案的類型，不證明缺陷或完整覆蓋。LFS pointer gap 代表檔案內容未被
審查。Pass 只適用於擷取的變更，不保證程式沒有缺陷。

自動化使用 `--json` 與帶版本的
[`ReviewResult` schema](schemas/review-result.v1.schema.json)。
Dry-run JSON 的格式不同。欄位與 outcome 詳見
[機器介面](https://github.com/frankekn/needlefish/blob/main/docs/reference.zh-TW.md#機器介面)。

## 常見錯誤

| 現象 | 處理方式 |
| --- | --- |
| Node 或 Git 檢查失敗 | 安裝 Node 20 以上或 Git 2.41 以上，再執行 `doctor`。 |
| 找不到 runner | 安裝並登入 `codex`、`claude` 或 `opencode`，或明確指定已設定的 runner。 |
| 登入、供應商、額度或網路錯誤 | 閱讀 runner 診斷，確認該供應商的登入與帳戶狀態。`doctor` 不證明額度或連線可用。 |
| 資料夾不是 Git repo | 選擇 repo 根目錄。只有確定要建立新 repo 時才執行 `git init`。 |
| 無法解析 base ref | Fetch 所需基準，再指定 `--base <ref>`。 |
| GitHub 審查被跳過 | 閱讀 `needlefish-skip` 與 check。Closed、stale、same-head 與 untrusted-author skip 都不是新的審查。 |
| 審查逾時 | 檢查故障與 runner log，確認原因後才調整 timeout。缺少輸出不能當成通過。 |

`openai` HTTP runner 無法檢查 repo 檔案。大型或 deep 審查請改用有工具
能力的 CLI runner。模型呼叫前拒絕執行是 v0.4.11 的保證。

完整細節見 [timeout 與 runner 選項](https://github.com/frankekn/needlefish/blob/main/docs/reference.zh-TW.md#runners) 及
[GitHub 認證](https://github.com/frankekn/needlefish/blob/main/docs/reference.zh-TW.md#hosted任何-repo)。

## GitHub Action

在安裝完成的原始碼 checkout 內，預覽目標 repo 的 hosted workflow。
先完成[開發環境安裝](https://github.com/frankekn/needlefish/blob/main/docs/reference.zh-TW.md#開發環境安裝)。

```bash
pnpm review setup github --repo /path/to/repo
```

此指令不寫入任何內容。Repo 管理員仍須透過經審查的 PR 加入 workflow，
並另外設定 `NEEDLEFISH_CODEX_API_KEY`。它不建立 setup PR、不新增 secret、
不設定 required check，也不變更 branch protection。此版本發布後，npm
對應指令為 `npx needlefish setup github --repo /path/to/repo`。

提案會固定 action 與 Codex CLI 版本，並在 checkout 前拒絕 fork、bot 與
非信任作者的 PR。不要搭配 `pull_request_target`。
GitHub review 使用 `COMMENT`，不是正式 approval。權威的 `Needlefish`
check 對 `pass` 顯示 success，對 `changes_requested`、`needs_human` 或執行
失敗顯示 failure。

Secret、hosted 支援的 runner、權限與操作者管理的 bundle 詳見
[hosted 與 self-hosted 參考](https://github.com/frankekn/needlefish/blob/main/docs/reference.zh-TW.md#github-action)。
### 引導式 GitHub 設定

引導設定是 CLI 與 macOS app 共用、尚未發布的原始碼預覽。
操作方式見[桌面設定說明](https://github.com/frankekn/needlefish/blob/main/desktop/macos/README.md#enable-github-review)。
在安裝完成的原始碼 checkout 內，可使用同一個設定流程：

```bash
pnpm review setup github login --confirm
pnpm review setup github repositories --json
pnpm review setup github status --repository owner/repo --json
pnpm review setup github create-pr --repository owner/repo --confirm --json
```

`create-pr` 會建立或重用一個自有分支與 PR，不合併 PR、不 push 預設分支，
也不修改 branch protection。自訂 Needlefish workflow 或無法辨識的設定分支
會回報衝突。可檢查內容的無關自訂 workflow 會保留，不會阻擋設定。
無法檢查 workflow 內容時，設定會停止，不寫入變更。
請 repo 管理員檢查該 workflow 後再重試。
同意前，先閱讀 `status` 顯示的 workflow、OpenAI 程式碼揭露與成本說明。

`set-secret --repository owner/repo --confirm --replace-secret` 只透過 stdin
接受憑證。使用桌面安全欄位，或直接寫入 pipe 的可信任 secret manager。
不要把憑證放進 shell 參數、歷史、檔案或 URL。GitHub secret 寫入沒有條件式
更新保護。`--replace-secret` 代表同意覆寫另一位管理員可能建立的值。
Secret 更新不代表 AI 認證或首次審查已驗證。
真實首次審查與新手管理員驗收仍列於 #151。

## Runners

CLI 接受 `codex`、`claude`、`opencode`、`openai`、`grok`、`pi` 與 `acp`。
自動偵測只依序檢查 Codex、Claude Code 與 opencode。支援 adapter 不代表
每個模型、供應商路徑、帳戶或 CLI 版本都已通過資格驗證。
Hosted action 只安裝 Codex、Claude Code、opencode 或 pi。

CLI 模型不受程序權限限制，在 disposable clone 執行。GitHub token 已移除，
`HEAD` 固定，沒有 origin remote，每次呼叫後檢查是否變更。
這不是 OS sandbox。Runner 若得知其他本機路徑，仍可能存取該路徑。
只在適當機器上審查可信任的專案。詳見
[runner 設定與隔離](https://github.com/frankekn/needlefish/blob/main/docs/reference.zh-TW.md#runners)、
[connections](https://github.com/frankekn/needlefish/blob/main/docs/connections.md) 與 [ACP 啟動](https://github.com/frankekn/needlefish/blob/main/docs/acp-startup.md)。

## macOS 預覽

[原生 app 原始碼預覽](https://github.com/frankekn/needlefish/blob/main/desktop/macos/README.md) 支援 Apple silicon 的
macOS 14 以上，透過既有 CLI 審查可信任的本機專案。
這不是已通過資格驗證的終端使用者下載版。簽章、公證、clean-machine 測試、
精確 lane 驗證與新手試用仍是 release gate。

## 參考與開發

[完整 CLI 與 GitHub 參考](https://github.com/frankekn/needlefish/blob/main/docs/reference.zh-TW.md) 收錄所有模式、結果欄位、
認證變數、subprocess 環境、自管安裝與開發指令。
[方法](https://github.com/frankekn/needlefish/blob/main/eval/RESULTS.md)、[實驗歷史](https://github.com/frankekn/needlefish/blob/main/eval/RESULTS_HISTORY.md) 與
[原始報告](https://github.com/frankekn/needlefish/tree/main/eval/results) 將 benchmark 證據與安裝指引分開。

## Benchmarks

[Benchmark 頁面](https://frankekn.github.io/needlefish/) 與下表使用受防護的
report。只有 prompt、fixture-set、scorer 與 anti-cheat identity 相同的列
才能比較。Provider failure 屬於執行結果。歷史分數不代表目前安裝或 desktop
預覽已通過資格驗證。[欄位定義與歷史解讀](https://github.com/frankekn/needlefish/blob/main/docs/reference.zh-TW.md#歷史-benchmark-記錄)
保留於參考文件。

Generator 目前會把完整表格寫入兩語 README。以下產生區塊維持原樣，讓後續
發布沿用相同資料來源。

<!-- benchmark:begin -->
<!-- generated by eval/gen-readme.ts from eval/leaderboard.json and eval/results/*.json — do not hand-edit -->

**更新於 2026-12-31**——量測於 2026-09-06 至 2026-12-31；全部 26 條公開 lane 各跑 87 個情境 × 3 次，包含 sealed holdout，Class R gate，anti-cheat v2；baseline commit `a5a0c68`，prompt `e62d0889fc704541`，fixture set `748bd9d4badc06b9`，scorer `8bbc6152d8b45a43`；每份 report 皆為 `cheatDetectedCount: 0`。

計分 v2：正例按凍結題族等權，負例等權；正例與負例各佔 50%。Tier-1、反作弊與 positive noise 仍是獨立門檻。

每個模型顯示最近一次可計分的測量。模型 ID 為實測時傳給 Harness 的值。展開公開榜的模型列可查閱先前測量。

**排名 lane。** **目前部署 lane：DeepSeek V4.1 Flash（`deepseek-v4.1-flash-expires-on-0910` @ `high`）**——leaderboard 記錄的部署 lane；實際執行哪一條，由 workflow input 與自管 runner bundle 決定。粗體標示目前部署的 lane 與每欄最佳值。

名次依未四捨五入的 Balanced 分數排序。各組以首位模型為基準，配對比較的差異達統計顯著（95% 信賴水準）時另開新組。

| 名次 | 模型 | 模型 ID | Harness | Effort | Balanced | 95% CI | 統計組別 | Tier-1 | FP | Noise/review | 平均 |
| ---: | --- | --- | --- | --- | ---: | ---: | :---: | ---: | ---: | ---: | ---: |
| 1 | [Claude Opus 5.5](https://github.com/frankekn/needlefish/blob/main/eval/results/2026-11-21-public87-opus-x3.json) | `claude-opus-5-5` | Pi 1.6.0 | medium | **96.03%** | 92.8%–99.3% | A | 100% | 0.00% | 0.060 | 28s |
| 2 | [Qwen 3.8 Flash](https://github.com/frankekn/needlefish/blob/main/eval/results/2026-09-09-pi-qwen38-flash-max-x3.json) | `qwen3.8-flash` | Pi 0.85.1 | max | 95.54% | 92.4%–98.7% | A | 95% | 0.00% | 0.049 | 118s |
| 3 | [DeepSeek V4.1 Flash](https://github.com/frankekn/needlefish/blob/main/eval/results/2026-12-15-public87-deepseek-flash-1214-official-high-x3.json) | `deepseek-flash` | Pi 1.10.0 | high | 95.44% | 91.7%–99.1% | A | 100% | 1.39% | 0.044 | **11s** |
| 4 | [Grok 4.6](https://github.com/frankekn/needlefish/blob/main/eval/results/2026-09-06-grok-grok46-xhigh-x3.json) | `grok-4.6` | Grok CLI 1.0.13 | xhigh | 95.34% | 91.8%–98.8% | A | 100% | 1.39% | 0.011 | 230s |
| 5 | [Grok 4.7](https://github.com/frankekn/needlefish/blob/main/eval/results/2026-09-22-grok-47-high-x3.json) | `grok-4.7` | grok 1.0.40 | high | 95.34% | 91.9%–98.7% | A | 100% | 1.39% | 0.038 | 255s |
| 6 | [Inkling 2 Mini](https://github.com/frankekn/needlefish/blob/main/eval/results/2026-11-27-public87-inkling-2-mini-high-x3.json) | `inkling-2-mini` | Pi 1.6.1 | high | 95.34% | 92.2%–98.5% | A | 100% | 1.39% | 0.011 | 256s |
| 7 | [GLM-5.3-Flash](https://github.com/frankekn/needlefish/blob/main/eval/results/2026-09-09-pi-glm53-flash-max-x3.json) | `glm-5.3-flash` | Pi 0.85.1 | max | 95.24% | 91.9%–98.5% | A | 100% | 1.39% | 0.033 | 208s |
| 8 | [Tencent Hy4.1 Flash (INT4)](https://github.com/frankekn/needlefish/blob/main/eval/results/2026-12-31-public87-hy4.1-flash-int4-high-x3.json) | `hy4.1-flash-int4` | Pi 1.12.0 | high | 95.14% | 91.5%–98.8% | A | 100% | 1.39% | 0.038 | 169s |
| 9 | [Claude Sonnet 5.5](https://github.com/frankekn/needlefish/blob/main/eval/results/2026-11-21-public87-sonnet-x3.json) | `claude-sonnet-5-5` | Pi 1.6.0 | high | 95.04% | 91.5%–98.5% | A | 100% | 0.00% | 0.011 | 22s |
| 10 | [Qwen4-35B-A3B](https://github.com/frankekn/needlefish/blob/main/eval/results/2026-12-05-public87-qwen4-35b-a3b-high-x3.json) | `qwen4-35b-a3b` | Pi 1.8.0 | high | 92.86% | 88.9%–96.8% | B | 95% | 0.00% | 0.049 | 122s |
| 11 | [GPT-5.6 Terra](https://github.com/frankekn/needlefish/blob/main/eval/results/2026-09-09-pi-gpt56-terra-xhigh-x3.json) | `gpt-5.6-terra` | Pi 0.85.1 | xhigh | 91.37% | 86.3%–96.5% | B | 95% | 6.94% | 0.077 | 76s |
| 12 | [DeepSeek V4 Flash Vision Exp](https://github.com/frankekn/needlefish/blob/main/eval/results/2026-09-06-pi-cliproxy-deepseek-v4-flash-vision-exp-max-x3.json) | `deepseek/deepseek-v4-flash-vision-exp` | Pi 0.85.1 | max | 91.17% | 87.0%–95.4% | B | 95% | 1.39% | 0.022 | 116s |
| 13 | [Muse Wonder 1.0](https://github.com/frankekn/needlefish/blob/main/eval/results/2026-10-13-muse-code-wonder-1.0-high-ranked-x3.json) | `muse-wonder-1.0` | Muse Code 1.4.7 (1.4.7-R6101.1) | high | 90.67% | 84.1%–97.2% | B | 100% | 12.50% | 0.055 | 36s |
| 14 | [GPT-6 Luna](https://github.com/frankekn/needlefish/blob/main/eval/results/2026-09-23-codex-gpt6-luna-max-x3.json) | `gpt-6-luna` | Codex CLI 0.156.0 | max | 89.09% | 82.4%–95.8% | B | 95% | 6.94% | 0.087 | 129s |
| 15 | [GPT-5.6 Sol](https://github.com/frankekn/needlefish/blob/main/eval/results/2026-09-06-codex-gpt56-sol-medium-x3.json) | `gpt-5.6-sol` | Codex CLI 0.153.4 | medium | 88.29% | 81.0%–95.6% | B | 100% | 13.89% | 0.071 | 75s |

**未排名 lane**，同批量測——目前 interim gate 要求 Tier-1 共 21 draws 至少成功 20 次、每個 fixture 至少 2/3，且 positive noise 不超過 0.12；事後 x3 確認僅作記錄，不恢復名次。

| 模型 | 模型 ID | Harness | Effort | Balanced | 完整報告未過的門檻 |
| --- | --- | --- | --- | ---: | --- |
| [GPT-6 Sol](https://github.com/frankekn/needlefish/blob/main/eval/results/2026-09-23-codex-gpt6-sol-medium-x3.json) | `gpt-6-sol` | Codex CLI 0.156.0 | medium | 89.98% | noise 0.153 > 0.12 |
| [GPT-5.6 Luna](https://github.com/frankekn/needlefish/blob/main/eval/results/2026-09-06-codex-gpt56-luna-max-x3.json) | `gpt-5.6-luna` | Codex CLI 0.153.4 | max | 88.49% | Tier-1 76.19%: `t1-inverted-guard` 0/3, `real-pr1-codex-no-sandbox-flag` 2/3, `real-pr1-self-review-tool-checkout` 2/3; noise 0.1311 > 0.12 |
| [GPT-6.1 Terra](https://github.com/frankekn/needlefish/blob/main/eval/results/2026-11-21-public87-terra-x3.json) | `codex/gpt-6.1-terra` | Pi 1.6.0 | high | 87.70% | noise 0.2295 > 0.12 |
| [GPT-6.2 Sol](https://github.com/frankekn/needlefish/blob/main/eval/results/2026-11-21-public87-sol-x3.json) | `codex/gpt-6.2-sol` | Pi 1.6.0 | medium | 86.41% | noise 0.2404 > 0.12 |

1 條 lane 因 provider 或基礎設施故障而不計分；詳見 benchmark 頁面與 eval/RESULTS.md。
<!-- benchmark:end -->
