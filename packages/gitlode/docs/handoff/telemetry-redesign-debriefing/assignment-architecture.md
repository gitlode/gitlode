# Assignment: architecture

## Goal

実装構造と責務の変化。独自 instrumentation から OTel API/SDK、worker runtime、recorder、collector、report、各 domain の計装への移行を整理する。SDK/API/アプリ固有責務の所在を示し、変更の性質を判断するための事実を集める。

## Scope

比較前 `76b124e23fcc069be1278629cf01b62ae1456c7a` と比較後 `90512564d76490088ecc99da7596128df1c45a2c` の固定2点。1st 分析の事実整理に限定する。
base: `work/telemetry-redesign-debriefing`; work: `work/debrief-architecture`。

## Constraints

[Task](task.md)、[素案](initial-proposal.md)、[協業ルール](../../agents/collaborative-work.md)、AGENTS.md と対象 docs を読む。
telemetry.md、telemetry-verification.md、architecture.md、domain-design.md、profiling.md、contributing/build-test-release.md を必要箇所で参照する。
旧コードは git show/diff で読む。作業ツリーを旧 revision に切り替えない。
変更可能なのはこの Assignment の Result と `report-architecture.md` のみ。製品コードと正本文書を変更しない。
過去の失敗した debriefing の分析は対象外。性能の再計測、依存インストール、ネット検索は不要。

## Authority

事実の整理、未確認点の提示まで。設計判断、follow-up の採否、Task の承認・完了は Trunk/Human に戻す。

## Completion

日本語の report に前後比較表、主要な知見、根拠（revision:path と symbol/行）、未確認点、2nd 分析で検討すべき問いを記載する。
全差分を OTel に必須とみなさない。コード・docs・テストの記述・実行証拠・推論を区別する。
利用可能な確認コマンド: git show, git diff, rg, Get-Content。
文書を整形し diff --check を確認して assigned work branch に成果と Result を commit する。Trunk に SHA と検証・逸脱・残課題を返す。

## Result

### Outcome

completed: [構造の1st分析](report-architecture.md)に旧/新の責務比較、現在の構造図、固定 revision と symbol による証拠索引、2nd分析への問いを記録した。

### Verification

固定2点の git show / git diff、関連コード・docs の静的確認。format:write、format:check、git diff --check を実施。製品テスト・性能計測は未実施（文書のみの Assignment）。

### Deviations

none.

### Escalations

OTel 採用とアプリ固有方針（report v2、diagnostics、bounded retention）の価値・必然性の判断は2nd分析へ残した。成果の受入・統合は Trunk が行う。
