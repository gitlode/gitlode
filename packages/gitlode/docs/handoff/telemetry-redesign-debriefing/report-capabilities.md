# 1st 分析: profile の能力・利用者インターフェース

## 対象と証拠の読み方

比較前 **O** = `76b124e23fcc069be1278629cf01b62ae1456c7a` (`gitlode@0.12.0`)、比較後 **N** = `90512564d76490088ecc99da7596128df1c45a2c`。
以下のパスは repository root 相対。`O:path` / `N:path` と symbol または節名を証拠位置とする。
静的なコード・文書の比較であり、CLI 実行、性能測定、テストの再実行は行っていない。
「維持」は役割の維持であり、前後の測定値や細部の意味の一致を保証しない。

## 主要な事実

1. 成功した抽出の後に `--profile` でローカル診断を表示する入口は維持される。出力は span 名ごとの表から Scope ごとの span/counter/histogram の共通階層へ変わった。
2. blob、diff、write、projection 等の高頻度処理は、span の単純な改名ではなく histogram/counter へ移行している。処理の回数や所要時間を診断する能力の多くは別の形で残る。
3. 代替のない削除もある。phase-certified DAG の内部状態カウンタ、commit の変換・範囲判定処理だけの span、Git CLI コマンドごとの重複 yield カウンタは、旧項目のまま参照できない。
4. plugin runtime の `instrumentation` は `tracer` / `meter` に変わり、旧 API とソース互換ではない。任意の plugin span の名前・回数・時間・ERROR 件数は表示できるが、任意属性の表示は失われる。新たに使える Meter の任意 metric は初期ローカル表示の対象外である。
5. OTel を使っても、個別 trace の閲覧、外部 export、percentile 表示が追加されたわけではない。現時点の出力は bounded なローカル集計である。

## 利用の入口と表示

| 項目         | O                                                         | N                                                                                     | 分類・根拠                                                                                                                                                                                                      |
| ------------ | --------------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 有効化       | `--profile` または `runtime.profile`                      | 同じ OR 条件                                                                          | 維持。両 revision の `packages/gitlode/src/cli/resolve-invocation.ts` の `effectiveProfile`。CLI help の説明は変更                                                                                              |
| 成功・quiet  | 成功 summary の後に表示、quiet では省略                   | 同じ。初期化失敗時には警告と no-op に劣化                                             | 基本 UX 維持＋劣化表示の明文化。両 revision の `src/presentation/success-report.ts:renderSuccessReport`、N `docs/profiling.md:CLI behavior`                                                                     |
| 失敗した run | 通常の profile 表示なし                                   | finalization/report があっても CLI profile は表示しない                               | CLI 能力は維持。N `src/execution/execute-run.ts:executeWorkerRunRequest` 周辺の finalization、`docs/design/telemetry.md:Worker telemetry session`                                                                        |
| 行の識別     | span 名だけで集計                                         | Scope 名・version＋observation 名。metric は typed attribute set ごとの点             | 意味変更。O `internal-foundation/src/instrumentation/local-recorder.ts:summary`、N `gitlode/src/execution/telemetry/local-span-processor.ts:onEnd`、`local-metric-reader.ts:metricIdentity`                     |
| 順序と外観   | 初出順の aligned table、details 列                        | Scope/name/kind/typed attributes の安定順序、属性は別行                               | 意味変更。O `src/presentation/reporting/formatters.ts:formatProfileLines`、N `docs/design/telemetry-catalog/profile-view.yaml:ordering/attribute_rendering` と `src/presentation/reporting/profile-renderer.ts` |
| 数値         | span の total/calls/avg/max、ms 中心                      | span に加え counter、histogram の samples/total/avg/min/max。時間とサイズの単位を調整 | 追加・表示変更。O 上記 formatter、N `docs/profiling.md:Values and diagnostics` と `src/presentation/reporting/profile-values.ts`                                                                                |
| 不足・無効値 | summary 型に signal status/収集損失のモデルなし           | unavailable は `—`、partial/unavailable と既知・未知の損失を区別                      | 追加。O `internal-foundation/src/instrumentation/type.ts:ProfileSummaryEntry`、N `internal-contracts/src/telemetry/profile-report.ts`、`gitlode/src/presentation/reporting/profile-data.ts`                     |
| 機械可読性   | terminal 表は安定契約ではない。worker は `profileEntries` | terminal 表は引き続き非互換対象。worker は構造化 `ProfileReport`                      | 内部境界変更。両 revision の `gitlode/src/execution/types.ts`、N `docs/profiling.md`。これは新しい公開 CLI export コマンドの追加を意味しない                                                                    |

上表の `src/` / `docs/` は明記がない限り `packages/gitlode/` 配下、`internal-foundation` / `internal-contracts` は `packages/` 配下。

## 観測能力の対応表

| 診断したいこと               | 旧観測                                                              | 新観測・残る能力                                                                                      | 差の注意                                                                               |
| ---------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| run と各 phase の時間        | `gitlode.run`, `extract`, `planning`, `traversal`, `projection` 等  | bounded な run/phase/stream spans                                                                     | 名前が残っても lifetime・親子関係・計測境界の一致を前提にしない                        |
| 出力 write                   | `gitlode.output.write` の span 集計                                 | `gitlode.output.write.duration` histogram と `.record` counter、writer の byte/file counter           | histogram の outcome/粒度を考慮。close は span が残る                                  |
| pure built-in mapping        | `gitlode.projection.project`                                        | `gitlode.projection.duration` histogram                                                               | fact type/outcome ごとに集計。論理 projection stream span は別に存続                   |
| blob 読み出し                | `git.blob_read` 等の span と counters                               | `gitlode.git.blob.read.duration`, `.size`, `.byte` 等                                                 | 個々の blob span は廃止。size 分布等が追加                                             |
| line diff                    | `line_diff.compute` span                                            | `gitlode.line_diff.compute.operation`, `.duration`, `.input.size`                                     | 呼出し回数・時間・入力サイズを分離                                                     |
| commit 単位の file expansion | `gitlode.file_change_expansion` span と changes/diffs/skip counters | `gitlode.file_change.expansion.duration`, `.size`, `file_change.expanded`, `file_change.diff.skipped` | size histogram は成功完了時のみ、ゼロ変更を含む。skip 理由別に観測                     |
| adapter file-change stream   | `git.file_blob_changes` span                                        | yielded change counter、blob metrics、expansion duration 等                                           | 旧 stream lifetime の専用 span はない。expansion duration を同一値の代替とはみなさない |
| Git commit access            | `commits_yielded`, `commit_reads`, purpose 別 cache counters        | `gitlode.git.commit.yielded`, `.object.read`, `.object.cache.lookup/hit`                              | bounded adapter/type/purpose 属性の metric へ分離                                      |
| DAG の共通 work              | traversal の steps、expansions、yield、fallback counters            | `gitlode.dag.*` の operation completion、step、expansion、node、fallback metrics                      | strategy/operation/outcome などの属性で区別。phase-certified 専用内部状態は別途削除    |
| plugin callback              | 主に独自 instrumentation と host の span                            | plugin Scope の init span、projection operation/duration、plugin 自身の span                          | host metric の outcome は success/skip/failure_continued/failure_aborted               |

対応の文書根拠は N `packages/gitlode/docs/design/telemetry-catalog/metrics.yaml` の各 `migration` と `spans.yaml`、`telemetry.md:Accepted observation inventory`。
実装根拠は両 revision の `packages/gitlode/src/extraction/{built-in-fact-projector,extraction-pipeline,file-change-fact-expander}.ts`、N の各 `telemetry/*-metric-recorder.ts`、`packages/git-adapters/src/git-impl/telemetry/{git,dag}-metric-recorder.ts`、`packages/line-diff-adapters/src/line-diff-impl/telemetry/line-diff-metric-recorder.ts`。対応は主要領域の一覧であり、全属性を一対一に照合した網羅表ではない。

## 失われた情報と、失われたと誤認しないもの

### 代替なしと確認できた旧情報

- **phase-certified 内部カウンタ**: `closure_phases`, `closed_boundary_phases`, `exhausted_phases`, `certified_nodes`, `terminal_nodes`, `certified_hits`, `classification_runs`, `classification_newer_nodes`, `classification_older_nodes`, `classification_excluded_nodes`, `certification_yielded_nodes`, `drain_yielded_nodes`。N `metrics.yaml:removed_observations` が replacement なしと明示。O→N `packages/internal-foundation/src/dag/{phase-certified,phase-certified-difference-state}.ts` の差分でも記録削除を確認。共通 work と termination reason は残るため、DAG 全体の診断が消えたわけではない。
- **`gitlode.traversal.process_commit` の専用 timing**: O `packages/gitlode/src/extraction/commit-fact-extractor.ts:traverseBranch` の `processRawCommit` ラッパーが N で直接呼出しに変更された。新 metric catalog に対応する独立 timing はない。上位 traversal の時間に含まれることと、この処理だけの時間が読めることは異なる。
- **Git CLI コマンドごとの yielded counter**: N `metrics.yaml:git_commit_yielded.migration` は `git.cli.rev_list` と `git.cli.cat_file_batch` の span-local yielded を replacement なしで削除と明示。adapter の commit yielded metric は存続する。重複計測を避ける選択として記述されているが、採否の評価は2nd分析に委ねる。
- **任意の plugin span 属性・span-local counter の汎用表示**: O `LocalInstrumentationRecorder.summary()` は任意属性と counter を集約し、`formatProfileDetails()` が表示する。N `LocalSpanProcessor.allowedAttributes()` は catalog に一致する属性のみを採用する。旧 `incrementCounter()` に対応する span API はなく、任意 metric に移しても catalog 外 metric は `LocalMetricReader.acceptedMetric()` で除外される。

### 制限・境界

- O の `LocalInstrumentationRecorder.records()` は events と error message を含む raw record を内部保持したが、CLI は `summary()` を用いており、それらを CLI で閲覧できたとは言えない。N は個別 span/trace ID、親子関係、例外・message・stack をローカル report に保持しない（`telemetry.md:Profile report and presentation`）。**raw 内部保持の削除と CLI 能力の削除を区別する**。
- O に独立 Meter API はなかった。N の任意 plugin-created metric の非表示は、**新 API の現在の制限**である。旧 span-local counter の表示を失う事実とは分けて扱う。
- N は dynamic span group 128、span 属性の distinct value 16、instrument ごとの metric datapoint 128、collection diagnostics 16 に制限する（`telemetry.md:Local collection`）。O の `_records` と summary の Map/Set には同じ bounded policy がない。N は多様な観測を無制限に列挙する代わりに overflow を示す。
- histogram buckets は構造化 report に残るが CLI では展開しない。percentile は計算しない。raw samples も保持しない（N `docs/profiling.md:Values and diagnostics`）。
- N に外部 exporter、export 設定、local と external の同時使用は実装されていない（`telemetry.md:Purpose and scope`）。OTel 採用から直ちに外部可視化可能と結論しない。
- `git.cli.version` は消失ではなく `gitlode.git.cli.version` へ移行。`gitlode.profile` フラグは新 run span で意図的に未記録（N `spans.yaml:run.notes`）。

## plugin API の変更

O `packages/gitlode/src/plugin-api/types.ts:PluginRuntimeContext` の `instrumentation: Instrumentation` は、N では `tracer: Tracer` と `meter: Meter`。
O `packages/gitlode/src/plugin-api.ts` の `Instrumentation` / `InstrumentationSpan` 再export は N で削除された。
旧 plugin が `runtime.instrumentation.runAsync()` 等を呼ぶコードは変更が必要である。既存の全外部 plugin が破損するとまでは確認していない。
N は package 名/version の Scope を使い、識別できない場合のみ `gitlode.plugin.<namespace>` に fallback する。同一 package を複数 namespace に登録しても package Scope を共有する（N `telemetry.md:Instrumentation scopes/Plugins`、`src/execution/plugin-bootstrap.ts`）。
disabled または初期化劣化時も tracer/meter を受け取るが、session root の ID は無効であり、相関 ID として利用できない（N `docs/usage.md:Plugins`）。この制約は API を受け取ることと実際に記録できることを区別するために必要。

## 未確認と2nd分析への問い

- 全 span/attribute/metric の厳密な対応表は未作成。特に lifetime、成功/失敗/partial の denominator、属性 reducer の変化を数値比較に用いる場合は追加確認が必要。
- 廃止された DAG 内部カウンタや process_commit timing は、現在の性能診断の具体的な問いに必要か。テストによる保護と実運用の診断可能性は別の価値として検討する。
- plugin の汎用 span 属性・独自 counter 相当の情報をローカルで見たい利用場面はあるか。復活の採否と安全な admission policy はここでは決めない。
- 本来の診断目的（遅い phase、Git access、diff/blob/output、fallback の説明）を新表示で利用者が容易に達成できるか。計測項目の存在だけでは操作性を実証しない。
- Scope、histogram、partial/unavailable を理解するための利用者向け説明と、instrumentation を追加する開発者向け説明の導線が足りるか。
- 全変更を OTel の必須要件とする根拠はない。catalog の削除理由、bounded collection、成功時のみの表示、local admission 等は gitlode の選択として2nd分析で分類する。

## Verification

`git diff O N`、`git show O:path`、N のコード・catalog・docs を読み、上記の代表的な対応と削除を照合した。製品コードは変更していない。format と diff の確認結果は Assignment Result に記録する。
