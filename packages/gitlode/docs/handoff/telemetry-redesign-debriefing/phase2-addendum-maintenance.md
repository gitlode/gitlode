# 2nd 分析の根拠　コードフローの保守性

NEW `90512564d76490088ecc99da7596128df1c45a2c` の代表経路について、変更の影響を理解する際に
どこまで別の処理を追う必要があるかを静的に調べた。[候補一覧](c-candidate-inventory.md)の C8 / C9 の根拠と
collector 変更時の注意点を残す。リンクは現在の checkout への入口。読解負担は実測していない。

## M1 Projection

[`BuiltInFactProjector.projectRecords`](../../../src/extraction/built-in-fact-projector.ts) は
commit と file change のいずれも mapping、成功記録、`yield` を同じ `try` の中で行う。
mapping が成功した後に consumer が generator に `throw()` を送ると、`yield` のある `try` の
`catch` で再び完了を記録しようとする。通常の consumer 側の例外がすべてこの経路を通るわけではない。

[recorder](../../../src/extraction/telemetry/built-in-fact-projector-metric-recorder.ts) と
[計時の仕組み](phase2-review.md#r3-completion-and-timing)まで追うと、最初の完了だけを採用するため
成功の二重記録や反転を防いでいることが分かる。確認した範囲で抽出結果の破損は見つかっていない。

C8 の検討材料は、mapping の結果を確定する区間と `yield` を局所的に分けると例外の意味が読みやすくなるか。
下流待機を計時に含めず、元の例外、成功記録、iteration の後処理を保つ必要がある。
generator への `throw()` / `return()` や recorder 自体の異常をどこまで検証するかは着手時に確認する。

## M2 Worker composition

[`executeWorkerRunRequest`](../../../src/execution/execute-run.ts) の `applicationWork` は
adapter、projector、plugin、出力先を組み立てる途中で各 recorder を選び、
`observeTelemetryComposition` に渡す。観測を追加するときは有効時と no-op の経路、scope、計時、検証用 observer を追う。

特に built-in projection の recorder は plugin の有無で分かれた両経路で同じ選択をする。
plugin 利用時は base projector に `instrumentStream=false` を渡して stream span の記録を外側に任せる一方、
mapping の metric は引き続き記録する。この違いを残す必要がある。

C9 では execution 内で recorder の構築方針をまとめ、stream の記録主体を選ぶ処理と分けて読めるかが検討材料になる。
無効時に SDK を読み込まないこと、生成時期、[構成の検証](../../../test/execution/execute-run.test.ts)を維持し、
引数や依存が増えて追いにくくなるなら現状維持も選べる。

## M3 Collection

[`convertLocalMetrics`](../../../src/execution/telemetry/local-metric-reader.ts) は採用・検証・保持の途中で
`safeTarget` を observation から point に更新し、例外が起きた段階に応じて診断対象を特定する。
[report builder](../../../src/execution/telemetry/profile-report-builder.ts) も iterator の失敗と個別の不正値、
損失件数が分かる場合と不明な場合を区別する。

検証処理の移動で、どの有効値が残るか、何件の損失をどこまで特定できるかが変わり得る。
誤った損失判定や status 更新は確認していない。独立した改修項目にはせず、
関連箇所を変えるときに局所的な整理の価値を検討する。
