# 2nd 分析: 開発者の文書導線と A/B 素材

Humanレビュー後、この文書は保守性評価のうち文書面の素材として保持する。コード構造・コードフロー・変更時の認知負荷と、profile解釈に必要な主機能文書の補強は [保守性の追加レビュー](phase2-addendum-maintenance.md) を参照する。文書整備だけを保守性の全体とはしない。

## 要約

NEW の文書には、観測の責務、API/SDK 境界、収集・report・検証の契約が既に揃っている。主な改善機会は新しい仕様の追加ではなく、**主機能を直す人が必要な範囲だけ読める入口と、観測から実装へ戻る経路**を明確にすることである。

推奨は既存正本の小規模な再構成である。`design/README.md` に3つの変更経路、`telemetry.md` 冒頭にデータの流れと責務の図、`profiling.md` に診断の読み方と集約の限界を追加する。長い別冊入門書や仕様一覧の複製は今回作らない。

以下は対象製品 revision `90512564d76490088ecc99da7596128df1c45a2c`（NEW）の静的確認に基づく。現行の契約・実装事実と、文書化の提案を区別する。正本文書の変更、テスト・性能測定、利用者による読解評価は行っていない。OLD は評価基準として用いていない。

## 確認した代表経路と評価

| 読者の作業                   | 確認した経路・根拠（すべて NEW）                                                                                                                                                                                                                                                                                                  | 現状の評価と影響                                                                                                                                                                                           | 次の扱い                                                          |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| 主機能の小さな変更           | `design/README.md` / Telemetry change routes → `telemetry.md` / Behavioral invariants, Source and dependency boundaries → `src/output/jsonl-file-writer.ts` / write, openNext → `test/output/jsonl-file-writer.test.ts` / write・rotation close・open failure cases                                                               | 契約はあるが入口は telemetry 全体を先に読む形。例えば成功した write の後で byte counter を記録する意味は、長い仕様より短い owner の実例から理解しやすい。読み切らないと触れないという認知負担を減らせる    | B: 小変更の最短経路を先に提示                                     |
| 観測の追加・意味変更         | `telemetry.md` / Signal selection, Observation catalog rules, Contributor implementation routes → `telemetry-catalog/metrics.yaml` → `internal-contracts/src/telemetry/metadata.ts` → `src/output/telemetry/jsonl-file-writer-metric-recorder.ts` / createJsonlFileWriterMetricRecorder → owner tests と catalog-contract.test.ts | catalog と production metadata の役割、記録 owner、検証層は説明済み。ただし文書・コード・テストを辿る具体例がない。新規計装で独自定数や共通 recorder 層を増やさない理由を実例と結べる                      | B: 既存 metric 1本を辿る例を追加。全 catalog の二重一覧は作らない |
| collector/runtime 保守       | `architecture.md` / Profiling and instrumentation → `telemetry.md` / Worker telemetry session, Local collection, Profile report and presentation, Failure isolation → `src/execution/telemetry/worker-telemetry-session.ts` / createSession, finalize → local-span-processor.ts / allowedAttributes, MutableSpanAggregate         | 詳細は存在する。SDK の内部、worker を越える report、表示の順序が一図にないため、責務の全体像を得るまで複数節を往復する。session の lifecycle と application resource disposal の所有者を混同しない図が有効 | B: データ経路図＋既存 lifecycle 節へのリンク                      |
| profile からコード改善へ進む | `usage.md` / Profiling → `profiling.md` / Generic hierarchy, Values and diagnostics → `telemetry.md` / Async-iterable span semantics, Local collection, Follow-up: Span aggregation semantics                                                                                                                                     | 表示形式と欠測の解釈は詳しい。一方、stream duration が下流待機を含むこと、Span の属性と時間の対応が集約後に失われることは設計文書まで行かないと分からない。表示の Scope 階層を span の親子木と誤解しうる   | A: 診断の短い読み順と現行制限を追加                               |

これは代表経路の評価であり、すべての観測の十分性や全コードの保守性の監査結果ではない。

## A: 利用と解釈の素材

### `usage.md` は基本操作への入口に留める

既存の `gitlode --profile -r main ./my-repo` と success-only / quiet の説明を維持する。用途を「開発者が抽出・traversal の改善を検討するための診断」と先に述べ、出力形式の詳細は `profiling.md` に委ねる。設定調整を主目的とする説明へ広げない。

明確な修正候補は `usage.md:417` の `walk_commits diagnostic details` への案内である。NEW の `profiling.md` は generic Scope/name 表示で、その名称の解説節を持たない。案内を「診断値の読み方と限界」に置き換える。これは製品仕様変更ではなくリンク周辺の説明の修正である。

### `profiling.md` に置く短い導入文の案

> Profiling helps gitlode developers locate costly work and form hypotheses for code changes. Read duration together with operation counts, work amounts, outcomes, and collection diagnostics. A large value identifies work to investigate; it does not by itself establish a defect or its cause.

これは Human が合意した使命を現行機能の説明へ反映する文章案である。実装がすべての原因を自動判定するという保証にはしない。

### 診断の読み順の案

1. collection notice と unavailable/partial を確認し、何が読めるかを把握する。欠測をゼロに置き換えない。
2. run・phase・stream の duration と作業量を見て、次に読む operation owner を絞る。
3. 観測名から `telemetry.md` の対象 domain の説明、さらに catalog の owner / recording point に進む。観測名だけを見て記録位置や分母を推測しない。
4. 修正前後を比べる場合は同じ入力・設定・環境・計測境界を使い、比較の実施方法は `contributing/build-test-release.md#empirical-comparisons` を参照する。

2 は診断の手順案であり、すべての domain が十分な duration/作業量を提供するとの評価ではない。診断能力そのものの評価結果は別 Assignment と統合する。

### 集約の制約を伝える文章案

> The Profile tree groups observations by instrumentation Scope and name; it is not the parent-child tree of individual spans. Local span collection combines completed spans with the same Scope and name and summarizes their attributes independently. It cannot recover which duration belonged to a particular attribute value or attribute combination. Stream spans remain open between iterator calls, so their duration includes waits for consumption rather than only source computation. Do not add parent and child durations as if they were independent work.

根拠: `telemetry.md:150` / Async-iterable span semantics、`:547` / Local collection、`:812` / Follow-up: Span aggregation semantics、`profiling.md` / Generic hierarchy。最後の加算注意は、親子の包含時間と stream wall-clock lifetime からの解釈上の帰結である。現行の全 Span 関係が表示から復元できるとは書かない。

`profiling.md` の末尾は structured `ProfileReport` の使用を勧めるが、これは worker 内部境界の契約である。`packages/gitlode/src/index.ts` は CLI の入口であり、公開 package の API をここで新たに約束しないよう、「repository-internal consumers use the worker report contract」と範囲を明示し `design/telemetry.md#profile-report-and-presentation` にリンクする案を推奨する。外部利用者向け structured export の追加はこの文書整備に含めない。

## B: 既存正本への構成案

| 保存先                                         | 提案する編集                                                                                          | 正本の境界                                       |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `docs/README.md`                               | 開発者が profile を読む入口と、実装を変える入口への短いリンク                                         | 文書マップのみ。契約を複製しない                 |
| `design/README.md` / Telemetry change routes   | 下記3経路の表へ置換                                                                                   | 読み順を所有。実装ルールはリンク先               |
| `design/telemetry.md` 冒頭                     | Purpose → Reading routes / How observations reach a report → Behavioral invariants の順で概要図を追加 | 全体の仕組みと理由。catalog 定義を写さない       |
| 同 Contributor implementation routes           | output byte counter の短い具体例を追加し、該当 catalog・recorder・owner test へリンク                 | 操作主体に沿った変更の説明。細部の仕様は catalog |
| 同 Worker telemetry session / Local collection | 既存詳細を維持し、概要から節リンクで到達させる                                                        | lifecycle / aggregation の既存正本を維持         |
| `design/telemetry-verification.md`             | migration 固有の時制を現在の保守契約に合わせ、変更種類ごとの test layer へ誘導                        | 何を検証するかを所有。実行コマンドは build guide |
| `design/domain-design.md`                      | 現在の package/domain 境界として読める時制に整理                                                      | dependency/placement の正本を維持                |

まずこの範囲で十分と考える。`telemetry.md` を複数文書へ分割する必要性は、読者別入口を作った後にも読みにくさが残る場合に再評価できる。今回の段階で全体を再編するコストは掛けない。

### 3経路の導入案

- **主機能を変更する**: Behavioral invariants → 対象 operation の catalog / owner → Operation-owner integration。記録点・例外・iterator lifetime・cleanup 順序が変わるときだけ対応する詳細節を読む。
- **観測を追加・変更する**: Signal selection → Observation catalog rules → 対象 owner の recorder → Contributor implementation routes / Test layers。API と SDK の境界は API boundary、配置変更は domain-design を参照。
- **収集・report を変更する**: 概要図 → Worker telemetry session → Local collection / Profile report and presentation / Failure isolation → failure/transport/release boundary の検証。SDK を読む必要があるのはこの経路が中心。

### 概要図の案

```mermaid
flowchart LR
  E[Execution composition] -->|Tracer / Meter / recorders| O[Operation owners]
  O -->|Spans / metrics| S[Enabled local SDK]
  S --> C[Local processor and reader]
  C --> R[SDK-independent ProfileReport]
  R -->|Worker result| P[Presentation]
  E -->|Disabled or initialization failure| N[API no-op and no-op recorders]
```

図の直後に置く説明案:

> Operation owners decide when work is observed. Domain recorders translate those observations into instruments created from an injected Meter. Execution owns runtime composition and local collection; presentation receives an SDK-independent report. The disabled path keeps the same product work and selects no-op instrumentation. Application resources are disposed by execution before telemetry finalization; the session then ends the root, collects the report, and shuts down its owned telemetry resources.

根拠: `architecture.md` / Profiling and instrumentation、`telemetry.md` / Source and dependency boundaries, Worker telemetry session、`src/execution/telemetry/worker-telemetry-session.ts` / createSession, finalize。図は責務とデータの流れであり、source import graph や全 lifecycle edge を表さない。図に閾値や report field 一覧を載せず、それぞれの正本へリンクする。

### 小変更を理解する短いコード例の案

NEW:`src/output/jsonl-file-writer.ts` / `write` の説明用抜粋。省略を明記し、コピー可能な新実装例とはしない。

```ts
// Excerpt: serialization and successful-write bookkeeping omitted.
await handle.write(line, null, "utf8");
// Existing state bookkeeping runs here before recording.
this.metricRecorder.recordBytesWritten(bytes);
```

説明案: byte counter は、この owner が write の成功後に記録する作業量である。recording を `finally` に移すと失敗した write まで数えることになる。rotation close がその後に失敗した場合でも、先に成功した write の記録は残る。runtime や collector の理解を先に要求するより、この関係を保つことが小変更では重要になる。

根拠: `src/output/jsonl-file-writer.ts:57` / write、`test/output/jsonl-file-writer.test.ts:260` / underlying write fails、`:290` / rotation close fails。byte counter の正確な定義は `telemetry-catalog/metrics.yaml` の `output_byte_written` へリンクする。この例から OS の部分書込全般の正確性を追加で主張しない。

観測を追加する読者には、この例の続きとして `createJsonlFileWriterMetricRecorder` → `getTelemetryMetricMetadata("output_byte_written")` → catalog と `metadata.ts` の照合 → owner test の順に案内する。instrument name や unit を新しい説明表へ複製しない。

## 文書上の具体的な懸念と扱い

| 論点                                    | 根拠・影響                                                                                                                                                                                                                       | 未確定点                                                                       | 提案する扱い                                                                                               |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| inventory が未完成に見える              | `telemetry.md:294` は names/descriptions/attribute sets/buckets が complete catalog で今後 normalize されると書く。一方 Observation catalog rules と `catalog-contract.test.ts` は現行 catalog と production metadata を照合する | 全 catalog 項目の整合は本調査で再監査していない                                | 既存照合の存在を根拠に、説明を「概要。正確な構造化定義は catalog」へ改める。全項目を完了認定する文にしない |
| migration の時制と現在の保守が混在      | `domain-design.md:519` の Until migration is complete、`telemetry-verification.md:3` の during migration、`telemetry.md:538` の During this migration                                                                            | 現在も進行中とすべき個別作業は Task と旧 convergence record の整理時に確認する | 実装済みの説明は現在形に。将来変更の約束や旧 gate を復活させない                                           |
| 正本文書の follow-up に現状と未来が混在 | `telemetry.md:812` は現在の情報損失と未来の代替設計を同節に置く                                                                                                                                                                  | 代替案の採否・優先順位は未決定                                                 | 現状の損失は Local collection / profiling に残し、改善案・未確定事項は C に分離                            |
| プロトコル読者の範囲が曖昧              | `profiling.md` 末尾で structured ProfileReport の利用を勧める                                                                                                                                                                    | public export 追加の意思はない。外部 consumer の要望は未調査                   | worker 内部契約への案内だと明記。新規公開 API を暗黙に約束しない                                           |

これらは文書整備候補であり、製品リリース阻害やコード欠陥とは分類していない。

## C と中間資料の保存先

未実装の改善は `docs/handoff/` の follow-up 文書に、問題・根拠・診断への影響・方向性・着手時に決めることを残す。Span 集約の現行制限そのものは A/B へ残す。設計理由として「OTel API 契約を直接使い、operation owner と SDK composition を分ける」説明は B に残し、旧 API の比較一覧は持ち込まない。

debriefing の終了時に Assignment と中間レポートの必要な知識を A/B/C へ移し、Task/Report の残置要否を見直す。`handoff/README.md` の routing と旧 convergence の next step は、その時点の実際の未完了作業に合わせて Trunk が整理する。履歴の受入記録を製品設計の正本へ移すことは提案しない。

## 制約と区切り

読者への効果は静的な導線評価からの推論であり、読解テストの実証ではない。各 domain の計装不足、最適な観測追加、follow-up の詳細設計は他 Assignment の成果と Human 判断に委ねる。代表3経路の不足・影響・具体的な A/B 素材を示せたため、本調査はここで区切る。
