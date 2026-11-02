# 2nd 分析補足: コードフローの保守性と主機能の説明

## 結論と既存分析への補足

既存 [phase2-docs](phase2-docs.md) の読者別導線・短い例・正本への統合案は維持する。ただし、その整備だけで保守性の課題が解消するとは評価しない。責務が分かれていても、**一つの主機能変更の影響を理解するために、別モジュールの計装状態機械や構成分岐まで読まなければならない箇所**がある。

今回の代表経路では、(1) projection の mapping 例外と generator の再開・throw が同じ catch に入ること、(2) worker の product composition に no-op/active recorder 構築の分岐が散在することを、局所的なコード改善の候補として挙げる。現時点で抽出結果を壊すバグとは判定しない。主機能の処理順序・pull・buffer・main/worker・checkpoint と計測区間は B の対象とし、telemetry 文書だけで説明を完結させない。

製品対象は NEW `90512564d76490088ecc99da7596128df1c45a2c`。以下の path/symbol はこの revision に固定する。source、既存 tests、既存 design docs の静的確認であり、製品テスト・性能測定・読解実験・修正実装は行っていない。TimingToken の型設計と span helper 群そのものの詳細評価は並行 Assignment に委ね、本稿では利用側の負担を扱う。

## 代表的な変更を辿った評価

### M1: 主機能の小変更は一様な負担ではない

**確認事実:** `packages/gitlode/src/output/jsonl-file-writer.ts:write` は write 成功後に state と byte counter を更新する。ここでは product effect と計装が隣接し、記録の意味を局所的に読める。対して `src/extraction/built-in-fact-projector.ts:projectRecords` は、commit/file-change の両 case で `startProjection → try { mapping; complete(success); yield } catch { complete(error); throw }` を持つ。

mapping が成功した後、consumer が generator に `throw()` を送ると、`yield` のある try の catch も実行される。現行 recorder の first-completion 判定により成功の二重記録・反転を防ぐ設計である（`src/extraction/telemetry/built-in-fact-projector-metric-recorder.ts:completeProjection`、`packages/internal-contracts/src/telemetry/timing.ts:createMonotonicTiming`）。既存 phase2-review の R3 はこの役割を説明している。

**評価:** 動作上の防御があることと、mapping を変更する保守者が理解しやすいことは別である。見かけ上は catch が mapping failure を扱うが、実際は下流からの generator 制御も入る。正しい変更のために、yield の言語仕様、recording の時間境界、token の二重完了抑止を同時に追う必要がある。recorder の意味が変わると、同じ product code の catch が記録する意味も変わり得る。

**C 候補:** mapping の結果または例外を確定する区間と `yield` を局所的に分け、catch の意味を読める形にする。計時対象を下流待機まで広げず、元の thrown value・iteration cleanup・成功記録を保つことを着手時の条件とする。全 generator を汎用 wrapper で包む案や TimingToken 廃止をここで既定にしない。異常な recorder 実装まで含む保証範囲と、consumer throw/return の既存検証で十分かは着手時に確認する。

**文書でできること:** owner の成功と downstream failure の区別を短い例で説明する。ただし文書追加によって上記 catch 範囲が単純になるわけではなく、コード改善候補は別に残す。

### M2: 観測追加の配置は明確だが、worker 構成の編集範囲が大きい

**確認事実:** `src/execution/execute-run.ts:executeWorkerRunRequest` は adapter の構築、repository/state/range 検証、projector/plugin/output 構築、coordinator の呼出し、application result 分類までを一つの `applicationWork` 内で扱う。その中に line diff、file expansion、built-in projection、output、pipeline の recorder 選択と `observeTelemetryComposition` が入る。built-in recorder は plugin 有無の2分岐で同じ factory/no-op 選択を繰り返す。plugin 使用時は base projector に `instrumentStream=false` を渡す違いがある。

**評価:** SDK の詳細が product operation に漏れているわけではないが、主機能の配線を追う視線が各 recorder の条件分岐で中断される。観測を増やす人は enabled/no-op、scope/timing、検証用 observer、plugin 有無の両経路を揃える必要がある。ファイルが長いというだけの指摘ではなく、同じ構築方針を離れた場所で整合させる作業が存在する。

**C 候補:** execution owner の内側で、domain recorder の選択・構築を薄い名前付きの単位へ整理できるか検討する。最低限、built-in recorder の共通構築と plugin 有無による stream ownership の差を分離して読めるかを確認する。SDK-free disabled composition、計測器の生成タイミング、observer による検証可能性を維持する必要がある。依存型や引数が増えて逆に追跡負担が増すなら分割しない。全 recorder を汎用 factory 化したり、新しい共通 telemetry domain を作る提案ではない。

**B:** composition root が product objects と記録器を組み合わせる理由、no-op は各 operation の `if (profile)` ではなく構成で選ぶことを説明する。それでも構成コードの重複と可読性は別の改善対象として扱う。

### M3: collector 保守は局所変更でも損失の意味を追う負担がある

**確認事実:** `src/execution/telemetry/local-metric-reader.ts:convertLocalMetrics` は Scope → instrument → point を走査し、catalog admission、属性・数値・histogram 検証、bounded retention、diagnostic と status 更新を行う。point 内では `safeTarget` を observation から point に更新し、例外が起きた段階に応じて diagnostic の対象精度を保つ。`profile-report-builder.ts:#buildSignal` は正常値の一部を残しながら iterator の失敗と1件の不正値を区別し、`#addValidationIssue` が exact/unknown loss を分ける。

**評価:** この負担は単にコード量から削れるものではなく、不完全な結果を正直に報告する仕様と結びつく。小さな validation 移動でも「何件失われたか」「対象が既知か」「有効値を残せるか」が変わる。既存 phase2-review の「包括的再設計は要求しない」は維持するが、「詳細は collector に閉じているから容易」とも評価しない。

**B:** collector の変更経路には、入力採用 → 値検証 → 保持 → loss/status/report の順と、失敗位置により diagnostic の精度が変わることを示す。field/enum/閾値の一覧は catalog の正本へリンクする。

**未確認・扱い:** この追加レビューでは誤った loss 判定や status 更新の具体的欠陥は確定していない。巨大関数の一括分割を新たな C にせず、実際の変更がこの関数に入るときに局所 helper 化を検討する。先に全失敗経路の理想モデルや新検証基盤を作る必要はない。

## 主機能の文書も補う理由

`docs/design/architecture.md:End-to-end runtime flow` には既に9段階の説明がある。土台として利用し、全面改稿しない。ただし実装と照らすと、profile 解釈に必要な以下の区別が弱い。

| 論点                              | 確認した事実・根拠                                                                                                                                                                                  | 現在の説明で生じ得る誤読                                                                                                                     | 編集素材・保存先                                                                                                               |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| planning と per-ref 処理          | `ExtractionPipeline.runExtraction` は先に `traversalPlanner.plan` で plans を取得し、その後 plans を順に処理。`RepositoryTraversalPlanner.plan` は全 requested refs の metadata と exclusion を扱う | architecture step 6 の「各 ref を解決→走査」を、その都度完全に独立して進むと読む                                                             | architecture の step 6 を「全体の planning と、plan ごとの pull 処理」に分ける                                                 |
| pull の方向                       | pipeline の `for await(projector.project(...))` が次の record を要求し、取得後に `await sink.write`。次の要求まで上流 iterator は待つ                                                               | traversal → projection → output を独立して同時進行する3つの工程だと思う                                                                      | architecture に下記 pull の短い説明・図。telemetry からリンク                                                                  |
| 部分的 buffering                  | `FileChangeFactExpander.expand` は1 commit の file facts を配列に蓄積し、successful completion を記録してから `yield* facts`                                                                        | 「streamingだからfileごとに即時出力、下流が止まればそのcommitのblob/diffも進まない」と思う                                                   | architecture の Work is streamed に commit 単位の batch 境界を追記。traversal 側 buffering の詳細は既存 git-traversal へリンク |
| progress/diagnostic と最終 result | `worker-entry.ts` の reporter は処理中に `postMessage`。完了後に result を別送信                                                                                                                    | architecture step 7 の wording は progress/diagnostics も finalization 後にまとめて返すように読める                                          | step 7 を最終 result/report に限定し、実行中の別 message を明記                                                                |
| checkpoint 候補と永続化           | pipeline は planning 後、消費前に `candidateCheckpoint` を作り、output close 成功後の return に含める。main の `executeRun` が worker success 後、stateStore と非空 refs 条件下で保存               | git-traversal の Write phase は output 完了後に候補を初めて構築する順序に見える。pipeline の finalizing phase を state file I/O と誤解し得る | architecture と git-traversal の順序を「候補を用意→出力完了で返す→mainで永続化」に合わせる。atomic replace の既存契約は維持    |
| 表示 elapsed と run span          | `executeWorkerRunRequest` の startMs は session/composition 作成後、success.elapsedMs は success object 作成時。`await using gitAdapter` の disposal と telemetry finalization より前に値を確定する | summary elapsed、gitlode.run、CLI全実行時間を同一区間と思う                                                                                  | architecture に実行境界、telemetry/profiling に時間の範囲を短く説明する                                                        |

主機能文書の補足は telemetry のための別の主機能仕様を作ることではない。実際の処理順序は architecture、checkpoint は git-traversal、計装の lifecycle は telemetry、それらの観測結果の読み方は profiling を正本とする。

### 処理順序・pull の編集素材

```mermaid
flowchart LR
  P[Plan requested refs] --> L[Process each plan]
  L --> C[Commit stream and deduplication]
  C --> F[Optional file expansion per commit]
  F --> M[Built-in mapping and optional plugins]
  M --> W[Await sink write]
  W -. next record request .-> M
  M -. pull .-> F
  F -. pull .-> C
```

この図の実線はデータ処理順、点線は次の record の要求方向。commit 粒度では F を通らない。file 粒度では F が commit ごとに batch を構築してから下流へ渡す。図は非同期性や adapter 内部の並列 I/O を否定するものではない。

説明案:

> The pipeline is driven by record consumption. It asks the projector for the next record, then awaits the sink write before requesting another. Upstream streams can therefore remain open while downstream work runs. Streaming does not imply that every layer yields each item immediately: file expansion builds one commit's facts before yielding them, and traversal strategies may buffer candidate node IDs. These boundaries matter when interpreting stream lifetimes and per-operation timings.

根拠: `src/extraction/extraction-pipeline.ts:runExtraction`、`src/extraction/file-change-fact-expander.ts:expand`、既存 `docs/design/git-traversal.md:Performance characteristics`。必要最小限の主機能説明であり、全 traversal algorithm の説明追加ではない。

### main/worker・checkpoint・計測区間の編集素材

正常系の順序は次のように記載できる。

1. main は CLI/config を解釈し、必要な既存 checkpoint を読む。
2. worker は telemetry session と product objects を構成し、planning、pull による抽出・投影・出力を実行する。progress/diagnostics はその都度 main に送る。
3. pipeline は sink を close して候補 checkpoint を結果へ含める。worker は success payload を組み立て、application resource を dispose する。
4. telemetry は root span を終了し、flush/collect/report/shutdown を行う。worker は最終 result/report を main に返す。
5. main は成功時の必要条件下で checkpoint を永続化し、summary/profile を表示する。

正常な enabled path の区間を区別する表:

| 値・観測                       | 開始と終了                                                                    | 含まれない例                                                                                       |
| ------------------------------ | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| summary の `success.elapsedMs` | worker 内の startMs → success payload 構築                                    | main の準備・state I/O、worker session 初期化、後続 adapter disposal・telemetry finalization・表示 |
| `gitlode.run`                  | enabled backend 初期化の末尾で root 開始 → application disposal 後に root end | root開始前のSDK setup、root終了後のflush/collect/report/shutdown、main側処理                       |
| stream span                    | 最初の iterator next → terminal completion                                    | exclusive CPU時間ではない。iterator呼出し間の下流待機を含む                                        |
| CLI process の外部経過時間     | 外部の計測方法による起動から終了等                                            | 内部 summary と同じ値とせず、計測方法を宣言する                                                    |

根拠: `execute-run.ts:executeWorkerRunRequest` の `startMs`、`success`、`await using gitAdapter`、`session.finalize`、`executeRun` の state read/write、`enabled-worker-telemetry.ts:createEnabledBackend` / `finalize`。一般的な短縮図では session 初期化を run span に含めないよう注意する。異常系や注入 telemetry 経路の全 timing を本表で規定しない。

既存 phase2-diagnosis の「CLI全体のelapsed」は **CLI process の外部経過時間** と **表示される summary elapsed** を分ける表現へ補強する。後者も CLI 全体を測定しているわけではない。

## A/B/C の更新案と区切り

- **A:** profiling の stream lifetime と非加算性に、summary/run/process の異なる範囲を追加。処理の詳細は architecture へリンクする。
- **B:** phase2-docs の読者別経路を維持し、architecture の既存 runtime flow に planning/pull/buffer/main-worker/checkpoint を補う。正確な候補構築と永続化の順序は git-traversal の既存節にも反映。collector 経路は失敗位置と保持情報の意味を読む順序を追加。
- **C:** projection の try/yield 境界の可読性、execution 内 recorder composition の局所整理を少数の保守性候補として残す。修正方法を確定せず、振る舞い保持と実際に読みやすくなることを着手時に確認する。文書追加だけで解決済みにしない。

既存の正しい責務境界や exactly-once 防御を否定するレビューではない。それらを理解するための読解負担と、主機能の変更時に必要になる知識を追加評価した。全経路の監査・大規模な再構成・collector の全面簡素化までは行わず、根拠と影響、未確定点、次の扱いを説明できたここで区切る。
