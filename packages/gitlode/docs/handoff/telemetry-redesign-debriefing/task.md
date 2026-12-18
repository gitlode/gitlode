# Telemetry redesign debriefing

## Current state

**[C2　commit 読み出しと走査の費用](follow-up-commit-traversal-cost.md)は独立レビュー反映済み。Human の確認待ち。**
2026-12-18 に Human が一時資料整理（Step 1、`8951a6a`）を受け入れた。
今回の確認対象は、[診断分析 D3](phase2-diagnosis.md#d3-commit-reads-and-traversal)を踏まえ、
既存の profile で判断できる範囲と、判断がつかないときの調査方法を示した文書。
追加計装の要否・方式は着手時に再検討する。

草案 `c12ec07` の独立レビューを実装・テストと照合し、複数の walk にまたがる集約の制約と
Git CLI のテストが 1 件取得後に走査を閉じる点を明記した。開発 build と関連 5 ファイルの
67 テストが通過。別途、Git CLI の記録点の差を模擬応答で確認した。性能測定は行っていない。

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
  C2 以降も[着手時に再検討できる handoff](c-work-plan.md#handoff-review)を作る。
- **D は保留。** 他プロジェクトへの OTel 導入知見は独立した後続活動として扱う。

## Open items

1. C2 の Human 確認後に C3、保守性（C5 / C8 / C9）の順に handoff を整え、継承判断 J1 / J2 と入口を点検する。
2. C2 の照合で判明した [metric catalog](../../design/telemetry-catalog/metrics.yaml) と実装の差は、文書受入と分けて扱いを決める。
   [Git CLI](follow-up-commit-traversal-cost.md#git-cli-uses-a-different-path) は commit read が加算されず、
   parse 失敗時にも yield が加算される。[isomorphic-git](../../../../git-adapters/src/git-impl/isomorphic-git-adapter.ts)
   は lookup を `cache.get` の後に記録する。catalog では照会の直前を指定している。通常の件数に差はない。
3. 横断確認では [Git adapter の診断例](../../design/git-adapters.md#profiling-and-troubleshooting)と
   [走査内部の説明](../../design/commit-traversal-internals.md#instrumentation-and-tests)に残る旧観測名も点検する。
4. [最終整理（Step 2）](c-work-plan.md#final-review)と検証を終え、残る懸念とともに Human に完了判断を求める。
