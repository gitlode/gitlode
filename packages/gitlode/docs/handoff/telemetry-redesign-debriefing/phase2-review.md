# 2nd 分析: 通常コードレビュー

## 要約

NEW (`90512564d76490088ecc99da7596128df1c45a2c`) の代表経路を静的に確認した範囲では、telemetry により抽出結果や application error が変わる重大な実装誤り、大きな責務配置の破綻は確定しなかった。これは全経路の無欠陥証明でも、性能影響の合格判定でもない。

実装は、operation owner が観測の意味と記録時点を決め、recorder が API instrument と計時を扱い、execution が SDK lifecycle と report 化を担当する構造で概ね説明できる。通常の主機能改修に collector の内部知識を毎回要求する構造ではない。一方、計装の追加には catalog、metadata、owner、recorder、検証の整合が必要であり、この保守作業の導線を B 文書に明示する価値がある。

具体的な follow-up 候補は、失敗した実行で既に収集された profile を開発者へ届ける経路である。現在の成功時限定表示は既存方針に一致しており、実装バグとして扱わない。bounded collection は report の保持上限であって runtime 全体のメモリ上限ではないことも、現在の制約として説明する。

Humanレビュー後の [型・span helper追加レビュー](phase2-addendum-helpers.md) と [保守性追加レビュー](phase2-addendum-maintenance.md) で、共通化とコードフローの具体的な改善候補を補う。ここで全recorderの汎用化を提案しないことは、局所的な共通化・可読性改善が不要という意味ではない。

## 範囲と方法

Assignment の対象は通常コードレビューであり、文書レビューだけではない。主機能への干渉、失敗処理、観測の所有者、繰り返しコードの必要性を、以下の代表経路で確認した。

- worker の enabled / disabled / 初期化失敗 → application work → finalization。
- extraction pipeline → file expansion → line diff → built-in/plugin projection → output。
- timing token の開始・成功・失敗・二重完了・時計異常。
- async iterable の消費と終了、local metric の採用・検証・保持。

固定 NEW と作業ブランチの対象 production source に差分がないことを `git diff` で確認した。以下の path は全て NEW 内のものとし、`packages/gitlode/` を省略する場合は明記する。既存テストは契約・ケースの根拠として読んだが、本レビューでは再実行していない。テスト基盤の新規準備、製品編集、性能測定は行っていない。

## 評価と根拠

### R1: lifecycle の失敗を application result から分離する構造は確認できる

**既存方針:** telemetry は抽出結果・exit classification・application resource の disposal を変えない。hot path の全呼び出しを try/catch で包む方針ではなく、API と自前 recorder の non-throwing 契約、境界での failure isolation を使う。

**確認事実:** `src/execution/telemetry/worker-telemetry-session.ts:createSession` は無効時に API no-op を選び、enabled module import / backend 初期化失敗も no-op と警告に変換する。`WorkerTelemetrySession.finalize` は最初の promise と application result を保持する。`enabled-worker-telemetry.ts:EnabledWorkerTelemetryBackend.finalize` は root end、flush、snapshot、collect、report build、shutdown を段階的に扱い、report build が失敗すると独立 fallback を使う。`execute-run.ts:executeWorkerRunRequest` は `await using gitAdapter` を含む application work の後に finalize し、report を結果へ添付する。

**評価:** この代表的な制御フローに、telemetry 失敗を正常な抽出失敗へすり替える明らかな分岐は見つからなかった。`worker-telemetry-session.test.ts` には結果 identity、実 observable callback の reject / pending、report-builder-body failure と shutdown の複合ケースがある。単に try/catch の数が多いという理由で簡素化を勧める根拠はない。

**限界:** 任意の壊れた第三者 API、event loop を同期的に塞ぐ plugin、全 shutdown の時間上限まで保証するものではない。`docs/design/telemetry.md:Failure isolation` は collection timeout が callback をキャンセルせず、同期ブロックを中断しないと明記する。source の lazy import だけで installed bundle の非ロード性を証明したとも扱わない。

**扱い:** B では application resource → telemetry finalization の順序、no-op fallback と report fallback の違い、hot path の保証境界を説明する。追加の包括的例外ラッパーや一般的 backend abstraction は今回提案しない。

### R2: 観測 owner の境界は代表例で整合する

**確認事実:** `src/extraction/file-change-fact-expander.ts:expand` は commit 単位の file-change stream を走査して facts を構築し、成功時だけ batch size を記録する。partial work の `recordExpanded` は既に生成できた file ごとに残る。`packages/line-diff-adapters/src/line-diff-impl/js-line-diff-calculator.ts:computeLineDiff` の成功は diff 計算の完了であり、その後の expander の `validateDiffResult` 失敗とは別の owner の結果である。

`src/extraction/extraction-pipeline.ts:runExtraction` の output-write duration は sink.write の待機を含む。`src/output/jsonl-file-writer.ts:write` の byte counter は書き込み呼び出し完了後、rotation close より前に記録する。その後の close が失敗しても、実施した書き込み量と pipeline の write error は異なる事実として残る。

`src/plugin-runtime/plugin-enriching-projector.ts:runPlugins` は returned fatal と thrown failure を区別し、continue/fatal policy に合わせた outcome を記録する。callback の throw 経路で一度完了を記録した後、fatal 分岐で重複記録しない。host の projection timing と plugin 自身が追加する span は別責務である。

**評価:** 「下流が失敗したから upstream の成功も error に書き換える」「失敗した batch の size を成功分布へ入れる」といった明らかな混同は、確認した経路には見られなかった。owner 間で観測値が異なることをそれだけで不整合と判定しない。`test/extraction/file-change-fact-expander-line-diff-owner.test.ts` の later result validation failure ケースも、この区別を明示している。

**限界:** 全 Git adapter 操作や全 DAG strategy の partial-work path を網羅監査したわけではない。writer の I/O correctness 全般も今回の telemetry review の合格対象ではない。

**扱い:** B に「計装の意味は operation owner の制御フローで決まり、recorder へ業務処理を移さない」ことと、上記の短い具体例を素材として残す。

### R3: 計時と二重完了の共通化には実際の役割がある

**確認事実:** `packages/internal-contracts/src/telemetry/timing.ts:createMonotonicTiming` は、時計失敗・非有限値・逆行を `durationSeconds: null` とし、最初の完了であることは保持する。no-op token は共用し、時計を読まない。file expansion / plugin projection / pipeline recorder は `firstCompletion` と duration の有無を別に判定するため、時計異常だけで有効な count や size が消えない。

`src/extraction/built-in-fact-projector.ts:projectRecords` の try は yield も含む。成功を記録した後に consumer から throw が入って catch が再度完了を呼んでも、timing token の完了所有権によって成功観測を二重に記録・反転しない。これは見かけ上の重複呼び出しを消す前に理解すべき仕組みである。

**評価:** recorder の似た factory 記述はあるが、observed operation、成功条件、count/size/duration の関係が異なる。今回の代表例から全 recorder を一つの汎用 factory に置き換える必要性は導けない。共通 timing と catalog metadata は既に共有されている。

**限界:** 共通化の費用対効果を定量評価してはいない。`test/telemetry/domain-metric-recorders.test.ts` の clock/numeric isolation と no-op ケースは読んだが未実行。

**扱い:** 直ちに refactoring task を起こさない。B の記録追加手順には exactly-once completion と、欠測が sibling observation に及ぼす影響の確認を含める。

### R4: local report の保持制限と実行時コストは別

**確認事実:** `src/execution/telemetry/local-metric-reader.ts:collectSnapshot` は SDK collect を先に実行し、`convertLocalMetrics` が catalog で採用する metric を選ぶ。instrument ごとの `FirstAcceptedBoundedMap` は変換時に適用される。未知の plugin metric はここで除外されるが、SDK に instrument を作らなかったことにはならない。`src/execution/plugin-bootstrap.ts:buildPluginProjector` は plugin に実際の Meter を渡す。

**評価:** report の metric point 数を制限することは有効だが、これを全 runtime memory や plugin 計装コストの一定上限と説明すると誤りになる。現在の core catalog の低 cardinality と任意 plugin の振る舞いも区別する必要がある。

**限界:** SDK 自体の内部制限、plugin の実使用量、ピークメモリは今回測定していない。任意 plugin が存在することだけから、現在の標準経路に重大な resource defect があるとは判定しない。

**扱い:** A/B の制約説明へ。現時点では新しい quota 機構や資源計測キャンペーンを自動的な follow-up にしない。実 workload で問題が見えた場合は、SDK collection 前の量と report の量を分けて調査する。

### R5: 失敗した実行の診断情報は CLI で使えない

**確認事実:** `src/execution/execute-run.ts:executeWorkerRunRequest` は failure result にも `profileReport` を添付できる。しかし `src/index.ts` の `runtime-error` / `user-error` 分岐は error を表示して return し、`renderSuccessReport` へ進まない。`docs/design/telemetry.md:Local profile mode` と `docs/profiling.md:CLI behavior` はこの成功時限定表示を明示する。

**影響・評価:** 途中まで高コストな作業を行ってから失敗した実行について、開発者は既に収集された処理量・時間・エラー観測を通常 CLI の profile から利用できない。コード改善を支援する使命からは有用な改善候補である。一方、既存仕様に反するバグでも、主機能への干渉でもない。

**未確定:** failure profile をどの形式で届けるか、quiet とどう整合させるか、部分実行の誤読をどう避けるかは未設計。追加計測や全 API 変更の設計は本分析で行わない。

**扱い:** C 候補。着手時には表示/保存の手段と対象 failure の範囲を決め、元の error・exit code を保持して partial/unavailable を伝えることを条件とする。A には現在の制約を正確に残す。

## 最終成果物への素材と残す論点

| 行先 | 素材                                                                                                                                      | 次の判断                                   |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| A    | 成功時限定の profile、partial/unavailable の読み方、収集範囲と実行時資源制限の違い                                                        | 他 Assignment の診断導線と統合             |
| B    | owner / recorder / collector の責務、計装追加時の整合箇所、completion と duration availability の違い、lifecycle failure isolation の境界 | 読者の変更作業から必要な情報へ辿れる構成へ |
| C    | 失敗した実行の既存 profile を利用可能にする改善                                                                                           | Trunk/Human が採否・優先度を判断           |

collector / diagnostics / normalization のコード量が多いという事実だけから再設計を要求しない。扱う失敗・欠測・情報保持の契約と費用を具体的に比較する必要があるが、その包括的再設計は今回の完了条件ではない。

重大な疑義を「未確認だが合格」にした項目はない。確認範囲外の全経路、実行時間・メモリ、installed artifact の保証は引き続き本レビューの結論に含まれない。
