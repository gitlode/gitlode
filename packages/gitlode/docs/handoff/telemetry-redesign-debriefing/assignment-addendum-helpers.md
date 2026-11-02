# 2nd 分析の追加レビュー: helpers

## Goal / Scope

具体的コードレビュー補足: TimingTokenと既存Brand<T,Name>の整合、withAsyncSpan/withGitAsyncSpan/withSetupAsyncSpanの共通化余地を精査する。型だけのbrandとruntime symbol/identity、error/status policy、attribute/context/end/例外identityを確認。現行の違いが必要であることと現行コード配置・重複が最善であることを混同しない。共通化可能範囲・維持すべき意味・影響・検証項目を説明し、実装しない。近傍の計装コードの読みやすさ・重複も選択的に見るが全面監査しない。

製品対象 NEW: `90512564d76490088ecc99da7596128df1c45a2c`。
base `work/telemetry-redesign-debriefing`; work `work/debrief-addendum-helpers`。
書込み可能: この Assignment の Result と `phase2-addendum-helpers.md` のみ。

## Constraints / Authority

Task、instrumentation-principles.md、既存phase2各report、AGENTS.md、対象design docsを読む。
ユーザーの2026-11-02レビューへの限定追加であり、2nd分析のやり直しではない。
既存の良い素材を保持し、保守性と具体的指摘を補強する。一般原則や美しい構成図だけで認知負荷が低いと結論しない。
大きな方向違い・欠落・明らかな問題と費用対効果を重視。問題・根拠・影響・次の扱いが説明できれば区切る。
製品コード・正本文書は編集しない。follow-upの実装、全面的設計、性能計測、依存インストールは行わない。

## Completion

日本語で具体的なpath/symbol、確認事実と評価、未確認点、既存reportに対する補足・修正点、A/B/Cへの反映案を報告する。
コード改善候補を文書追加だけで解消したことにしない。追加の懸念は少数の根拠あるものに限定する。
文書を整形・diff検査し assigned branchへcommit、SHAをTrunkへ返す。

## Result

### Outcome

completed: [追加レビュー](phase2-addendum-helpers.md)でBrand統一、error-policy注入によるlifecycle共有、同期setupの型ガード差、近傍recorderの可読性改善を具体化した。既存レビューを正しさの代表確認として維持し、保守性の結論を補強した。

### Verification

NEWの関連source・契約・テストを静的照合。Brandとopaque stateの小規模tsc実験はexit 0、一時ファイル削除済み。format:write / format:check / diff --checkを実施。製品テスト・性能計測は未実施。

### Deviations

none.

### Escalations

改善候補の採否と実装順序はTrunk/Humanへ。新helper APIの詳細形状・policy共通配置は着手時に確定する。
