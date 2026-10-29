# Telemetry redesign debriefing — 1st 分析

## この資料の役割

2026-10-29 Human レビューで事実整理に不足の指摘はなく、再分析は不要と確認した。
今後の分析・A/B/C 成果物は NEW と profile/telemetry の使命を軸に構成する。本レポートの O-N 差分は調査箇所を見つける補助資料であり、評価基準や最終文書の構成を決める土台ではない。
最新の進め方は [Task の計画](task.md#今後の分析の進め方)を参照する。以下の調査結果はそのまま保持する。

2nd 分析の計画を具体化するための事実整理であり、設計の最終評価や改修提案の承認ではない。
比較対象は旧 `76b124e23fcc069be1278629cf01b62ae1456c7a`（`gitlode@0.12.0`）と新 `90512564d76490088ecc99da7596128df1c45a2c` に固定する。
以降の「旧」「新」はこの revision を指す。製品コードを変更せず、コード・文書・テストの静的確認を行う。

## 調査の構成

- [機能変化](report-capabilities.md): CLI、profile の診断能力、plugin API。
- [構造と責務](report-architecture.md): 計装、OTel API/SDK、収集、worker report の境界。
- [検証と関連変更](report-verification.md): テストの目的、既存実行証拠、telemetry 以外の差分。

各資料は固定 revision のパスと symbol/行を根拠として示す。文書上の契約、実装の確認、テストの存在、過去の実行記録は別の証拠として扱う。

## Trunk による横断確認

3つの Branch 成果を読み、実際の変更範囲と以下の主要根拠を独立確認した。文書中の参照 symbol の誤記1件を修正して統合した。これは1st 分析の受入であり、全コードの監査や最終設計評価ではない。

| 観点           | 確認したこと                                                                                                                       | 2nd 分析につながる論点                                                                           |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 利用の入口     | `--profile` による成功時のローカル診断は維持。quiet/失敗 run で profile を表示しない基本動作も維持                                 | 観測項目が存在するだけで、利用者が原因に辿り着けるかは別途評価する                               |
| 観測の構成     | 旧 span-local counter から独立 metric へ移行。blob/diff/write/projection 等の高頻度 span は counter/histogram に置き換わる         | 同じ用途を満たすかを診断シナリオで評価し、名称・時間値の単純比較を避ける                         |
| 代替なしの削除 | phase-certified DAG 内部カウンタ、`gitlode.traversal.process_commit` 単独の timing、Git CLI コマンド別の重複 yield counter         | 共通観測やテストが残ることと、実運用でその情報が必要かを分ける                                   |
| plugin         | `instrumentation` から `tracer`/`meter` へ非互換変更。旧任意属性・span-local counter の汎用表示を失う                              | 新 API の利用可能範囲とローカル収集の admission 方針を分けて評価する                             |
| 保持と表示     | 全 span record 保持から上限付き集計へ移行。partial/unavailable と損失情報を構造化                                                  | メモリ・秘匿性・診断情報の保持の関係を検討する。上限があることだけで全体のメモリ特性を証明しない |
| アプリ固有実装 | 独自 tracing API は削除されたが、domain recorder、catalog、collector、report、diagnostics は残る                                   | SDK 導入に伴うコストと gitlode 独自要件のコストを分ける                                          |
| 責務境界       | 汎用 DAG は OTel API に直接依存せず observation hook を持ち、Git adapter が計装へ結合。worker report と presentation は SDK 非依存 | 主機能改修・観測追加・collector 保守ごとに必要な知識と変更箇所を整理する                         |
| 検証           | catalog 一致、記録 owner、障害隔離、profile on/off 同値性、配布物の SDK 境界を別々に検証する構成                                   | 各検証が守る契約と保守負担を評価する。テストの存在と実行済み証拠を区別する                       |

OTel 採用で外部 export、個別 trace 閲覧、percentile 表示まで実装されたわけではない。旧方式にも no-op と依存注入は存在した。これらを「導入で新たに得られた価値」と数えない。

新 `telemetry.md` の “Follow-up: Span aggregation semantics” は、scope/name 集計により duration と属性の関連、属性同士の組合せを失うことを既に記している。これは既存の follow-up 候補であり、新たに発見した不具合や release blocker として扱わない。

### 独立確認の主な対象

- 旧 `instrumentation/type.ts`、`local-recorder.ts` の `records`/`summary` と旧 `formatProfileDetails`。
- 新 `LocalSpanProcessor.onEnd`/`allowedAttributes`、`LocalMetricReader` の受入条件、`ProfileReportBuilder`。
- 前後の `CommitFactExtractor.traverseBranch`、新 catalog の `removed_observations` と `git_commit_yielded.migration`。
- 新 `PluginRuntimeContext`、`WorkerTelemetrySession`、no-op/enabled backend、DAG observation 型、timing と file expansion recorder。
- 新 behavioral baseline の7シナリオ・実行関数・snapshot 照合、release telemetry boundary の静的 import 検査、CI/vitest 差分、既存 convergence 記録。

詳細のパスは各 Branch report の証拠索引を参照。Branch 成果は文書のみで、製品コードに変更はない。

## 証拠の限界

- 比較全体は218ファイル、35,552追加行、3,492削除行。これはコード・テスト・文書等の合計であり、OTel 必須実装量や開発工数ではない。
- `opentelemetry-v013-convergence.md` にある過去の時間計測は、別 candidate `d6dc7e03a99e29a47d0f35b33df489f0eaf87759` の既存記録。この object は今回のローカル repository に存在せず、新 revision との同一性は今回確認できていない。
- 今回は新たな実行時間・メモリ計測も製品テストの再実行も行っていない。既存記録の値は一般的な性能保証や telemetry 単独の因果効果には用いない。
- 旧 profile の数値と新 profile の数値は、観測境界と集約が変わっているため、そのまま互換の測定値として比較しない。

## Human レビュー後に具体化する問い

以下は1st 分析時点で挙げた候補であり、2nd 分析の全体構成ではない。Human レビューを踏まえ、使命・利用場面を先に具体化し、必要な候補を選んで用いる。改善案の実装・削除項目の復活・追加性能計測を承認済みと扱わない。

1. 診断したい場面を基準に、新しく得られた能力と失われた能力をどう評価するか。
2. OTel API/SDK の採用に必要な変更、OTel に適合させる設計上の選択、gitlode 固有要件、関連性の薄い改修をどう切り分けるか。
3. 主機能の改修者、計装追加者、collector 保守者それぞれに必要な説明・図・コード例は何か。
4. 通常のコードレビューで重点的に見る責務境界・重複・失敗経路・一貫性はどこか。
5. follow-up 候補の必要性・根拠・優先度・未確定事項をどう記録するか。

2nd 分析の開始条件は Task に記載した評価基準・範囲・完了条件の合意とする。D（他プロジェクトへの応用知見）は A/B/C 整備後に判断する。
