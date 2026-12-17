# 2nd 分析の根拠　診断能力

[候補一覧](c-candidate-inventory.md)の C1 / C2 に関係する代表経路を、NEW
`90512564d76490088ecc99da7596128df1c45a2c` のコードと catalog で静的に確認した。
遅い実行での発生頻度や影響の大きさは測定していない。リンクは現在の checkout への入口。

## D1 Stream lifetime

[`ExtractionPipeline.runExtraction`](../../../src/extraction/extraction-pipeline.ts) は
projector から record を受け取ると `sink.write` を待って次を要求する。
[iterator の計装](../../../../internal-foundation/src/otel-support/async-iterable.ts)は
初回の `next` から終了まで span を開くため、write が遅くなるだけで traversal や projection の時間も延び得る。
呼び出しの親子関係と待機時間の扱いは別の問題である。

この読み方は [stream duration](../../design/telemetry-instrumentation.md#understanding-stream-duration) と
[診断例](../../profiling.md#long-extraction-streams)に反映済み。時間の重複や並行 I/O があるため、
狭い区間の合計を stream 時間から引いても、走査自体の時間を求められるとは限らない。

## D2 Span context

[アクセス検証・範囲解決](../../../src/execution/repository-context.ts)と
[走査計画](../../../src/extraction/repository-traversal-planner.ts)は別の用途で `resolveRef` を呼ぶ。
[`LocalSpanProcessor.onEnd`](../../../src/execution/telemetry/local-span-processor.ts) の集約キーは
scope 名・version・span 名であり、同じ `gitlode.git.resolve_ref` の合計から用途ごとの時間は分からない。
外側の span から大まかな段階は絞れる。

`gitlode.git.commit.walk` の除外条件や終了状態は span に記録されるが、属性別の要約と時間は別々に集計される。
属性の出現回数から、その条件の操作が遅かったか、別の条件も同時に成立したかを復元できない。
一方、[metric の変換](../../../src/execution/telemetry/local-metric-reader.ts)では採用された属性の組合せを保持する。
記録済みの属性間の対応と、収集していない呼び出し用途の違いが [C1](follow-up-span-aggregation.md) の検討材料になる。

## D3 Commit reads and traversal

- [isomorphic-git の `CommitTopologyAdapter.readCommit`](../../../../git-adapters/src/git-impl/isomorphic-git-adapter.ts)
  は `topology` と `materialize` の用途別に cache lookup と hit を記録する。
  miss の場合は `git.readCommit` と `toRawCommit` に成功した後で読み出し件数を増やす。
- [Git の recorder](../../../../git-adapters/src/git-impl/telemetry/git-metric-recorder.ts) と
  [metric catalog](../../design/telemetry-catalog/metrics.yaml)には blob 読み出し時間がある。
  commit 読み出し時間や、下流待機を除いた走査時間の独立した計測値はない。
- DAG の step、expansion、yield、fallback と cache の観測は、作業量や反復の仮説に使える。
  件数が同程度でも、読み出し・変換の単価、グラフ処理、下流待機のどれが効いたかは
  [走査の profile](../../profiling.md#traversal-work)だけでは決まらない。

1st 分析で確認した OLD の `gitlode.traversal.process_commit` は、
`CommitFactExtractor.traverseBranch` 内で取得済みの raw commit を処理する `processRawCommit` を囲んでいた。
この区間を復活させても、adapter が commit を読み出す時間を直接測ることにはならない。

実際に改善判断を妨げた事例と必要な区別は未確認。読み出し単価と走査のどちらを知りたいのかを具体例で確かめ、
外部 profiler や該当区間に絞った計時の有用性とコストを検討する余地がある。
