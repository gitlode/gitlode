# Assignment: capabilities

## Goal

利用者から見た profile の機能変化。旧/新の CLI、profile 出力、測定項目、plugin API を比較し、維持・追加・削除・意味変更・比較不能を整理する。特に失われた能力をコードと docs の双方で確認する。

## Scope

比較前 `76b124e23fcc069be1278629cf01b62ae1456c7a` と比較後 `90512564d76490088ecc99da7596128df1c45a2c` の固定2点。1st 分析の事実整理に限定する。
base: `work/telemetry-redesign-debriefing`; work: `work/debrief-capabilities`。

## Constraints

[Task](task.md)、[素案](initial-proposal.md)、[協業ルール](../../agents/collaborative-work.md)、AGENTS.md と対象 docs を読む。
telemetry.md、telemetry-verification.md、architecture.md、domain-design.md、profiling.md、contributing/build-test-release.md を必要箇所で参照する。
旧コードは git show/diff で読む。作業ツリーを旧 revision に切り替えない。
変更可能なのはこの Assignment の Result と `report-capabilities.md` のみ。製品コードと正本文書を変更しない。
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

completed — [能力の前後比較](report-capabilities.md)を作成。CLI と plugin API、主要観測の代替、代替のない削除、初期実装の制限を区別した。

### Verification

固定2点の git show/diff と現行コード・catalog・docs を照合。`npm run format:write` と `npm run format:check` は成功。製品のテストと性能計測は実行していない。全観測項目の厳密な対応表ではない。

### Deviations

none.

### Escalations

削除項目の復活、plugin の local admission、文書の改善方針は2nd分析の問いとして残した。採否は未決定。
