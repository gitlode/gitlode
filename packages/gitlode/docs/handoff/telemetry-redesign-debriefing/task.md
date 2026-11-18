# Telemetry redesign debriefing

## Objective

profile/telemetry の使命・利用場面・制約に照らして NEW の達成状況と課題を評価し、現在の利用・設計を説明する文書と follow-up のアイデア・計画を整備する。開発者が現在の設計を理解できる文書を重視する。
O-N 差分は補助資料として利用し、分析の評価基準や最終成果物の構成を決める土台にはしない。

## Scope

- 比較前: `gitlode@0.12.0` (`76b124e23fcc069be1278629cf01b62ae1456c7a`)
- 比較後: `90512564d76490088ecc99da7596128df1c45a2c`
- 2nd 分析の主対象は上記比較後 revision（NEW）。OLD は必要な問いがあるときに参照する。
- [Human の素案](initial-proposal.md)を出発点とする。過去の debriefing の失敗分析は行わない。
- 1st 分析は事実整理。実装修正、深い評価、性能の新規計測はこの段階に含めない。

## Decisions

- Human が Trunk base `integration/v0.13.0` と work `work/telemetry-redesign-debriefing` の新規作成を承認済み。
- Branch は Trunk work の committed packet から派生し、分離 worktree で実行する。
- 1st 分析 → Human レビューと計画具体化 → 2nd 分析 → Human レビュー → A/B/C 文書整備 → D の要否検討。
- A は usage/profiling、B は `docs/design/`、C は `docs/handoff/`。現在の正本配置を優先する。
- D（他プロジェクトへの応用知見）は A/B/C の後で検討する。
- 2026-10-29 Human レビュー: 1st 分析の事実整理に不足の指摘はなく、やり直しは不要。今後の A/B/C は NEW とその使命・あるべき姿を軸に構成する。O-N 差分は重点調査箇所を探す補助資料として扱う。
- 主対象は gitlode の開発者。プログラムコードの問題発見と改善判断を支援する。エンドユーザの設定調整への利用は副次的であり、エンドユーザ向けの分かりやすさを追求することは profile/telemetry の基本ユースケースにしない。
- 処理の構造・性質に基づく事前の計装により、問題の有無・所在を調べられることを目指す。既に疑った箇所への後追い計装だけを前提にしないが、必要な追加計装は認める。単なる細分化ではなく共通処理の呼び出し文脈も考慮する。
- 2026-10-30 Human 方針: debriefing はコストに見合う範囲で、大きな方向違い・重大な欠落・明らかな誤りを確認する。高解像度の理想設計を先に完成させることや、follow-up の修正方法を完全に具体化することは求めない。一般的知見はこの確認を効率化するために使う。
- PR 作成、共有 integration 更新、Task closure は今回のブランチ作成承認に含まない。
- 2026-11-02 Human レビュー: 2nd分析の方向と既存素材を維持し、限定的に補強する。保守性は文書導線に加え、コード構造・コードフロー・変更時の認知負荷を含む。profile解釈に不可欠な主機能の文書も編集対象。TimingToken/Brandとspan helper群を具体的に再検討する。製品コードの修正は今回の追加レビューに含めない。
- 2026-11-04 Human は2nd分析をアウトプット作成の土台として十分と判断。原則として成果は文書のみ。A/Bでv0.13.0の文書を改善し、コード上の改善機会は将来版のCへ引き継ぐ。Dは独立した活動として当面の議論から外す。
- Aは必要最小限の利用情報とBへの導線。Bは量・構成とも充実させる。A/B/CはHumanとTrunkが構成・内容・進め方を共同で検討し、Trunkは具体案と推奨を積極的に提示する。一括執筆後だけのレビューにしない。
- 文書のみという原則への例外として、影響が限定的な軽微なリファクタリングを検討する。識別子変更、コード移動・module分割統合、実行挙動に影響しない型レベル変更が例。ただし変更の呼称だけで軽微と判定せず、参照範囲・公開面・初期化順序・計測や例外の意味への影響を具体的に確認する。件数目標は設けず、v0.13.0の機能開発再開へ広げない。
- 2026-11-04 Human提案を採用: 最初の編集単位は「主機能の処理過程」だけとする。telemetry文書は主機能文書に依存するが、主機能の説明はtelemetryの知識を前提としない。主機能を単独で理解できる説明を先に整え、その後に観測区間・profileとの対応を説明する。
- Humanは最初の編集単位への着手と3軸を承認。導入の順序は概念的なデータ処理順として説明し、その後にAsyncIterableの実際の進行を説明する。全件を処理してから次工程へ進むという誤解を避けつつ、導入から実行機構の詳細を詰め込まない。
- Humanは主機能の初稿内容を適切と評価し、構成改善として2文書への分割を承認。architectureは目的→概念的処理→構成と責務→設計理由・境界の概要、execution-flowはデータ変換・実行順・pull/buffering・終了と失敗の詳細を担う。概要だけでも全体像を得られるようにし、単なるリンク集にはしない。
- Humanは2文書構成を維持すると判断。固有componentを指す箇所では`GitAdapter`等の正式な識別子をcode表記し、文書間で対応づけられるようにする。概念・一般名称は機械置換せず、architectureでは重要interfaceと実行主体を中心に扱い、個別backend実装の詳細へ広げない。2文書を点検・反映済み。
- リンク表示を点検。本文の読書案内は文書名・主題・節名を通常表記、配置一覧や編集先を示す箇所は実ファイル名・path、実装案内はコード識別子をcode表記する使い分けを維持。architecture本文とdesign READMEの読書案内で混在していたファイル名表示を調整。全repositoryの機械的統一は行わない。
- 2026-11-04 Humanは主機能ドキュメンテーション改善ステップの完了を宣言。次の編集単位として、主機能と計測の対応をBへ説明する作業に進む。A/B/C全体の完成やDへの移行ではない。
- 2026-11-05 Human方針: Bの本文草稿作成・レビューを先行させず、B全体の役割・必要内容・構成を先に整理し対話する。既存草稿は保持する。現行文書の逐次修正だけで構成を決めない。
- HumanはBの読書目的と7つの内容構成、および6文書の配置案に合意。初読は順に学べ、再訪時は目的の箇所へ直接入れる構成を重要方針とする。telemetryの基本概念と設計説明はtelemetry文書体系の役割。

## Current State

HumanはC4/C6/C7の完成差分を受入済み。現在の共同編集単位はC1の[span集約handoff](follow-up-span-aggregation.md)。診断の問い、現行の情報損失、選択肢、維持すべき契約、着手時の判断と検証を整理する。方式採用・開発着手・リリース予定は決めない。

2026-11-18: HumanはC4を今回のリファクタリングへ加える判断を承認。他の仕分けは維持。現在の共同編集単位はC4/C6/C7の実装修正と検証・独立レビュー。C4の将来送りという旧提案は撤回し、以後の保守性handoffはC5/C8/C9を対象とする。

HumanはC候補一覧と軽微修正の仕分けを受入済み。現在は第2段階の[文書単位・共同作業順](c-work-plan.md)を提示する段階。C6/C7の具体的な小修正を最初の編集単位とし、C4はruntime表現も含む判断を将来の保守性handoffへ残す提案。製品コード変更と個別handoff本文作成は未着手。

Humanはtelemetry domain図の修正を含むA/Bの整備完了を宣言し、Cの進め方を承認。現在はC第1段階の[候補一覧](c-candidate-inventory.md)を共同確認する段階。診断3件・保守性6件と、継承する設計判断2件を整理した。採否・優先順位・handoff分割・軽微修正の実施は未決定。以下のA/B編集経緯は過去の記録として保持する。

2026-11-16 Humanはusageを含むA/Bを完了と判断。Cへ進む前の追加要望としてtelemetry視点のdomain designを整備する。telemetry.mdの基本概念後に論理責務と依存方向の図・表を追加し、package/directory配置の正本はdomain-design/runtimeに維持する。追加分の確認後にCへ進む。

2026-11-16 Humanはtelemetry-verification.mdを`213807d`まで確認し完了を承認。B各文書の個別レビューは一巡。現在はAの最小限の利用案内とA/B横断整合・導線の仕上げを行う。usage/READMEの旧説明を整理し、profilingの設定ファイルによる有効化の記述を補正。Cの候補整理・軽微なリファクタリング判断、Dは後続であり、debriefing全体の完了ではない。

2026-11-12 Humanはtelemetry-development.mdを`4330e08`まで確認し完了を承認。現在の共同編集単位はtelemetry-verification.md。既存詳細ケースを保持し、検証目的・層ごとの証拠と限界・具体例・読書経路を補う。移行専用の表現は現行の継続検証として整理。独立レビュー後にHumanへ提示し、A/C/Dや全体完了へはまだ進まない。

2026-11-11 Humanはprofiling.mdを`93cbd7c`まで確認し完了を承認。現在の共同編集単位はtelemetry-development.md。主機能変更（output write/generator）、観測変更（catalog/metadata/owner/composition）、collector/report変更と検証選択を具体的な保守経路として拡充する。仕様は既存instrumentation/runtime/catalogへ参照。草案照合後にHumanレビューへ提示し、verification以降は後続とする。

2026-11-10 Humanはtelemetry-runtime.mdを`b881b9e`まで確認し完了を承認。現在の共同編集単位はprofiling.md。既存の表示仕様を保持し、診断の読書経路、観測の可用性、作業量と単価、3つの診断例（stream/output/plugin、file expansion、traversal）、帰属の限界と比較実験への導線を拡充する。草案の照合・独立レビュー後にHumanへ提示する。development/verificationの拡充、A/C/Dは後続。

Humanはinstrumentationの最終調整`d745165`を確認し、現段階の完了を承認。現在の共同編集単位はtelemetry-runtime.md。入口とinstrumentationは受入済みとして扱い、runtimeの概要→状態→lifecycle→集約とreportの説明を拡充する。既存の詳細契約を保持して見出しを整理し、将来のspan集約案は[既存follow-up素材](follow-up-span-aggregation.md)へ移設。Cの採否や実装計画は未決定。次のHumanレビューはruntime本文であり、B全体の完成ではない。

Humanは用語補正`ff2a313`を含むtelemetry.mdを現段階で完成と判断。後続文書との横断調整の余地は残す。現在の共同編集単位はtelemetry-instrumentation.md。既存の対応表とstream lifetime説明を活かし、初読/参照の経路、commit単位の展開、output writeのowner→recorderの具体例、局所的completionと欠測の意味を補強した。独立レビュー後にHumanレビューへ提示する。runtime以降の本文拡充にはまだ進まない。

1st 分析は Human レビュー済み。[横断レポート](phase1-report.md)と各詳細レポートの事実整理は保持する。
2nd 分析の [統合中間レポート](phase2-report.md)に対するHumanレビューを受け、[保守性・主機能文書](phase2-addendum-maintenance.md)と[型・helper](phase2-addendum-helpers.md)の限定追加調査を完了・統合した。元の3分析は保持し、やり直していない。
[一般的知見と評価軸の検討メモ](instrumentation-principles.md)を短い確認観点として使用し、各論点の根拠・影響・未確認点・次の扱いを説明できたところで調査を区切った。
確認範囲では重大な実装誤りは確定せず。文書の読み方・導線・現在形の整理と、span文脈保持、commit/traversal費用の切り分け、失敗runのprofile利用というC候補を提示している。採否・優先度は提案段階。
追加結果を踏まえ、A/Bには主機能のplanning/pull/buffer/main-worker/checkpointと時間範囲の説明、CにはBrand整合・span lifecycle共有・try/yield境界・owner内composition等の局所的保守性改善を加える。文書整備だけでコード側の負担を解消したとは扱わない。
主機能の文書整備はHuman受入済み（最終調整`72ffd87`）。[architecture概要](../../design/architecture.md)と[execution-flow詳細](../../design/execution-flow.md)をBの土台とする。[Bの役割・構成・配置](b-document-design.md)はHuman合意済み。[telemetry入口](../../design/telemetry.md)は受入済みで、既存の詳細契約はinstrumentation/runtime/developmentへ移設済み。現在の編集対象は[主機能と観測の対応・計装](../../design/telemetry-instrumentation.md)。runtime以降の説明拡充は未実施。製品コード変更なし。
3つの Branch session を実際に起動し、Trunk が変更文書と主要根拠を独立確認して squash 統合した。
製品コード変更、製品テスト再実行、性能測定は行っていない。

| Assignment   | Branch checkpoint                          | Trunk 統合 commit |
| ------------ | ------------------------------------------ | ----------------- |
| capabilities | `a6fa15000994e63b69b4fbeb26f35cbd5a864e0f` | `c7c936c`         |
| architecture | `e1bea8186028dfcb4c909b6da6cf106e1c5b6a96` | `6e4bcfb`         |
| verification | `b81698ae7758237272f6bf11451167ad9c092742` | `34b90c7`         |

初期計画・Assignment の共通 base は `cf9d877`。Branch の Result と report は継続用の一時資料として Trunk に保持し、最終文書整備後に必要性を見直す。
派生 branch/worktree は統合確認と clean 状態確認後に3件とも削除済み。共有 base への統合、PR、release は行っていない。

2nd 分析の共通 base は `4d18468`。Branch checkpoint は diagnosis=`9c115d647ff566283f17f0b11714e52f1857be35`、review=`d5169e3a369d9e8d7ffad820fe57b9c7b8ee662e`、docs=`561b8073d26132f4437c17381059544712035d26`。Trunk統合は順に `677b983`、`7e5d5bf`、`1d85042`。派生branch/worktreeはclean確認後に3件とも削除済み。

追加調査の共通 base は `bb06933`。maintenance=`a52a0bb00f194cca4ddb53daccc8c8bc8ee39d27` → Trunk `15e78f1`、helpers=`89fc9a7540086cfdc81c79f1c088cac5485ccb79` → Trunk `b9ed1d6`。2つのBranchの文書差分と主要コード根拠をTrunkで独立確認しsquash統合。派生branch/worktreeはclean確認後に削除済み。型の小規模実験のみ実施し、製品テスト・性能測定の証拠にはしない。

最初のアウトプット草稿は[独立レビュー](assignment-output-runtime-review.md)済み。Branch `d766eb4f75684f8f81296c8497aa5530a896ea82` → Trunk `e5a075f`。必須修正なし、正常系の説明であることを明記する提案を反映。派生branch/worktreeは統合・clean確認後に削除済み。format:write/check、相対リンク先の存在、diffを確認。製品テスト・性能測定・Mermaid実レンダリングは実施していない。Humanによる構成・説明量のレビューはこれから行う。

2文書分割は`93debd7`で保存。[独立レビュー](assignment-output-split-review.md)のBranch `6c8cb4c46b6607d987923d3c42e614d4a7b987fc` → Trunk `4b7c370`。重要内容の欠落なし。Trunkでも詳細本文の保持、5正本文書の相対リンクとanchor、format:write/checkを確認。派生branch/worktreeは統合・clean確認後に削除済み。製品コード変更なし。

計測対応初稿は`694339e`。[独立レビュー](assignment-output-observation-review.md)のBranch `363ab6f3bddebe3c774d4ea1f0c621716cdc0e76` → Trunk `7420dd8`。counter ownerをpipelineへ明示する補正を反映。format:write/check、リンクとanchor、実装・catalogの代表境界を確認。派生branch/worktreeは統合・clean確認後に削除済み。製品テスト・性能測定・Mermaid実レンダリングは未実施。

B入口初稿は`94f815e`で保存。[独立レビュー](assignment-output-concepts-review.md)で重大な不一致なし。verificationの正本案内とDAG hooksの説明精度を補正。既存契約の移設保持、リンク/anchor、format:write/checkを確認。Branchはread-onlyで変更なし。Humanの入口本文レビュー待ち。製品テスト・性能測定は未実施。

## Open Items

C4/C6/C7のHuman確認待ちは解消済み。C1のhandoffを独立レビュー後にHumanへ提示し、その確認後にC2へ進む。

C4/C6/C7の実装修正`6b98b8d`は[独立レビュー](assignment-small-refactor-review.md)で必須補正なし。現在は完成差分のHuman確認待ち。確認後の共同編集単位はC1のspan集約handoffであり、まだ着手していない。型・runtime契約と計測の意味を維持し、性能改善量は主張しない。

現在の確認対象は[C整備計画](c-work-plan.md)の文書単位と順序。第1段階の候補一覧の確認待ちは解消済み。次の共同作業単位としてC6/C7を提案する。

Cの次の確認対象は[候補の全体像](c-candidate-inventory.md)。不足・重複・目的・軽微修正候補の仕分けを確認後、第2段階で残す単位と扱いを決める。個別handoff草案と実装にはまだ進まない。A/B追加図のHuman確認待ちは解消済み。

2026-11-17 domain図のgrouping補正: [独立レビュー](assignment-telemetry-grouping-review.md)とコード照合を行い、product固有の記録／gitlode共有支援／外部OTel／application runtime・presentationの4区分へ整理。sharedとgenericの違いは既存styleで維持し、groupがpackage・thread・import許可を意味しないことを説明。runtimeからAPI/contractsへの依存とenabled時のSDK/collector構築を区別。最終独立レビューに重大な指摘なし。Human確認待ちでCは引き続き未着手。

2026-11-17 domain図のstyle補正: Human要望に基づきdomain-designの5分類の色と形を適用。contracts=青stadium、SDK/local collection=橙subroutine、owner/recorder/composition=緑rounded、presentation=紫rectangle、generic helper=灰hexagon。新分類は不要と判断。focused dependency図と凡例を揃え、compositionは太線、SDKによるAPI実装は破線へ変更。論理責務の分類とsource配置の違いを説明。今回の限定調整はTrunkで確認し、新規Branchは設けない。

2026-11-16追加domain view: telemetry.mdの基本概念後にTelemetry domainsを追加。論理責務表とMermaid依存図（実線=利用依存、破線=選択/構築）でAPI/SDK/recorders/helpers/contracts/collection/composition/presentationを説明。production側はownerへ集約し、DAG/port境界を補足。runtimeのsource配置節とdesign indexから接続。[独立レビュー](assignment-telemetry-domain-view-review.md)に必須補正なし。configured binding→generic helperの辺を補う任意提案をsource照合して採用。87リンクと書式を確認、Mermaid実レンダリング・製品テストは未実施。追加要望のHuman確認待ちでCは未着手。

2026-11-16 A/B仕上げ草案`dc54805`は[横断レビュー](assignment-output-ab-consistency-review.md)で必須補正なし。runtimeのrequested modeにもCLI/config両経路を明示する任意補正を採用。Trunkは設定解決のORをsource照合し、9文書256リンクと正本文書からのtelemetry/profile参照131件（重複あり）、format:write/checkを確認。usageの最小案内・README/AGENTS導線・有効化説明の補正が今回のHuman確認対象。製品コード変更・テスト・測定なし。確認後はCの候補構成と軽微なリファクタリングの扱いを共同検討し、Dは独立した後続段階とする。

2026-11-12 verification草案`3193163`は[独立レビュー](assignment-output-verification-guide-review.md)で必須補正なし。Trunkでも差分と代表テスト・CIを静的確認し、recorder構成の実検証先execute-run.test.tsへの直接リンクを補う任意提案を採用。既存詳細保証を保持し、30リンク/anchorとformat:write/checkを確認。製品テスト再実行・測定は行っていない。現在はtelemetry-verification.mdのHumanレビュー待ちで、B全体の完成とはしていない。

2026-11-11 development草案`a18271c`は[独立レビュー](assignment-output-development-review.md)で必須補正なし。Trunkでも差分と代表実装を照合し、plugin時に抑制するのはbuilt-inのstream spanでmapping metricsは有効であることを明示する任意補正を採用。39リンク/anchorとformat:write/checkを確認。製品コード変更・製品テスト・測定はなし。現在はtelemetry-development.mdのHumanレビュー待ち。verificationの本文拡充には未着手。

2026-11-11 profiling全体レビュー反映: 読者の利用・解釈・判断への有用性で記述を再点検。色/強調/foreground/heading余白と表示実装への導線、disabled内部処理への導線、内部histogram保持やreport転送の説明を削除。数値の丸めは読み方に必要な範囲へ短縮し、report構築失敗は利用者の判断（profileの可用性と抽出成否の区別）へ書き換え。診断例の重複した注意と検証設計上の補足を整理。診断能力と誤読防止に必要な境界は保持。Humanレビュー継続中。

2026-11-10 profiling入口レビュー反映: ユーザ文書としての入口を明示し、冒頭で用途・不要ならusageへ戻れる導線を説明。SDK/no-op/context managerやreport内部のsnapshot/provenance等は利用者視点の表現とruntime参照へ整理。Scope/attributes/span/counter/histogramは表示の読解に必要なため短く定義。後半の診断例もstream/file expansion/DAGの導入を補い、OTel知識を前提にしない読書経路へ調整。表示の厳密な順序・source設定は既存catalog/runtimeへ参照する。Humanレビュー継続中。

2026-11-10 profiling草案`0a3b6ea`を[独立レビュー](assignment-output-profiling-review.md)。必須補正なし。Trunkで差分と代表実装を照合し、同一package name/version Scopeを共有するplugin registrationの集約を明確化する任意提案を採用。26リンク/anchorとformat:write/checkを確認。製品コード変更・製品テスト・性能測定なし。現在はprofiling.mdのHumanレビュー待ちで、development以降へはまだ進まない。

2026-11-10 runtime節レビュー反映: Availability and diagnosticsをMeasurement availabilityへ改題し、利用可能な計測値を残しながら欠落・不確かさを示す目的→3種の情報の役割→statusとdurationの例→Diagnostic evidenceの順に整理。後続節に分散していたstatusと診断保持契約を集約し、builderのvalidation拒否・例外fallbackの処理はFailure isolationへ移設。既存契約を保持し、本文と図の参照先を更新。Humanのruntimeレビューは継続中。

2026-11-09 runtime構成レビュー反映: overview/lifecycle/集約例を全体説明の3視点として明示し、詳細契約への移行を案内。冒頭の質問表を図の要素→詳細節の対応表へ置き換え、横断的な質問への直接リンクは冒頭に保持。Local collectionをSpan aggregation / Metric collection / Retention limitsに分け、session・report・failure節にもoverviewとの接続を追加。既存の仕様・契約とファイル構成は維持。Humanのruntimeレビュー継続中。

2026-11-09 runtime節レビュー反映: Local profile modeは現行のlocal-only構成、OTel APIとの分離、完全記録と保持制約の違いを説明する。外部exportの排他方針・sampling・先回りした抽象化を設けない判断、およびplugin workload identityの条件付き拡張指針は[既存拡張判断のhandoff](follow-up-extension-decisions.md)へ移設。既存の判断を撤回・未決定化せず、実装計画も追加しない。non-goalsは現在の範囲へ整理。runtime全体のHumanレビューは継続中。

runtime初稿`e3e7726`は[独立レビュー](assignment-output-telemetry-runtime-review.md)で必須補正なし。代表実装と既存詳細契約の整合、関連39リンク/anchor、全体format:write/checkを確認。現在はHumanのruntime本文レビュー待ち。製品コード変更・テスト再実行・測定はなし。

instrumentation全体の仕上げレビュー: 読書経路へ拡充済みSignal selectionを組み込み、重複した前提案内・局所成功の例・catalog説明を整理。主題中心の短い見出し、現在形の記述、owner/recorderの分担を揃えた。概要・具体例・参照契約として役割が異なる重複は保持。durationとprojection countの記述へ時計欠測条件を補い、plugin自作metricとhost所有metricを区別した。代表source/catalogに照合。Trunkによる文書内の限定補正で、新たな製品変更・計測・独立Branchはなし。Human最終確認待ちであり、runtime段階へは未移行。

2026-11-06 catalog節レビュー: Human承認に基づきmetrics.yamlのmigration 21箇所から旧観測との対応履歴を除去。現行に必要な13件のnotesはrecording.notesまたはmetric直下notesへ移設し、旧名称・開発sliceへの言及2件を現在の意味へ言い換えた。既存removed_observationsは別の現行契約として保持。移設時のYAML構造比較で他の定義に変更なしを確認し、catalog契約テスト25件が通過。文書全体のHumanレビューは継続中。

instrumentation初稿`8bf9c0a`の[独立レビュー](assignment-output-instrumentation-review.md)は必須補正なし。任意提案のsink失敗＋時計欠測の例を追加。37リンク/anchorと全体format:write/check、代表実装・catalogを確認済み。Humanによる説明量・構成のレビュー待ち。

入口の用語レビューを反映。main/workerはtelemetryと主機能の区分ではなく実行場所の区分と説明。recorderはOTel型や共通基底型ではなくgitlodeの反復する実装パターンとして入口で定義し、後続4文書の初出から参照する。一般語は通常表記、具体的interface/factoryだけcode表記とする。owner・instrumentation・no-op・Tracer・attributesの初出も補足。product work/operationは通常の説明語として例を示し、用語体系を増設しない。小規模な補正のためTrunkで実装照合・リンク・書式検証を担当し、新たなBranchは設けない。Human再確認待ち。

- instrumentationの説明量・具体例・参照経路をHumanと共同レビューする。その後runtime以降を順に拡充する。配置完了とB全体の完成を区別する。A/Cの共同編集、軽微なリファクタリングの適用判断は後続。
- 旧実行記録の candidate object がローカルにないため、現在の比較後 revision への性能証拠の帰属は未確認。1st 分析には限界を明記済み。
- 既存の span 集約 follow-up、削除した観測の必要性、plugin のローカル表示は補助資料から得た調査候補であり、評価対象の全体ではない。使命への影響と採否は未決定。

## アウトプット段階の進め方案

以下はTrunk提案。Humanの上記方針と、まだ選択可能な構成・編集順を区別する。

2026-11-05更新: 以下の内容一覧・順序はそれまでの案。今後の本文編集は[Bの全体設計案](b-document-design.md)についての対話を先に行い、その合意で具体化する。

1. 最初の編集単位は「主機能の処理過程」。telemetry用語や観測区間を前提とせず、入力から出力まで何が起こり、データがどう変わり、誰が処理を進めるかを図・具体例・コードへの導線で説明する。構成と説明の深さをHumanと一緒に調整する。この説明を整えた後、別の編集単位で計測との対応を結び付ける。
2. 合意した深さでBをまとまりごとに執筆・レビューする。Trunkが構成と横断整合を持ち、Branchは合意した範囲の執筆や独立照合を担当する。細部すべての事前承認は求めず、読者・構成・説明量に関わる選択を対話の論点にする。
3. Bの導線を使ってAを整え、実行方法・基本的制限・詳細への入口を中心に共同レビューする。`profiling.md`にある表示解釈の正本は保持し、Aを薄くすることを理由に必要な契約を削除しない。深い設計・処理対応の説明はBへ置き、同じ仕様の二重記述を避ける。
4. Cは診断能力と保守性の改善候補を、問題・根拠・影響・方向性・未確定事項・着手時の検証としてまとめる。候補のまとめ方と優先度を共同で検討する。全件の実装方法や実施約束は確定しない。
5. 軽微なリファクタリングを実施した場合は、差分に応じた検証を行い、現行文書とCの残件を一致させる。分析対象NEWは固定したまま、例外変更の実施結果を別途記録する。

Bの内容構成案（ファイル分割案ではない）:

- 主機能の処理過程（telemetryの知識を前提としない説明）。
- telemetryの目的・全体像と、既に説明した主機能／観測区間の対応。
- profileから問題を調べる考え方、読み取れることと限界、観測からownerへ戻る例。
- 計装の責務と設計理由、span/metric/context、成功・失敗・完了の境界。
- session、no-op、収集・集約・report・表示までの仕組みと制約。
- 主機能改修・観測追加・collector保守をそれぞれ辿る具体例。
- 検証の考え方と既存テストへの導線。

既存のarchitecture/telemetry/telemetry-verification/profiling等を正本として割り当てる。説明不足があれば節や文書を追加する選択肢も持ち、以前の「小規模な再構成」という提案をBの充実を妨げる上限にはしない。

最初の編集単位の構成案:

- 一回の実行の入力・生成物・全体の流れ。main/workerの役割と準備、終了を含む。
- requested refsから実行planを作り、commitを走査・重複排除・選別する流れ。
- commit/file粒度による分岐、factからrecordへの投影、任意pluginによる拡張、出力。
- 下流の要求で進むpull型処理と、commit単位でまとめて処理する境界。
- 出力完了、checkpoint候補と永続化、失敗時に確定しないもの。

構造図のdomain一覧だけでなく、実行順序・データの変化・制御の進み方を説明する。architectureの概念的な処理を入口とし、execution-flowで実際の動きを説明する。詳細な仕様は既存traversal/plugin/schema等の正本に接続する。全Gitアルゴリズムの再解説には広げない。完了の目安は、telemetry文書を読まずに上記の代表的な処理を辿れること。具体的な章配置・図・例は共同編集で調整する。

軽微なリファクタリング候補の暫定評価:

- recorderのローカル短縮名の改善は最初の適用候補。名前から観測の役割が読める範囲に絞る。
- 同期setup helperのPromiseLike拒否など型だけの補強は候補。既存同期呼出しを維持し、型検査で適用範囲を確認する。
- TimingTokenのBrand統一案はruntime symbol propertyの削除を伴うため、そのまま「型だけ」とは分類できない。型だけに限定する案とruntime表現も整理する案の費用・意味を見て判断し、無理に今回へ含めない。
- span helper共通化、try/yield境界、recorder composition整理は制御フロー・error policy・生成時期に触れるため、現段階ではCに残す提案。module移動と同じ呼称でも自動的に軽微とは判定しない。

## 分析段階で用いた方針

### 1. 評価基準を具体化する

「誰が、何を知り、どの判断・改善に役立てるか」を出発点に、使命と少数の代表的な利用場面を確認する。
主機能への影響、計測・集約の意味、診断結果の解釈可能性、保守性、実行・保守コストなどを検討する。
これは検討項目の案であり、数値閾値や新しい機能要件の承認ではない。

既存 design docs は現行の契約・意図を知る根拠として読む。ただし、現行設計の記述をそのまま理想と定義して達成済みと結論しない。
現行契約、将来の望ましい姿、今回評価する範囲を分け、OTel の一般的能力すべてを gitlode の要件にはしない。

### 調査の深さと終了条件

- 一般原則を短い確認観点として用い、NEW の主要構造と代表例を確認する。理想の span/metric/属性一覧や全経路の期待結果を先に設計しない。
- 大きな方向違い・欠落・明らかな問題の兆候がある箇所は、その判断に必要な範囲だけ追加確認する。一般原則との差だけで問題と決めず、使命への影響と現行設計の理由を確認する。
- 各論点は、現状の説明、問題または懸念の根拠、影響、未確認点、次の扱いを記録できたところで区切る。修正実装・詳細設計・最適解の比較検討までを一体で進めない。
- 深掘りを続けても A/B の説明や C の扱いが変わりそうにない場合は終了する。重大な疑義が未解決の場合は、解消済みとせず、具体的な未確認事項と追加確認の必要性を提示する。
- follow-up は問題・改善機会、根拠、想定影響、改善の方向性（分かる範囲）、着手時に決めることを残せればよい。解決方法が未確定でも記録できる。一般論だけの可能性を大量に列挙しない。
- 文献調査・計測・新規検証基盤を自動的に拡張しない。追加作業が大きくなる場合は、何の判断を変え得るかと費用を示して範囲を見直す。

この終了条件は調査・評価の深さを制御するもの。A/B に必要な正確な現状説明を省略したり、確認していない領域を「問題なし」とする理由にはしない。

### 2. NEW を評価し、必要に応じて補助資料を参照する

基本の記録単位を「使命・利用場面 → 必要な能力・制約 → NEW の仕組みと証拠 → 達成状況・限界・未確認 → 文書化／follow-up 候補」とする。
観測名が存在することと、必要な判断に役立つことを区別する。通常のコードレビューも現在の責務・契約・保守作業を軸に行う。

1st 分析は調査箇所を探すヒントと、特定の設計理由・変更を確認する補助資料として使う。削除項目を自動的に欠陥や復活対象とはしない。
後退の判断には、使命に必要な能力が NEW で不足する根拠と、代替手段・トレードオフの確認を要する。
OLD と NEW の共通の不足、差分に現れない領域、NEW のみから見える課題も対象に含める。
O-N 差分の性質や導入経緯は、現在の設計理由・価値・負担の説明に必要なときに調べる。差分分類そのものを本分析の主構成にはしない。

### 3. 成果物と session を設計する

- A: 公開 CLI 機能としての利用方法と限界を説明する。profile の診断説明は開発者を主対象とし、保存場所が利用者向け文書であることからエンドユーザ向けの機能目標を導かない。
- B: 現在の仕組み・責務・理由を、主機能改修者、計装追加者、収集機構の保守者が必要な情報へ辿れる構成で説明する。
- C: 使命に対する不足・改善機会を、根拠、影響、候補案、未確定事項とともに記録する。OLD の復元リストにはしない。
- D: A/B/C 整備後に検討する。O-N 比較は導入知見の材料になるが、一事例から一般化できる範囲は別途評価する。

A/B は実装済みの現状を説明し、未実装の望ましい姿を現行機能として書かない。必要最小限の設計理由を除き、旧実装の比較説明は最終文書へ持ち込まない。
評価基準の合意後、使命・診断能力・実装と保守性・文書の読者別導線に沿って bounded Assignment を作る。1st 分析の3分担をそのまま引き継ぐことは前提にしない。
Trunk は差分由来の論点だけに偏っていないかを横断確認する。追加調査・計測は具体的な未確認の問いに結びつけ、網羅的な再分析を自動的に開始しない。

## Acceptance

1st 分析: 前後の機能・構造・検証の主要な変化、失われた能力、未確認点を根拠付きで提示し、Human レビュー済み。
2nd 分析は、主要構造と代表経路から大きな方向違い・欠落・明らかな問題を評価し、根拠・影響・未確認点・次の扱い、およびA/B/C整備に必要な素材を提示できたところでHumanレビューへ進む。全経路の無欠陥証明やfollow-up詳細設計は条件にしない。
