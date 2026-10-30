# 2nd 分析 Assignment: docs

## Goal / Scope

NEWのA/B文書を開発者の読み方から評価。主機能の軽微改修、観測追加、collector保守の3つの入口で理解に必要な情報と既存説明の不足を確認。具体的な章構成・図・短いコード例の候補を、既存正本へ統合する案として示す。現在の設計を説明する素材と根拠を含める。migration由来の文言やfollow-upの保存先も整理。正本文書自体は今回変更しない。

対象製品 revision: `90512564d76490088ecc99da7596128df1c45a2c` (NEW)。
base: `work/telemetry-redesign-debriefing`; work: `work/debrief2-docs`。
変更可能: この Assignment の Result と `phase2-docs.md` のみ。

## Constraints / Authority

[Task](task.md) と [一般原則メモ](instrumentation-principles.md)、AGENTS.md、協業ルールを読む。
telemetry.md、telemetry-verification.md、architecture.md、domain-design.md、profiling.md、contributing/build-test-release.md の対象部分を参照する。
使命は開発者によるコード改善。一般原則は大きな方向違い・欠落・明らかな問題を見つけるために用いる。
理想の完全設計、全項目監査、広範な性能計測、依存インストール、新規検証基盤の構築は行わない。
1st 分析は補助資料。OLDを評価基準にせず、現行設計も無条件に理想としない。
重大な疑義は未確認のまま合格扱いしない。解決案の詳細設計はfollow-up着手時に残す。

## Completion

日本語で、要約、確認した代表経路、評価と根拠（NEWのpath:symbol/行）、制約、follow-up候補、A/B文書の素材を記載する。
既存の方針・確認事実・推論・未確認を区別し、各懸念の影響と次の扱いを明示する。
各論点の根拠・影響・未確定点・扱いが説明できれば調査を区切る。網羅性は主張しない。
文書整形・diff --checkを確認し、assigned branchでcommit。TrunkへSHAと要点を返す。
最終設計判断・follow-up採否・成果受入はTrunk/Humanに戻す。

## Result

### Outcome

completed: [文書導線の分析と A/B 素材](phase2-docs.md)を作成。3つの開発作業の代表経路、既存正本の小規模な再構成、概要図・短い owner 例・診断解釈の文章案、migration 文言と follow-up の整理候補を提示した。

### Verification

NEW の docs/source/tests を静的に確認。変更2文書を oxfmt write/check と git diff --check で確認。製品コード・正本文書を変更せず、テスト・性能計測・読解テストは実施していない。

### Deviations

none. OLD 比較を評価基準にせず、代表経路で具体的な文書素材を得たところで調査を区切った。

### Escalations

構成・文言・C への移動は提案であり未採用。診断能力とコードレビューの成果と統合した後、Human レビューを経て A/B/C 整備へ進む。
