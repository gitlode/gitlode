# Telemetry redesign debriefing

## Current state

**[継承判断 J1 / J2](follow-up-extension-decisions.md) と[後続開発の入口](README.md)は独立レビュー反映済み。Human の確認待ち。**
J1 は同一 run での local profile と外部 export の排他が既決。J2 は同じ plugin package 内で用途別の比較が
必要になった場合の指針。どちらも実装予定は未定。

草案 `4cc1d8c` の独立レビューで、計画書を経ずに調査目的から 5 文書の 8 項目へ進めることを確認した。
`--quiet` と収集の関係を明確にし、同じ scope の計測値がまとまる例を補った。
開発 build と関連 10 ファイルの 253 テストが通過。外部送信や用途別の計測は実装・検証の対象外。

## Objective and scope

gitlode の開発者が主機能の性能上の問題を発見し、改善を判断できるかという観点で
profile / telemetry を評価する。処理の構造に沿った事前の計装でどこまで問題の所在を絞れるかを重視する。
現行の利用方法と設計を説明し、将来の改善に役立つ知見を引き継ぐ。

- 評価対象（NEW）は `90512564d76490088ecc99da7596128df1c45a2c`。
  比較元（OLD）は `gitlode@0.12.0` の `76b124e23fcc069be1278629cf01b62ae1456c7a`。前後差分は調査の補助に使う。
- [Human の当初の素案](initial-proposal.md)は目的を振り返るために残す。進行と合意事項は本書を参照する。
- Trunk の作業ブランチは `work/telemetry-redesign-debriefing`、統合先は `integration/v0.13.0`。
  [共同作業の規約](../../agents/collaborative-work.md#pull-requests-and-branch-integration)に従い、PR 作成には別途 Human の明示承認を得る。
  PR の承認・マージと Task の完了判断は Human が行う。

## Decisions and evidence

### 分析の結論

1st 分析の事実整理と、保守性の追加調査を含む 2nd 分析を Human が確認済み。
主要構造と代表経路の静的確認では、使命との大きなずれや直ちに修正を要する重大な実装誤りは確定しなかった。
作業量と時間を調べる手掛かりはあるが、条件別の時間の把握、走査費用の内訳、失敗時の利用に制約が残る。
全経路の監査や新規の性能測定は行っていない。[旧計測記録](../opentelemetry-v013-convergence.md)の対象
`d6dc7e0` と NEW の同一性は未確認で、NEW の性能を示す証拠には使わない。

### 成果物と受入範囲

- **A / B は domain 図を含めて Human 受入済み。** [使い方](../../usage.md)・[profile の読み方](../../profiling.md)と、
  [主機能の処理過程](../../design/execution-flow.md)・[telemetry 文書体系](../../design/README.md#telemetry-reading-and-change-routes)を整備した。
  独立レビュー、代表実装と catalog の照合、リンク・書式の確認を実施。metrics catalog の移行履歴整理時に
  契約テスト 25 件が通過。Mermaid の実レンダリングは未実施。
- **軽微な修正 3 件は独立レビューを経て Human 受入済み。**
  `6b98b8d` で例外的に実装まで行った。C4 は `TimingToken` の Brand 統一と実行時の symbol property 削除、
  C6 は同期 setup helper で PromiseLike を返す callback を型で拒否する変更、C7 は 3 つの recorder 内の命名・宣言整理。
  `6340d52` に記録した開発・リリース build、関連 99 テスト、型の許可・拒否ケース、lint、書式、
  配布物の metadata とインストール後の動作確認は通過。性能改善量は未測定。
- **C の仕分けと[共同作業順](c-work-plan.md)は合意済み。** [C1 の span 集約](follow-up-span-aggregation.md)は
  `5e3aea8` まで Human 受入済み（2026-12-17 の再開時に確認）。
  独立レビュー後に観測名を訂正し、条件付き属性が正当に省略される場合と収集による損失を区別した。
  受入対象は将来の検討に使う文書で、実装の採否・方式・優先順位・リリース時期は未決定。
  以降も[着手時に再検討できる handoff](c-work-plan.md#handoff-review)を作る。
- **一時資料整理（Step 1、`8951a6a`）と [C2 の commit 読み出しと走査](follow-up-commit-traversal-cost.md)
  （`2774a86`）は 2026-12-18 に Human 受入済み。** [診断分析 D3](phase2-diagnosis.md#d3-commit-reads-and-traversal)
  をもとに既存の profile で判断できる範囲を明示し、追加計装の要否・方式は未決定とした。
  独立レビューを反映し、開発 build と関連 67 テストが通過。Git CLI の記録点の差は模擬応答でも確認した。
- **[C3　失敗した run の profile](follow-up-failed-run-profiles.md)（`ae70656`）は 2026-12-18 に Human 受入済み。**
  [分析 R5](phase2-review.md#r5-failed-runs)をもとに主処理の完了と計測結果の可用性を区別した。
  独立レビューを反映し、開発 build と関連 257 テストが通過。[実 worker と非対話 CLI での確認](follow-up-failed-run-profiles.md#a-small-reproduction)
  で失敗時の report と表示を照合した。表示や保存の要否・方法は未決定。
- **[保守性の handoff](follow-up-telemetry-maintenance.md)（C5 / C8 / C9、`385bcd5`）は 2026-12-23 に Human 受入済み。**
  [分析 H2](phase2-addendum-helpers.md#h2-span-lifecycle) と [M1 / M2](phase2-addendum-maintenance.md)
  をもとに span helper、mapping と `yield`、worker 内の構築を個別に検討できるようにした。実装修正の要否は未決定。
  独立レビューを反映し、開発 build と関連 212 テストが通過。例外イベント、mapping の完了通知と計測値、
  plugin の登録数や初期化失敗による構築経路の違いを小規模な例で確認した。保守工数や性能は未測定。
- **D は保留。** 他プロジェクトへの OTel 導入知見は独立した後続活動として扱う。

## Open items

1. 継承判断と入口の Human 確認後に [C 全体の横断確認](c-work-plan.md#final-review)へ進む。
2. C2 の照合で判明した [metric catalog](../../design/telemetry-catalog/metrics.yaml) と実装の差は、文書受入と分けて扱いを決める。
   [Git CLI](follow-up-commit-traversal-cost.md#git-cli-uses-a-different-path) は commit read が加算されず、
   parse 失敗時にも yield が加算される。[isomorphic-git](../../../../git-adapters/src/git-impl/isomorphic-git-adapter.ts)
   は lookup を `cache.get` の後に記録する。catalog では照会の直前を指定している。通常の件数に差はない。
3. 横断確認では [Git adapter の診断例](../../design/git-adapters.md#profiling-and-troubleshooting)と
   [走査内部の説明](../../design/commit-traversal-internals.md#instrumentation-and-tests)に残る旧観測名も点検する。
4. [最終整理（Step 2）](c-work-plan.md#final-review)と検証を終え、残る懸念とともに Human に完了判断を求める。
