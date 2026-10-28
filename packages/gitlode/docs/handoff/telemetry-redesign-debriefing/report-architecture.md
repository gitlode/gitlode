# 1st 分析: 実装構造と責務の変化

## 対象と証拠の読み方

比較前は `76b124e23fcc069be1278629cf01b62ae1456c7a`（以下 OLD）、比較後は `90512564d76490088ecc99da7596128df1c45a2c`（以下 NEW）。本書の `OLD:path` / `NEW:path` はその revision のファイルを指す。symbol を併記し、作業ブランチ上の将来の文書変更と比較対象を区別する。

本分析はソースと文書の静的確認である。テストやベンチマークの成功、性能改善、全経路での挙動同一性を新たに実証したものではない。設計の採否や改善優先度は2nd分析に残す。

## 主要な変化

| 責務                   | OLD                                                | NEW                                                                              | 根拠   |
| ---------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------- | ------ |
| 計装契約               | 独自 `Instrumentation` と span 内 counter          | OTel `Tracer` / `Span` と `Meter` の独立 signal                                  | E1, E2 |
| 同期・非同期の操作計測 | recorder の `run` / `runAsync`                     | foundation の `withSpan` / `withAsyncSpan`。active context を設定する helper     | E1, E3 |
| async iterable         | 各利用箇所で独自計装を行う構成                     | 汎用 iterator lifecycle mechanism と gitlode completion attribute binding を分離 | E3     |
| 高頻度の作業量・時間   | span の counter、操作 span                         | 各 operation owner の recorder が counter / histogram を記録                     | E4     |
| DAG                    | `WalkDagContext.instrumentation` に独自 API を渡す | algorithm-neutral observation hook を渡し、Git実装が OTel に結合                 | E5     |
| SDK lifecycle          | worker 実行内で local recorder を構築              | SDK-free session owner と lazy-loaded enabled backend                            | E6     |
| 無効時                 | 独自 `noopInstrumentation`                         | OTel API no-op と domain recorder の no-op 選択                                  | E6, E4 |
| 収集                   | 完了した全 span record を保持し、後で集計          | 完了時に bounded span aggregate、SDK metric 集計を変換                           | E1, E7 |
| worker から返す値      | `ProfileSummaryEntry[]`                            | SDK 非依存 `ProfileReport`（schema 2）                                           | E8     |
| 表示                   | 旧 summary を整形                                  | report の signals と欠落情報を presentation が解釈                               | E8     |
| plugin 契約            | `runtime.instrumentation`                          | `runtime.tracer` と `runtime.meter`                                              | E9     |

旧方式も依存注入と no-op を備えていたため、それら自体を OTel 導入による新規獲得として数えない。一方、旧 `InstrumentationSpan.incrementCounter` と新 `Meter` の metric は同じ格納契約ではなく、単なる型名の置換ではない。

## 現在の責務の地図

```mermaid
flowchart TD
  Execution[execution: composition] --> Session[WorkerTelemetrySession]
  Session --> Noop[API no-op backend]
  Session -->|enabled のとき lazy import| SDK[enabled backend: SDK / context / lifecycle]
  Execution --> Owners[extraction / adapters / plugin-runtime / output]
  Owners --> API[OTel API: Tracer / Meter]
  Owners --> Recorders[owner 内の metric recorder]
  Recorders --> API
  Owners --> Helpers[foundation: otel-support]
  Helpers --> API
  DAG[generic DAG] --> Hooks[algorithm-neutral observations]
  Hooks --> Binding[Git adapter: DAG metric binding]
  Binding --> API
  SDK --> Collectors[local span processor / metric reader]
  Collectors --> Builder[report builder + bounded diagnostics]
  Builder --> Report[contracts: ProfileReport]
  Report --> Transport[worker transport]
  Transport --> Presentation[presentation: data / view / rendering]
```

これは責務とデータの経路を示す図であり、import allowlist の代わりではない。domain 間依存の正本は NEW の `docs/design/domain-design.md`。

1. **foundation** は OTel API の lifecycle mechanism を提供する。`withSpan` / `withAsyncSpan` は active context、exception recording、status、finally での end を扱う。async iterable mechanism は消費開始と終了を扱い、gitlode の属性名は contracts 側の薄い binding が追加する（E3）。
2. **contracts/telemetry** は gitlode の観測名・属性・metadata・report 型・validation を所有する。`telemetry-catalog/*.yaml` は設計契約であり、production runtime configuration ではない。runtime の `metadata.ts` と catalog の整合性は別途検証する構成である（E10）。
3. **operation owner** は記録時点と意味を所有する。例えば file-change expander recorder は「最初の完了」と「duration が得られるか」を分け、時計が壊れても有効な size 観測を抑止しない。共通 timing token は秒への変換と二重完了防止を持つ（E4）。
4. **execution** は SDK、context manager、collector、report builder の具体構成を所有する。enabled backend から得るのは API と SDK 非依存 report である（E6）。
5. **presentation** は SDK を読む代わりに report を読む。collector の集計規則と表示の階層・ラベル・順序が別の実装になっている（E7, E8）。

## 構造上の重要な事実

### 無効時と lifecycle

NEW `WorkerTelemetrySession.create(false)` は enabled backend を import せず API no-op を構築する。enabled 初期化例外も no-op に戻り、初期化警告を保持する。ただし後者では SDK が既に読み込まれている可能性がある。no-op は独立した `ProxyTracerProvider` と `createNoopMeter` を使用し、他の global provider に委譲しない（E6）。

enabled backend は `BasicTracerProvider`、`MeterProvider`、`AsyncLocalStorageContextManager` を組み立てる。tracer/meter は provider から直接取得し、context manager の登録・所有権・cleanup を管理する。session の finalization promise はキャッシュされる。execution は application resource の処理後に finalize し、report を application result に添付する（E6）。

これはソース上の境界であり、bundle の共有 chunk や packed asset を含む SDK 非ロード性の証明とは別である。NEW `docs/contributing/build-test-release.md` の “Lazy telemetry release boundary” は emitted graph と installed runtime の独立検証を要求している。本 Assignment でその検証を再実行してはいない。

### 「独自コードが不要になった」わけではない

独自 tracing API / recorder は削除されたが、アプリ固有の recorder、計装 catalog、bounded local collector、partial/unavailable 診断、report 正規化、表示は gitlode が実装している。SDK が全てを代替する構造ではない（E2, E4, E7, E8, E10）。

旧 recorder は全 `LocalSpanRecord` を配列に保持し、`summary()` で name ごとの時間・属性集合・counter を集計する。新 processor は scope name/version と span name をキーに `onEnd()` で集計し、bounded retention と attribute reducer を適用する。metric は span に再付着させず独立 signal として report に入る。したがって、OTel API で表現できる情報と local report が保持する情報を同一視できない（E1, E7, E8）。

NEW の設計文書自身が、scope/name 集計と独立 attribute reducer は duration/attribute の関連と属性の組み合わせを失うと明記している。これは既知の follow-up 候補であり、この分析で新発見した欠陥でも v0.13.0 の未充足 gate と判断したものでもない（E11）。

### DAG は直接 OTel 化していない

OLD の汎用 DAG は独自 `Instrumentation` に依存していた。NEW は `DagOperationObservation` というアルゴリズムの evidence hook を受け取り、Git adapter 側の recorder が `gitlode.dag` に結びつける。全ての旧 instrumentation 利用箇所を OTel `Tracer` 引数へ機械的に置換したわけではない（E5）。

### API 導入と設計選択を分けるための材料

| 変更群                                       | 現時点で言えること                                 | まだ判断しないこと                                     |
| -------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------ |
| API/SDK パッケージ、Tracer/Meter 契約        | 採用された技術を直接利用する変更                   | この具体的なクラス分割まで OTel が要求するとは言わない |
| domain recorder と observation owner         | gitlode の意味・記録箇所を保持する独自設計         | 別の所有モデルとの保守コスト比較                       |
| 高頻度 metrics、属性制約、bounded collection | 観測量・保持量・診断の方針が明示されている         | OTel 導入に普遍的に必須とは言わない                    |
| schema-2 report、normalization、fallback     | local report と failure isolation のアプリ固有処理 | この複雑さの費用対効果                                 |
| lazy loading、no-op recorder 選択            | 無効時の SDK 構築・計時を避けるソース構造          | 実測 overhead 改善量                                   |
| DAG hooks と Git binding                     | 汎用アルゴリズムと gitlode 観測語彙の境界変更      | OTel API 採用だけから必然とは言わない                  |

## 証拠索引

- **E1** OLD `packages/internal-foundation/src/instrumentation/type.ts`: `Instrumentation`, `InstrumentationSpan`, `ProfileSummaryEntry`; `local-recorder.ts`: `LocalInstrumentationRecorder`, `_record`, `summary`; OLD `packages/gitlode/src/execution/execute-run.ts`: `executeWorkerRunRequest` の recorder 注入と `profileEntries`。
- **E2** OLD→NEW `packages/internal-foundation/src/instrumentation/` の削除、NEW `packages/gitlode/package.json` の API / context / trace / metrics 依存、NEW `packages/gitlode/docs/design/telemetry.md`: “API boundary”。
- **E3** NEW `packages/internal-foundation/src/otel-support/tracing.ts`: `withSpan`, `withAsyncSpan`, `recordSpanError`; `async-iterable.ts`: `createAsyncIterableInstrumenter`; NEW `packages/internal-contracts/src/telemetry/async-iterable.ts`: `instrumentAsyncIterable`。
- **E4** NEW `packages/gitlode/src/extraction/telemetry/file-change-fact-expander-metric-recorder.ts`: `createFileChangeFactExpanderMetricRecorder`, `NOOP_FILE_CHANGE_FACT_EXPANDER_METRIC_RECORDER`; NEW `packages/internal-contracts/src/telemetry/timing.ts`: `createMonotonicTiming`; NEW `packages/gitlode/src/execution/execute-run.ts`: `createDefaultWorkerExecutionTelemetry` と各 recorder の enabled/no-op 選択。
- **E5** OLD→NEW `packages/internal-foundation/src/dag/types.ts`: `WalkDagContext`; NEW `packages/internal-foundation/src/dag/telemetry/observations.ts`: `DagOperationObservation`; NEW `packages/git-adapters/src/git-impl/telemetry/dag-metric-recorder.ts`; NEW `docs/design/telemetry.md`: “DAG traversal”, “Source and dependency boundaries”（docs は `packages/gitlode` 配下）。
- **E6** NEW `packages/gitlode/src/execution/telemetry/worker-telemetry-session.ts`: `createSession`, `WorkerTelemetrySession.finalize`; `noop-worker-telemetry.ts`: `createNoopWorkerTelemetry`; `enabled-worker-telemetry.ts`: `createEnabledBackend`, `EnabledWorkerTelemetryBackend.finalize`; `worker-telemetry-contract.ts`: `WorkerTelemetryBackend`; NEW `packages/gitlode/src/execution/execute-run.ts`: `executeWorkerRunRequest`。
- **E7** NEW `packages/gitlode/src/execution/telemetry/local-span-processor.ts`: `LocalSpanProcessor.onEnd`, `snapshot`; `local-metric-reader.ts`: `createLocalMetricViews`, `convertLocalMetrics`, `LocalMetricReader`; `bounded-retention.ts`: `FirstAcceptedBoundedMap`; `profile-report-builder.ts`: `ProfileReportBuilder`; `diagnostic-accumulator.ts`。
- **E8** NEW `packages/internal-contracts/src/telemetry/profile-report.ts`: `ProfileReport`; `normalization.ts`; NEW `packages/gitlode/src/execution/types.ts`; NEW `packages/gitlode/src/presentation/reporting/profile-data.ts`, `profile-view.ts`, `profile-renderer.ts`; NEW `packages/gitlode/docs/profiling.md`。
- **E9** OLD→NEW `packages/gitlode/src/plugin-api/types.ts`: `PluginRuntimeContext`。
- **E10** NEW `packages/gitlode/docs/design/telemetry.md`: “Observation catalog rules”; `telemetry-catalog/*.yaml`; NEW `packages/internal-contracts/src/telemetry/metadata.ts`; NEW `packages/gitlode/test/telemetry/catalog-contract.test.ts`（存在・構造の確認であり実行済み証拠ではない）。
- **E11** NEW `packages/gitlode/docs/design/telemetry.md`: “Follow-up: Span aggregation semantics”。

## 未確認点と2nd分析への問い

- 各責務の分割が、主機能だけを変更する開発者にどれだけの知識を要求するか。具体的な変更シナリオで必要な読書・編集範囲を比較できるか。
- 独自 report/normalization/diagnostics の複雑さのうち、観測の信頼性に必要な部分と、将来簡素化できる部分はどこか。
- operation owner、domain recorder、共有 metadata の分担に重複や不一致がないか。今回の代表例確認を全 owner のコードレビューと混同しない。
- OTel の一般的能力、実際に使用している能力、将来の外部 export で初めて得られる能力を分けて価値を評価する必要がある。外部 export は NEW の明示的 non-goal。
- helper は任意の壊れた第三者 API 実装をすべて catch する設計ではない。既存 failure-isolation 契約に対し、どこを検証すべきかを通常レビューで具体化する。
- 図と contributor route は既存文書にある。新しい B 文書は重複追加よりも、主機能変更・観測追加・collector変更という入口ごとの読みやすさを評価してから設計する。

## 実施した確認

固定2点の `git show` / `git diff`、NEW の関連ファイルの `Get-Content -Encoding utf8` / `rg` による静的確認。製品コード変更、機能テスト実行、計測、ネット検索は行っていない。
