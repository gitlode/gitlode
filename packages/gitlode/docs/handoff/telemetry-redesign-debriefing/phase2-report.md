# Telemetry redesign debriefing — 2nd 分析

## 対象と判断の範囲

対象は NEW `90512564d76490088ecc99da7596128df1c45a2c`。gitlode 開発者がコードの問題を発見し改善するという使命に照らし、主要構造と代表経路を確認する。
理想的な telemetry の完全設計、全経路の無欠陥証明、性能の再受入は行わない。O-N 比較は補助資料であり、評価基準ではない。

詳細は [診断能力](phase2-diagnosis.md)、[通常コードレビュー](phase2-review.md)、[文書導線と素材](phase2-docs.md)を参照する。
一般原則は [検討メモ](instrumentation-principles.md)から用い、具体的な評価は NEW のコードと契約で裏付ける。

## Trunk の統合判断

主要構造と代表経路の確認からは、開発者向けの診断という使命に対する大きな方向違いは認められず、直ちに製品修正を要する重大な実装誤りも確定しなかった。ただし、以下の診断上の制約と文書の不足はある。この判断は確認した範囲に限定する。

| 観点         | 評価                                                                                                                                       | 今回の扱い                                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| 事前の計装   | phase/stream、Git/DAG、blob/diff、projection/plugin、outputに観測ownerが置かれ、処理量と時間の手掛かりを得られる。総時間だけの計装ではない | 仕組みと観測の使い分けをA/Bへ説明する                           |
| 時間の意味   | streamは待機を含む生存時間。expansion、mapping、plugin callback、writeのdurationはそれぞれ別の境界を持つ                                   | 非加算性と、調べたい処理に対応するmetricの読み方を文書化する    |
| 呼び出し文脈 | metricの属性で区別できる文脈がある一方、spanはscope/nameで集約され、時間と属性値の対応を失う                                               | 現行制限をA/B、改善検討をCへ分ける                              |
| 非干渉と責務 | sessionのfailure isolation、domain ownerとrecorder、計時の二重完了抑止は確認した経路で整合する                                             | 大規模な共通化・再設計は提案せず、変更時に守る関係をBへ説明する |
| 利用可能性   | 失敗runのreportは内部に存在し得るがCLIでは表示しない。意図した現行仕様であり実装バグではない                                               | 現在の制約と、失敗時診断の改善候補を記録する                    |
| 文書         | 詳細契約は存在するが、読者別の入口・診断からownerへ戻る案内・一部の現在形への更新が不足                                                    | 既存正本を中心に整備する。別の仕様体系を追加しない              |

この評価は完全な理想仕様への採点ではない。現行構造でできることと制約を説明し、価値のある次の作業を選べるところで調査を区切る。

## A/B の編集提案

次の文書整備段階では以下を優先する。製品挙動や観測仕様は変えない。

1. `usage.md` / `profiling.md`: 開発者向けの目的、欠測の確認→時間と作業量の読み合わせ→ownerへの案内、stream時間の意味、Scope表示がspan親子木ではないことを説明。旧 `walk_commits` 案内を更新する。
2. `design/README.md` / `telemetry.md`: 主機能改修・観測追加・collector保守の3経路、計装→収集→worker report→表示の責務図を加える。成功したwrite後のbyte記録など、短いowner例で既存契約へ導く。
3. `telemetry.md` / `telemetry-verification.md` / `domain-design.md`: 移行途中の時制を現在の実装に合わせる。catalogの仕様一覧は複製しない。span集約の現在の制約は正本に残し、将来案はCへ移す。
4. `docs/README.md` とhandoff routing: 読者の入口と未完了事項の所在を更新する。過去の受入記録を現在の性能保証へ読み替えない。

詳細な章案、図、英文素材、コード抜粋は [文書分析](phase2-docs.md) にある。文書の丁寧さを保ちつつ、最初から長い別冊や全体の分割再編は行わない。

## C に残す候補と検討順の提案

以下の順序は診断への影響に基づく Trunk の提案であり、開発着手・仕様採用の決定ではない。

| 候補                                         | 根拠と影響                                                                                                                                                                 | 着手時に決めること                                                                                              |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 1. span集約と文脈の保持                      | 現行scope/name集約では、どの属性の操作に時間が掛かったか、属性同士がどう組み合わさったかを復元できない。既存follow-upを具体的な診断制約として整理する                      | どの文脈を保持する価値があるか、集約単位、保持量・秘匿性・損失表示。個別span保存やattribute-set集約を今決めない |
| 2. commitアクセス／traversalの費用の切り分け | isomorphic-gitのcommit readには用途別count/cache観測があるがdurationがない。walk/DAGのstream時間にはconsumer待機が含まれ、read単価やactive traversal費用を直接分離できない | どの診断の問いを解くか、追加計時か外部profilerか、記録ownerと費用。stream時間の単純差し引きで解決するとしない   |
| 3. 失敗runのprofile利用                      | 収集された途中の作業・時間をCLIから利用できず、失敗に至る高コスト処理の調査が制限される                                                                                    | 対象failure、表示または保存の手段、quietとの関係、partial結果の説明。error/exit codeの維持                      |

任意plugin metricのlocal表示、percentile、全体の資源計測等は現在の制約として説明できるが、今回の根拠だけで新規機能要件や独立follow-upを量産しない。
collector/diagnosticsのコード量やrecorderの似た構造だけを理由に、汎用化・再設計のTaskも起こさない。

## 文書化と follow-up を分ける

現行の計測意味や制約を正しく説明する作業は A/B として進める。新しい計測・集約・表示の仕様判断は C に残し、文書変更によって未実装の能力を実装済みとして扱わない。
既存契約に沿う制約でも使命への影響は評価する。ただし、その影響だけで今回の実装修正や release blocker を決定しない。

## Trunk の独立確認メモ

- `ExtractionPipeline.runExtraction`、`CommitFactExtractor.extract`、`createAsyncIterableInstrumenter`: stream の生存時間とconsumer処理を確認。`telemetry.md` は非exclusiveであることを記述するが、`profiling.md` はこの読み方を説明していない。
- `FileChangeFactExpander.expand`、`BuiltInFactProjector.projectRecords`、`EnrichingFactProjector.runPlugins`: expansion、純粋mapping、plugin callback の記録境界を確認。上位stream時間と同じ意味ではない。
- `LocalMetricReader.collectSnapshot` / `convertLocalMetrics`: SDK収集後のadmissionと点数制限。reportの保持制限は実行全体のメモリ上限の証明ではない。
- `executeWorkerRunRequest` と `src/index.ts`: typed failureでもreportを返し得るがCLIのerror経路はprofile描画前にreturnする。現在の明示方針と整合する診断上の制約。
- `usage.md` の旧 `walk_commits` 詳細案内、`telemetry.md` のcatalog正規化待ち、`domain-design.md` の移行未完了表現を実ファイルで確認。現在の説明へ更新すべき文書残存。
- `CommitTopologyAdapter.readCommit` と `GitMetricRecorder`: topology/materializeのcount/cache観測とduration未記録を確認。`repository-context.ts` と `RepositoryTraversalPlanner` の共有resolveRef呼び出し、modified blobの並行取得も確認した。
- `createMonotonicTiming`、line-diff owner、writerと失敗時テスト: durationの可用性と完了所有権の分離、成功したwrite後のrotation失敗でもbyte観測が残ることを静的確認した。

3つの成果は文書差分と主要根拠の確認後にTrunkへsquash統合済み。NEWからproduction sourceの差分がないことも確認した。製品テストや性能測定は実行していない。

## 未確認の扱い

今回の静的確認を、性能・メモリ・全入力・全pluginの検証成功とはしない。過去の限定的性能記録の適用限界は1st分析の整理を維持し、新しい計測キャンペーンを起こさない。
代表経路から確定した重大な実装欠陥や、合格扱いで棚上げした具体的な重大疑義はない。確認範囲外を含む全体の安全性・十分性は主張しない。

## 次のレビュー地点

Human には、評価に認識違いがないか、A/Bの編集範囲とC候補の扱いに過不足がないかを確認してもらう。合意後に正本文書とfollow-up文書を整備する。
この段階では設計の採否やfollow-upの詳細を決める必要はない。Dの検討はA/B/C整備後に行う。
