# 2nd 分析: 開発者の診断を支援する能力

## 要約と評価範囲

対象は NEW `90512564d76490088ecc99da7596128df1c45a2c`。評価基準は、開発者が処理構造からコストの所在・作業量・用途を調べ、コード改善の仮説を立てられること。OLD の観測の復元や完全な費用分解を達成条件にはしない。

**評価:** 現行計装は、主要な setup/phase の把握と、file expansion・blob・diff・mapping・plugin callback・output の作業量／時間の切り分けに使える構成である。高頻度処理を aggregate にする方針も、この用途と整合する。ただし、stream の長さを処理自身の費用と誤認しない説明が足りず、用途と費用の関連は span 集約で失われる。isomorphic-git の commit 読み出し／active traversal の費用分解には、現行 profile だけでは答えられない問いが残る。

以下は静的な代表経路確認であり、全経路監査、実測、無欠陥証明ではない。既存仕様を満たすことと使命を十分に支援することを分けて評価した。プロダクトコードは変更していない。表中の根拠はすべて NEW の repository 相対パスで、短縮記号は次のとおり。

- **G** = `packages/gitlode/`
- **A** = `packages/git-adapters/`
- **F** = `packages/internal-foundation/`
- **C** = `packages/internal-contracts/`
- **L** = `packages/line-diff-adapters/`

## 確認した代表経路

| 開発者の問い                                   | 計装・集約・表示の確認事実                                                                                                                                                                                                                                                                                                                                                                                           | 評価・残る限界                                                                                                                                                                                                                   |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| setup と抽出のどこを調べるか                   | `G/src/execution/execute-run.ts:executeWorkerRunRequest` は access/object format/state/metadata/range の setup span、plugin bootstrap、extract を組み立てる。run は application disposal まで、telemetry finalization と main 側 checkpoint 保存は含めない。`G/docs/design/telemetry-catalog/spans.yaml:run/extract`                                                                                                 | 大きな責務へ辿る入口がある。CLI起動から終了までの完全な費用表ではない。各 setup span の長さは調査候補を絞る材料になる                                                                                                            |
| traversal と projection のどちらが高価か       | `G/src/extraction/extraction-pipeline.ts:runExtraction` は plan ごとに traversal stream と projection stream を作り、write を await。`F/src/otel-support/async-iterable.ts:createAsyncIterableInstrumenter` は初回 next から terminal まで span を開く                                                                                                                                                               | stream 同士や下流処理が時間的に重なる。stream duration の大小だけで責任範囲のコストを比較できない。下記 D1                                                                                                                       |
| Git traversal の無駄な仕事が多いか             | `A/src/git-impl/isomorphic-git-adapter.ts:CommitTopologyAdapter.readCommit` は purpose=`topology/materialize` ごとに lookup/hit/completed read を記録。`A/src/git-impl/telemetry/git-metric-recorder.ts:createGitMetricRecorder` が属性付き counter を作る。DAG recorder は step/expansion/yield/fallback 等を記録                                                                                                   | work の量と cache 再利用を確認でき、不要な読み出し・反復の仮説を立てられる。目的別の単価や active traversal 時間は得られない。下記 D3                                                                                            |
| file extraction が大きな入力か、diffか、blobか | `G/src/extraction/file-change-fact-expander.ts:expand` の duration は adapter iterator 取得前から facts 構築完了までで、yield 前に完了する。`A/.../isomorphic-git-adapter.ts:materializeFileBlobSnapshot` と `git-cli-cat-file-batch.ts:readBlob` が blob duration/size を記録。`L/src/line-diff-impl/telemetry/line-diff-metric-recorder.ts:completeCompute` は outcome ごとに operation/duration/input size を記録 | expansion の一括費用と narrower な blob/diff の量・時間を照合できる。個々の size と duration の対応は残らない。modified blob の before/after は isomorphic 実装で並行取得されるため、blob total の単純減算は排他的残差にならない |
| mapping 自体か plugin が高価か                 | `G/src/extraction/built-in-fact-projector.ts:projectRecords` は mapping return/throw までを fact type/outcome ごとに記録。`G/src/plugin-runtime/plugin-enriching-projector.ts:runPlugins` は各 awaited callback を package Scope の operation/duration として記録                                                                                                                                                    | upstream待機や出力と分けた狭い費用を見られる。plugin の success/skip/failure_continued/failure_aborted を区別できる。同一packageの複数registrationは集約され、設定／namespace別の費用にはならない                                |
| 出力が遅いか、出力量が多いか                   | `G/src/extraction/extraction-pipeline.ts:runExtraction` が `sink.write` 全体のdurationと成功recordを記録。`G/src/output/jsonl-file-writer.ts:openNext/write` は file open 後にfile、write後にbyteを記録。write内にserialize/open/rotation closeがある                                                                                                                                                                | write duration とrecord/byte/fileを合わせて output 費用を調べられる。純粋なdisk時間ではなく、serialization等も含む。初期調査に十分なまとまりであり、この確認だけを理由に全面細分化は不要                                         |

### 計装から表示まで残る区別

確認事実: `G/src/execution/telemetry/local-metric-reader.ts:acceptedMetric/convertLocalMetrics/metricIdentity` は catalog に許可された metric を Scope/name/typed attribute set ごとに report へ変換する。histogram は count/sum/min/max/buckets を保持。`G/src/presentation/reporting/profile-data.ts:groupProfileScopes/compareMeasurements` は signal kind と typed attributes の区別を保ち、`profile-values.ts:formatMeasurementFields` が平均を sum/count として表示する。したがって上述の outcome・fact type・purpose の **metric 属性による区別は表示まで残る**。

対照的に `G/src/execution/telemetry/local-span-processor.ts:onEnd` (126行付近) は `[scope.name, scope.version, span.name]` だけを key とし、duration/error と属性の reducer を別々に集約する。親contextと属性集合ごとの費用は出力に残らない。Scope/name の表示階層を実行時の呼出し木と解釈できない。

## D1: stream lifetime と処理費用を区別する説明が必要

**既存方針・確認事実:** stream lifetime が iterator 操作間の wall-clock wait を含むことは `G/docs/design/telemetry-catalog/spans.yaml:traversal/projection/git_commit_walk` に定義され、helper の start/finish と pipeline の await順序が一致する。downstream consumer を active child context にしないことと、その待ち時間を duration から除外することは別である。pure mapping の histogram は downstream を除外する。

**使命への影響（推論）:** 例えば output write が遅くなれば、その次の next が遅れ、開いている projection/traversal/commit walk の duration も増え得る。長い `gitlode.projection` を見て mapping を最適化すると、調べる場所を誤る。これは想定される制御フローからの例で、実測値ではない。

**文書の現状:** `G/docs/profiling.md` は各欄、Scope階層、欠測、表示仕様を説明するが、stream wait、重複時間、active contextとelapsed timeの差、狭いduration metricとの併読を説明していない。表示構造だけからこの違いを理解するのは難しい。

**扱い:** A/B 文書整備で優先して補う。現行 lifetime 自体を不具合として変更する要求ではない。run/stream total、狭いduration、counterを読む短い診断手順と、含む／含まない仕事の表を用意する。網羅的な全span表や新しいexclusive-time計算は不要。

## D2: 呼出し文脈・属性と span 費用の対応がローカルで失われる

**確認事実:** `G/src/execution/repository-context.ts:validateRepositoryAccess/resolveExtractionRange` と `G/src/extraction/repository-traversal-planner.ts:plan` は共通の `adapter.resolveRef` を異なる用途で呼ぶ。親spanは異なるが、同一Scope/nameの `gitlode.git.ref.resolve` は processorで一つになる。外側setup/planningの時間は残るので初期の大枠判断はできるが、ref resolveの合計だけから用途ごとの費用を復元できない。

別の例として、commit walk の `has_exclusion` と stream completion の値は span属性で存在しても、値の頻度・最大時間・全体平均の関連は失われる。属性 A の観測が何件あったかは読めても、その A が遅かったか、A と B が同時に成立したかは読めない。`LocalSpanProcessor.onEnd/#reduceAttribute` と `profile-values.ts:formatSpanAttribute` が根拠。`telemetry.md:Follow-up: Span aggregation semantics` にも既知課題として記載されている。

**使命への影響:** 共有処理の特定用途の高コストや、条件による偏りを調べたい際に制約となる。parent contextを正しく記録するだけではlocal診断の区別は増えない。表示の変更だけで失われた関連を回復することもできない。

**評価:** 確認できた製品上の能力制限であり、OTel APIの不備やprocessorの契約違反ではない。用途別counterや上位spanという代替があるため、初期診断全体が不能になるわけではない。ただし使命に直接関係するため、既存follow-upを保持する価値は高い。

**扱い:** Cに既存follow-upを具体的診断例付きで整理。必要な区別、boundedな保持方法、privacy、loss表示、実装／実行コストを着手時に決める。全span保存、全caller識別、外部exportの導入を本分析で既定案にしない。A/Bには現状制限を明記する。

## D3: commit読み出しとactive traversalの単価は分離できない

**確認事実:** `A/src/git-impl/isomorphic-git-adapter.ts:CommitTopologyAdapter.readCommit` (560行付近) で lookup/hitは用途別に記録され、`git.readCommit` と `toRawCommit` が成功すると completed read を加算する。この境界にdurationはない。`walkCommits` のspanとDAG stream spanはconsumer待機も含む。現行 metric catalog は blob read duration を持つが、commit read durationやactive traversal durationを持たない。

**使命への影響:** work量やcache効率を見て「読んでいる回数が多い」は調べられる。一方、work量が普通でも読み出しが一回ごとに遅い場合、storage/parseの単価、DAGの計算費用、下流待機のどれが支配的かはこの観測だけで決まらない。file/blob/diff/output等の狭いdurationが候補を減らすが、stream lifetimeから単純に差し引くことで正確に分解できるとは限らない。

**評価・未確認:** 事前計装でcoveredなwork量と、未分離の費用の境界が明確である。実際のslow runでこの欠落が改善判断を妨げた頻度や規模は今回調べていない。重大な実行不具合と断定せず、追加計装が常に必要とも言わない。

**扱い:** Cの限定した改善候補にする。着手時に「commit I/Oの単価とactive traversalのどちらを判別したいか」を一つの実例で確認し、必要なら該当境界のbounded timingを検討する。全graph内部や全commitをspan化する案、旧内部カウンタの一括復活は不要。現段階では実装や新規計測campaignに進まない。

## 正しく解釈するための範囲・分母

これらはこの調査で独立した製品改修を要求するものではなく、A/B説明の材料である。

- **時間の合計:** span/histogram totalは同じwall-clock時間を共有し得る。`A/src/git-impl/isomorphic-git-adapter.ts:materializeFileBlobChange` の modified はbefore/afterを `Promise.allSettled` で並行取得する。expansionからblob/diff totalを引いた残差を「それ以外のCPU」と表示する根拠はない。
- **回数とsample:** histogram samplesは有効な記録サンプル数。`G/src/extraction/telemetry/extraction-pipeline-metric-recorder.ts:completeOutputWrite` はdurationの可用性とは別に成功recordを記録する。時計異常時等に独立counterとhistogram countが一致する保証はない。sample平均を別counterで割り直さない。
- **部分成果:** output byte/fileは完了したI/O効果、successful recordはwrite全体の完了。rotation closeが失敗すれば両者の進捗は一致しない。`file-change-expander` はbuilt factを数えるが、changes-per-commit size histogramは成功したbatchのみ。失敗途中の個数を成功batchの分布に混ぜない。
- **入力サイズとの関係:** line diff のdurationとinput sizeをoutcomeごとに見て負荷の違いを推測できるが、独立histogramから「最大入力が最も遅かった」と結論できない。size別の詳細診断が必要な場合の追加調査であり、無条件の新属性要求ではない。
- **pluginのScope:** package単位の識別はplugin実装を調べる入口として使える。同じpackageを複数namespaceで使う場合は設定別の比較にならない。現行のScope方針と一致しており、設定別用途が必要な具体例なしにcardinalityを増やさない。
- **観測のない領域:** local reportは全CPU・memory・GC・event-loop・disk飽和を測るsystem profilerではない。`gitlode.run` はmain側checkpoint保存やtelemetry flush等を含めず、外部で測るCLI process全体の経過時間と同じ区間ではない。表示summaryの`success.elapsedMs`もworker内の別の区間であり、CLI全体の時間ではない。具体的な境界は[補足レポート](phase2-addendum-maintenance.md)を参照する。これらが疑われるときは別の証拠が必要。全てを内部telemetryへ追加する提案ではない。
- **成功runが主な表示対象:** `G/src/presentation/success-report.ts:renderSuccessReport` と `docs/profiling.md:CLI behavior` により失敗runのprofileは通常表示されない。failed workの観測を内部でfinalizeすることは、利用者がCLIで閲覧できることを意味しない。エラー経路の性能診断には制限があるが、既定のUX変更をここで要求しない。
- **欠測:** local collector/report はboundedな保持とinvalid dataの扱いを持つ。既知のpartial/unavailable/overflowを確認してから比較する。行がないことと観測ゼロは同義ではない。例えばcommit粒度ではfile expansion/line diffは実行されず、その行がなくても故障とは限らない。

## A/B に使う説明素材

### A: 最初の診断の手順案

1. 同じ入力・設定の成功runを使い、欠測・収集診断がないか確認する。性能改善の結論には一回の測定値だけを使わない。
2. run、setup、planning、extractを見て調べる責務を絞る。Scopeは計装の所属で、階層は実行順や親子関係を表さない。
3. streamが長い場合はpure mapping、plugin callback、output write、file expansion、blob、line diffの狭いdurationとwork量を照合する。streamの長さだけでmappingやGitを犯人にしない。
4. histogramのtotalとsamples/avg、対応するcounterやsizeを合わせて「仕事が多い」「一回が高価」の仮説を分ける。合計の単純加減算や独立分布の相関推定は避ける。
5. 用途別の時間やactive traversal等が必要で現行profileでは分からない場合、その問いを明記して追加計装／別profilerへ進む。

手順は現行機能の読み方を説明するもので、自動診断機能があるとは書かない。

### B: 仕組みと変更時の説明

- operation owner が計測区間と記録時点を決め、recorder がcatalog属性付きinstrumentsへ値を渡す。collectorはlocalに残す区別、rendererは保持済み情報の見せ方を決める。
- spanは論理operationのlifetimeと結果、metricは反復workの量・duration・sizeに使う。`Context` の親子関係とlocal集計のkeyは別である。
- 計装追加時は「どの改善判断に必要か」「待機や下流を含むか」「用途別の区別がcollect後も残るか」を説明し、既存のowner-pathテストとcatalogへ接続する。専用の新監査体系は作らない。
- 完了、失敗、途中成果、duration欠測の分母を揃えて説明する。metrics.yamlの全項目を本文に複製せず、代表例から正本へ誘導する。

## Follow-up候補の要約

| 論点                                   | 提案する扱い              | 着手時に決めること                                            |
| -------------------------------------- | ------------------------- | ------------------------------------------------------------- |
| D1 読み方の不足                        | 今回のA/B整備で優先       | 代表例と配置。製品の計測境界変更は不要                        |
| D2 span属性・文脈と費用の関連消失      | 既存C候補を保持・具体化   | 必要な区別、保持上限、privacy、loss表示、費用に見合う実現方式 |
| D3 commit/active traversal費用の未分離 | Cの限定した調査・改善候補 | 実際に阻まれる診断の問い、最小の計測境界、追加コスト          |

採否と優先順位はTrunk/Humanに委ねる。この代表経路確認から全領域の十分性やrelease合格は宣言しない。D1は説明で直せる問題、D2/D3は情報を保持・計測していないため文書だけでは能力を増やせない制限、と区別する。

## Verification と終了理由

固定NEWのコード、catalog、既存設計とprofiling guideを読んで、上記の計装→集約→表示を照合した。既存のテスト契約・実測方法は `G/docs/design/telemetry-verification.md` と `G/docs/contributing/build-test-release.md` を参照したが、今回は製品テストやベンチマークを実行していない。
各論点について根拠、使命への影響、未確認範囲、A/B/Cの扱いを説明でき、追加の網羅調査をしても今回の文書方針が大きく変わる見込みがないためここで区切る。全観測項目のauditや候補解決策の詳細設計は未実施。
