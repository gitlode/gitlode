# Review architecture overview / execution detail split

## Goal and binding

Human approved two documents after reviewing the runtime draft. Trunk base/work is work/telemetry-redesign-debriefing; assigned review branch is work/debrief-output-split-review in .worktrees/debrief-output-split-review. Read task.md and repository guidance. Compare against b25a521 (before the split).

## Scope and authority

Review architecture.md, execution-flow.md and routing changes in design/README.md, docs/README.md and git-traversal.md. Check meaningful information preservation, conceptual flow before architecture, overview readability, detail ownership, and links. Ensure changed wording does not alter contracts. Pay attention to shortened telemetry boundary: canonical details already live in telemetry.md, but essential architecture restrictions must survive. No broad code audit, tests, dependency installs, or other agents.

Write only this Assignment Result; canonical docs and product code are read-only. Give concrete corrections and source evidence; distinguish optional editorial changes. Commit the Result on assigned branch and return SHA. Trunk applies corrections and squash-integrates review evidence.

## Result

### Outcome

completed. `b25a521` との比較で重要な内容の欠落や契約変更を要する不一致は見つからなかった。概要から詳細へ進む構成として提示可能。本文は編集していない。

### Findings

1. **実行詳細は保持されている。** 分割前 architecture の `How the data changes` から `Reading the implementation` までと、execution-flow の対応部分を比較した。見出し階層と空白を正規化すると一致した。main/worker、正常系の限定、pull の sequence 図、commit buffering、失敗時の sink close、checkpoint の3段階、source 導線は失われていない。
2. **概要が単なるリンク集になっていない。** architecture は product context → repository-to-JSONL 概念図 → logical architecture →関連する境界・理由という順序になった。概念的な cardinality と main/worker の短い説明が残り、詳細を読まずに処理と責務の全体像を得られる。旧 Architectural principles / Design decisions の主要事項（portsへの依存、compositionの方向、factsと解釈、streamingのtrade-off、成功後のstate、run内dedup、worker隔離、private package境界）は対応する節へ統合されている。
3. **telemetry の短縮は境界を緩めていない。** 新 Instrumentation boundary は直接の OTel API、operation owner、stable portに計装を足さないこと、enabled経路へのSDK composition/collection隔離、barrel/shared chunk経由のeager load禁止、SDK-independent report、presentation責務、通常の抽出経路を保持する。短縮されたSDK-free owner/type-only backend、local/export排他、no-op/lifecycleの詳細は `telemetry.md:Worker telemetry session`（480行付近）、`Local profile mode`（526行付近）、`Source and dependency boundaries`（736行付近）に残る。収集側に表示知識を持たせない説明も `Observation catalog rules`（289行付近）と presentation説明へ接続できる。
4. **正本とroutingが一致している。** design/READMEの所有範囲はarchitecture=目的・概念・責務・境界、execution-flow=実行順・データ変換・pull/buffering/cleanup。execution-flowの冒頭はtraversal/schema/pluginsの正本を明示する。docs/READMEは初読の順序を案内し、git-traversalの旧runtimeアンカーはexecution-flowへ更新済み。

### Optional editorial suggestions

- Instrumentation boundary の `run-scoped session` を `SDK-free run-scoped session owner` とすると、短い概要だけでも「disabled時はSDKを使わない」制約の入口がさらに明確になる。ただし現行の enabled 隔離・eager load 禁止と正本へのリンクで実質的境界は残っており、必須修正ではない。
- Constraints inherited from Git は旧 `every commit ... exactly once` をrun-wide dedupの説明に改めている。file粒度で1commit=1出力ではないことが明確になった。選択集合を欠けなく処理する側の保証は `git-traversal.md:Adapter-level traversal model` の remaining commit exactly once / reachable-set difference に残るため、欠落した契約とはしない。概要に完全性も明示したい場合だけ「各selected commitを一度処理する」と補える。旧文をそのまま戻す必要はない。

### Verification and limits

対象5文書の差分・本文、telemetryとtraversalの既存正本を静的確認。相対リンクのファイル対象は全件存在し、docs内の旧 `architecture.md#...` 参照は検索で残存なし。新リンクの主要節名は本文で確認したが、全anchorの自動検証やMermaidの実レンダリングはしていない。変更したAssignmentのoxfmt write/checkとgit diff --checkを確認。製品コード監査・テスト・依存導入・性能計測は今回実施していない。

### Deviations / escalations

none. 上記任意の表現調整をTrunkへ返す。全A/B/Cの完了判定やHumanの最終受入ではない。
