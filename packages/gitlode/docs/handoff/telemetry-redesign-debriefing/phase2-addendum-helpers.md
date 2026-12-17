# 2nd 分析の根拠　span helper

NEW `90512564d76490088ecc99da7596128df1c45a2c` で静的に確認した C5 の根拠。
[候補一覧](c-candidate-inventory.md)の C4 / C6 / C7 はその後の `6b98b8d` で対応済み。
リンク先は現在の checkout を指す。

## H2 Span lifecycle

各 helper は span を開始し、親から作った context で callback を実行し、例外を記録して再送出し、
`finally` で span を終了する。非同期版は callback の完了を待つ。開始・終了の仕組みを修正する際には
次の実装をそれぞれ追う必要がある。

| 実装                                                                                          | 例外の記録                                                  | 呼び出しの違い                                                                       |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| [foundation の `withAsyncSpan`](../../../../internal-foundation/src/otel-support/tracing.ts)  | すべて `recordSpanError`                                    | options は任意、親の既定値は active context。callback は PromiseLike を返せる        |
| [Git の `withGitAsyncSpan`](../../../../git-adapters/src/git-impl/telemetry/git-telemetry.ts) | `GitAdapterError` は ERROR のみ、その他は `recordSpanError` | options 引数と明示的な親を受け取る。callback は Promise を返す                       |
| [execution の `withSetupAsyncSpan` / `withSetupSpan`](../../../src/execution/execute-run.ts)  | Git と同じ                                                  | options は undefined、親は明示する。同期版と非同期版で親と callback の引数順が異なる |

Git や setup の処理をそのまま foundation の helper で包むと、`GitAdapterError` にも例外イベントが付く。
内側で処理して再送出しても外側で再び記録される。ほかにも `setGitProcessError` は予期しない例外を固定文言に変え、
[plugin の `recordProjectionError`](../../../src/plugin-runtime/plugin-enriching-projector.ts) は
返された失敗と throw された失敗を区別する。[例外の扱い](../../design/telemetry-instrumentation.md#error-and-status-policy)を
一律にすると、記録する情報が変わる。

検討の一例は、共通の開始・終了処理に記録方針を渡す方法。
[`createAsyncIterableInstrumenter`](../../../../internal-foundation/src/otel-support/async-iterable.ts) にも
似た分離がある。既定の `recordSpanError` を保ち、Git 固有の判定は domain 側に置ける。
方針の受け渡し方や、短い判定の共有まで必要かは、依存方向や引数の増加を含めて着手時に再評価する。
foundation への Git 依存や package 内部への直接 import を避ける。

検証先は [foundation](../../../../internal-foundation/test/otel-support/tracing.test.ts)、
[setup](../../../test/execution/execute-run.test.ts)、[Git adapter](../../../../git-adapters/test/git-impl/git-adapter-telemetry-owner.test.ts)。
明示・既定の親、options、await 後の context、戻り値と再送出する値の同一性、終了回数に加え、
各 owner での status と例外イベントの違いを確認できる。同期版に触れる場合は C6 の型制約も維持する。
