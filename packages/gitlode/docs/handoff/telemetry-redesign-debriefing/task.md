# Telemetry redesign debriefing

## Objective

OTel 導入で得られた価値・負担、profile の機能変化、変更の性質、改善候補を根拠に基づいて整理する。開発者が現在の設計を理解できる文書を重視する。

## Scope

- 比較前: `gitlode@0.12.0` (`76b124e23fcc069be1278629cf01b62ae1456c7a`)
- 比較後: `90512564d76490088ecc99da7596128df1c45a2c`
- [Human の素案](initial-proposal.md)を出発点とする。過去の debriefing の失敗分析は行わない。
- 1st 分析は事実整理。実装修正、深い評価、性能の新規計測はこの段階に含めない。

## Decisions

- Human が Trunk base `integration/v0.13.0` と work `work/telemetry-redesign-debriefing` の新規作成を承認済み。
- Branch は Trunk work の committed packet から派生し、分離 worktree で実行する。
- 1st 分析 → Human レビューと計画具体化 → 2nd 分析 → Human レビュー → A/B/C 文書整備 → D の要否検討。
- A は usage/profiling、B は `docs/design/`、C は `docs/handoff/`。現在の正本配置を優先する。
- D（他プロジェクトへの応用知見）は A/B/C の後で検討する。
- PR 作成、共有 integration 更新、Task closure は今回のブランチ作成承認に含まない。

## Current State

1st 分析の準備中。比較 revision の存在と開始時 clean worktree を確認済み。
初期棚卸しでは218ファイルに差分があり、telemetry 以外の変更も含まれる。
Trunk が3つの Assignment をレビュー・統合し、1st 分析レポートを Human に提示する。

## Open Items

- 1st 分析結果に基づいて2nd 分析の問いと完了条件を Human と確定する。
- Branch の成果は独立確認後に受け入れる。報告だけで統合済みとしない。
- Branch worktree/branch は統合後に削除、未統合成果がある場合は理由を明記して保持する。

## Acceptance

1st 分析: 前後の機能・構造・検証の主要な変化、失われた能力、未確認点を根拠付きで提示できる。
最終完了条件は2nd 分析の計画具体化時に合意する。
