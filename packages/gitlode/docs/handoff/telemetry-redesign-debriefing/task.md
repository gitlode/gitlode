# Telemetry redesign debriefing

## Current state

**次の執筆単位は C2（commit 読み出しと走査の費用）。**
2026-12-17 の再開時に、独立レビューを反映した C1（`5e3aea8`）の受入を Human に確認した。

現在の確認対象は C2 着手前の一時資料整理（Step 1）。整理結果を Human と確認してから、
[共同作業計画](c-work-plan.md)に沿って C2 の草案へ進む。
最初に[候補一覧](c-candidate-inventory.md)と[診断分析 D3](phase2-diagnosis.md#d3-commit-reads-and-traversal)を読む。
C2 の草案は未着手。今回の対象は将来の検討に向けた文書整備で、追加計装や性能測定は含めない。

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
- **C の仕分けと共同作業順は合意済み。** [C1 の span 集約](follow-up-span-aggregation.md)では、
  独立レビュー後に観測名を訂正し、条件付き属性が正当に省略される場合と収集による損失を区別した。
  受入対象は将来の検討に使う文書で、実装の採否・方式・優先順位・リリース時期は未決定。
  C2 以降も[着手時に再検討できる handoff](c-work-plan.md#handoff-review)を作る。
- **D は保留。** 他プロジェクトへの OTel 導入知見は独立した後続活動として扱う。

## Open items

1. C2、C3、保守性（C5 / C8 / C9）の順に handoff を整え、継承判断 J1 / J2 と入口を点検する。
2. A/B/C の横断確認で [profile の帰属例](../../profiling.md#limits-of-attribution)の観測名を
   [span catalog](../../design/telemetry-catalog/spans.yaml)どおり `gitlode.git.resolve_ref` に揃える。
3. [最終整理（Step 2）](c-work-plan.md#final-review)と検証を終え、残る懸念とともに Human に完了判断を求める。
