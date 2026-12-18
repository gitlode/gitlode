# C の候補と根拠

[Task](task.md) の評価対象 NEW（`9051256`）で確認した改善機会と、後続の検討に使う分析の索引。
ID は参照用。文書のまとめ方とレビュー方法は[共同作業計画](c-work-plan.md)を参照する。

## 診断能力

| 候補と根拠                                                      | 分析で確認した制約                                                                                                                | 将来の判断材料                                                                                               |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| [C1　span の文脈と時間](follow-up-span-aggregation.md)          | 同じ scope と span 名で集約すると、属性同士や属性と時間の対応、呼び出し元との関係が失われる。                                     | どの条件や用途を区別したいか。既存の metric で足りるか。追加の保持に伴う費用、秘匿性、損失表示をどう扱うか。 |
| [C2　commit 読み出しと走査](follow-up-commit-traversal-cost.md) | isomorphic-git の読み出し回数や cache hit は分かる。stream 時間には下流待機が含まれ、読み出し単価や走査自体の費用を分離できない。 | どんな事例で改善判断が変わるか。既存データ、外部 profiler、範囲を絞った追加計測をどう使い分けるか。          |
| [C3　失敗した run の profile](follow-up-failed-run-profiles.md) | 失敗した run でも worker が report を返せる場合がある。CLI は現行仕様に従って成功時だけ profile を表示する。                      | どの失敗に表示や保存が役立つか。元のエラーと終了コードを保ち、quiet や計測結果の欠落をどう扱うか。           |

## 保守性

| 候補と根拠                                                                        | 読解・変更時の負担                                                                                                  | 方向性と確認点                                                                                           |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| [C5　span helper](follow-up-telemetry-maintenance.md#c5-span-helpers)             | Git、setup、foundation に開始・context・終了処理が重複し、例外の記録方針は一部異なる。                              | 共通処理と方針を分ける余地を検討する。単純置換による記録の変化や foundation への Git 依存を避ける。      |
| [C8　mapping と `yield`](follow-up-telemetry-maintenance.md#c8-mapping-and-yield) | 成功を記録した後の `yield` も同じ `try` にあり、例外時の挙動を理解するには token の二重完了抑止まで追う必要がある。 | 処理の境界を局所的に分けると読みやすくなるか。計時区間、成功記録、例外、後処理を確認する。               |
| [C9　worker 内の構築](follow-up-telemetry-maintenance.md#c9-worker-composition)   | 主機能の組み立てと recorder の選択が混在し、plugin 有無の両経路で構築方針を揃える必要がある。                       | owner 内での整理が引数や依存の増加に見合うか。無効時の SDK 分離、生成時期、stream の記録主体を確認する。 |

C4 / C6 / C7 は[実装修正と検証を完了](task.md#decisions-and-evidence)した。特に C5 では、同期 setup helper の型制約を再び課題に含めない。

## 継承判断と対象外の扱い

- [J1　外部 export](follow-up-extension-decisions.md#external-export)では、local profile との排他は既決。
  exporter や設定、sampling、終了処理の具体設計は、実際に開発する際に決める。
- [J2　plugin の workload 識別](follow-up-extension-decisions.md#plugin-workload-identity)では、
  package 内の用途を区別する実需が生じた場合に別の分類軸を検討する。現時点では条件付きの指針。
- 任意の plugin metric のローカル表示、percentile、実行全体の資源計測は、必要性を示す具体例が出たときに再検討する。
  [保持上限の解釈](phase2-review.md#r4-retention)と[collector の保守負担](phase2-addendum-maintenance.md#m3-collection)は、
  関連箇所を変更する際の注意点として扱う。
