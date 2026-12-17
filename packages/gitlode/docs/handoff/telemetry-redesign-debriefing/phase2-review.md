# 2nd 分析の根拠　実行結果と計測結果

NEW `90512564d76490088ecc99da7596128df1c45a2c` の代表経路を対象にした静的レビューから、
[候補一覧](c-candidate-inventory.md)の C3 と保守性の検討に関係する根拠を抜粋した。
リンクは現在の checkout への入口。以下の分析時に製品テストや性能測定は行っていない。

## R1 Failure isolation

[worker session](../../../src/execution/telemetry/worker-telemetry-session.ts) は無効時に API の no-op を選び、
enabled module の import や backend 初期化の失敗を no-op と警告に変換する。
`finalize` は最初の promise と application result を保持する。
[enabled backend](../../../src/execution/telemetry/enabled-worker-telemetry.ts) は
root 終了、flush、snapshot、collect、report 構築、shutdown を段階的に処理し、report 構築失敗時には fallback を使う。

[session テスト](../../../test/telemetry/worker-telemetry-session.test.ts)には result identity、
observable callback の reject / pending、report 構築と shutdown がともに失敗するケースがある。
初期化時点で計測できない場合と、収集の途中で一部を失う場合を区別する。
[障害隔離の範囲](../../design/telemetry-runtime.md#failure-isolation)には、同期的に event loop を塞ぐ
plugin の強制中断までは含まれない。

## R2 Partial work

[JSONL writer](../../../src/output/jsonl-file-writer.ts) は write 成功後、ファイルを切り替えるための
close より前に byte 数を記録する。[pipeline](../../../src/extraction/extraction-pipeline.ts) は
`sink.write` 全体の結果を [recorder](../../../src/extraction/telemetry/extraction-pipeline-metric-recorder.ts) に渡す。
そのため、close が失敗した場合は書き込んだ byte 数が残り、その record は成功件数に入らない。
失敗までにできた仕事を解釈する際には、各 owner がどの時点で成功を記録するかが重要になる。

## R3 Completion and timing

[`createMonotonicTiming`](../../../../internal-contracts/src/telemetry/timing.ts) は時計の例外・非有限値・逆行を
`durationSeconds: null` として扱い、最初の完了であることは保持する。
file expansion、plugin projection、pipeline の recorder では、時間が得られなくても有効な件数やサイズが残り得る。
この違いは失敗した run の部分的な結果を読むときにも関係する。

[projection の分析 M1](phase2-addendum-maintenance.md#m1-projection)では、成功記録後に generator へ
`throw()` された場合の二重完了抑止も確認した。C4 で token の表現を変えた後も、完了の所有権と計時の可否を分けている。

## R4 Retention

[`LocalMetricReader`](../../../src/execution/telemetry/local-metric-reader.ts) は SDK の収集後に
`convertLocalMetrics` で catalog に沿って選別し、instrument ごとの保持上限を適用する。
[plugin の初期化](../../../src/execution/plugin-bootstrap.ts)で実際の Meter が渡されるので、
ローカル report から未登録の metric を除いても SDK 側では処理が発生し得る。
report の上限から実行全体のメモリ上限を推定できない。SDK 内部の使用量やピークメモリは未測定。

## R5 Failed runs

[`executeWorkerRunRequest`](../../../src/execution/execute-run.ts) は session の終了処理で
`profileReport` が得られれば、失敗を表す結果にも添付できる。`executeRun` は worker の失敗結果をそのまま返す。
[CLI](../../../src/index.ts) は `runtime-error` / `user-error` の各分岐でエラーを表示し、終了コードを設定して
[`renderSuccessReport`](../../../src/presentation/success-report.ts) の前で return する。

このため、失敗までに費やした処理量や時間を内部で記録できた場合でも、CLI 上では profile を参照できない。
[成功時だけ表示する現行方針](../../profiling.md#cli-behavior)と整合しており、全ての失敗で report が得られるとも限らない。

対象とする失敗、表示か保存か、`--quiet` との関係は未決定。
元のエラーと終了コードを保ち、主処理が途中で終わったことと、計測値自体の一部または全部が
[利用できないこと](../../design/telemetry-runtime.md#measurement-availability)を区別して伝えられるかが検討点になる。
