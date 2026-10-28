# Assignment: verification

## Goal

検証と関連変更の棚卸し。テスト、catalog、実装と成果物の境界、既存の測定・受入記録を調べる。テストの存在と実行済み証拠を区別する。比較差分中の telemetry と直接関係しない変更も候補として整理し、因果を断定しない。

## Scope

比較前 `76b124e23fcc069be1278629cf01b62ae1456c7a` と比較後 `90512564d76490088ecc99da7596128df1c45a2c` の固定2点。1st 分析の事実整理に限定する。
base: `work/telemetry-redesign-debriefing`; work: `work/debrief-verification`。

## Constraints

[Task](task.md)、[素案](initial-proposal.md)、[協業ルール](../../agents/collaborative-work.md)、AGENTS.md と対象 docs を読む。
telemetry.md、telemetry-verification.md、architecture.md、domain-design.md、profiling.md、contributing/build-test-release.md を必要箇所で参照する。
旧コードは git show/diff で読む。作業ツリーを旧 revision に切り替えない。
変更可能なのはこの Assignment の Result と `report-verification.md` のみ。製品コードと正本文書を変更しない。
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

completed: [1st 分析レポート](report-verification.md)に検証の前後差分、実行・受入記録の範囲、関連変更の候補、未確認点を整理した。製品コードは変更していない。

### Verification

固定 revision の git show/diff と source/docs の静的確認を実施。変更した文書を oxfmt で整形・check し、git diff --check を確認。製品テスト、build、CI、性能計測は再実行していない。root の format:write/check 成功は Trunk から共有された準備段階の結果。

### Deviations

none. 歴史的候補の Git object がローカルに存在しないことは Trunk の確認結果として明記し、記録された性能値を現在の HEAD の実測に読み替えていない。

### Escalations

2nd 分析で扱う問いとして、凍結 baseline と実行記録の provenance、検証の保守負担、限定性能証拠の解釈、移行用文言の文書整理を提示。採否は未決定。
