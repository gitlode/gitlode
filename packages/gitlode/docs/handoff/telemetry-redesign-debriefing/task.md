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

1st 分析が完了し、[横断レポート](phase1-report.md)を Human レビューに提示する段階。
3つの Branch session を実際に起動し、Trunk が変更文書と主要根拠を独立確認して squash 統合した。
製品コード変更、製品テスト再実行、性能測定は行っていない。

| Assignment   | Branch checkpoint                          | Trunk 統合 commit |
| ------------ | ------------------------------------------ | ----------------- |
| capabilities | `a6fa15000994e63b69b4fbeb26f35cbd5a864e0f` | `c7c936c`         |
| architecture | `e1bea8186028dfcb4c909b6da6cf106e1c5b6a96` | `6e4bcfb`         |
| verification | `b81698ae7758237272f6bf11451167ad9c092742` | `34b90c7`         |

初期計画・Assignment の共通 base は `cf9d877`。Branch の Result と report は継続用の一時資料として Trunk に保持し、最終文書整備後に必要性を見直す。
派生 branch/worktree は統合確認と clean 状態確認後に3件とも削除済み。共有 base への統合、PR、release は行っていない。

## Open Items

- 1st 分析結果に基づいて2nd 分析の問いと完了条件を Human と確定する。
- 旧実行記録の candidate object がローカルにないため、現在の比較後 revision への性能証拠の帰属は未確認。1st 分析には限界を明記済み。
- 既存の span 集約 follow-up、削除した観測の必要性、plugin のローカル表示、文書の読者別導線を2nd 分析の候補として扱う。採否は未決定。

## Acceptance

1st 分析: 前後の機能・構造・検証の主要な変化、失われた能力、未確認点を根拠付きで提示できる。
最終完了条件は2nd 分析の計画具体化時に合意する。
