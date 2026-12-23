# Telemetry redesign debriefing

## Current state

**最終整理（Step 2）は独立レビュー反映済み。Human による最終差分の確認と debriefing の完了判断待ち。**
2026-12-23 に [後続開発の入口](README.md)と [J1 / J2](follow-up-extension-decisions.md)（`ff1ba35`）が受け入れられ、
A / B / C の個別確認が完了した。Step 2 では文書だけを変更した。

- 草案 `6758e51` の独立レビューを受け、[DAG の検証範囲](../../design/telemetry-instrumentation.md#dag-traversal)を明確にした。
  [Git CLI の模擬応答](follow-up-commit-traversal-cost.md#git-cli-uses-a-different-path)と小規模な DAG で、
  記録点と終了時の値を照合した。計測の差は未修正。
- `ff1ba35` で Windows / Volta の事前確認、開発 build と全 86 ファイルのテスト 1,157 件が通過。
  最終差分、リンク・見出し、書式を確認した。Mermaid の実レンダリングとリリース検証は今回行っていない。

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

- 分析と追加調査は Human 確認済み。代表経路では作業量や処理時間から調査先を絞れる一方、
  条件別の時間、走査費用の内訳、失敗時の利用に制約がある。全経路の監査や性能測定は行っていない。
  [旧計測](../opentelemetry-v013-convergence.md)の対象 `d6dc7e0` と NEW の同一性は未確認。
- **A / B**　[利用方法](../../usage.md#profiling)、[profile の読み方](../../profiling.md)、
  [主機能の処理過程](../../design/execution-flow.md)、[telemetry 文書体系](../../design/README.md#telemetry-reading-and-change-routes)
  は domain 図を含めて受入済み。Step 2 では [Git adapter](../../design/git-adapters.md#profiling-and-troubleshooting) と
  [走査内部](../../design/commit-traversal-internals.md#instrumentation-and-tests)の旧観測名を訂正し、
  span と metric、テスト内の集計と実際の profile を区別した。
- **C**　[診断 3 件](README.md#diagnose-a-run)（C1 / C2 / C3）、[保守性 3 件](README.md#maintain-the-instrumentation)
  （C5 / C8 / C9）、[継承判断](README.md#check-earlier-decisions)（J1 / J2）を 5 文書に整理した。
  J1 の排他条件は既決。J2 は条件付き指針。今後の改修の要否・方式・順序・リリース時期は未決定。
  C1 の根拠と収集処理変更時の注意点を残し、中間分析と管理資料を整理した。
- **実装済み**　C4（`TimingToken` の Brand と実行時表現）、C6（同期 setup の型制約）、C7（recorder 内の整理）は
  `6b98b8d` で対応し、独立レビューと検証（`6340d52`）を経て受入済み。
- **別作業への引き継ぎ**　C2 で確認した [Git CLI の read / yield と isomorphic-git の lookup](follow-up-commit-traversal-cost.md#checking-existing-observations)
  は別の開発作業に引き継ぐことを Human が決定。v0.13.0 のリリース判断前に扱いを確認する。修正時期は未定。
- **対象外**　任意の plugin metric のローカル表示、percentile、実行全体の資源計測は具体的な需要が出た時点で再検討する。
  D（他プロジェクトへの OTel 導入知見）は独立した活動として保留。

## Open items

1. 横断確認で見つけた[追加の確認事項](follow-up-commit-traversal-cost.md#related-recording-questions)は、
   除外集合の構築中断時の件数、DAG 属性の適用条件、Git バージョンの表現。上記の別作業で併せて照合することを提案する。
2. Human が最終差分と残る懸念を確認し、debriefing の完了を判断する。
