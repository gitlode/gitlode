# Review product work and observations draft

## Goal / binding

Trunk: work/telemetry-redesign-debriefing. Branch: work/debrief-output-observation-review in .worktrees/debrief-output-observation-review. Read Task and repository guidance. Human accepted product documentation and requested the next step. Review the added Connecting product work to observations section in telemetry.md and the reading route in design/README.md.

## Scope / authority

Compare against current source, telemetry catalog and existing contracts (product NEW remains 90512564d76490088ecc99da7596128df1c45a2c). Check operation owners, span vs metric meaning, streaming waits and causal siblings, expansion/mapping/plugin/write boundaries, root vs summary elapsed, success counts and local aggregation limits. Ensure prose remains explanatory rather than a duplicate complete catalog. Check that the introduction reads naturally after execution-flow and uses named interfaces/components without enumerating backend implementations. Read-only product and canonical docs; write only this Assignment Result. No subagents, installs, product tests, empirical work, or broad audit. Return a small set of concrete corrections if needed; Trunk edits the draft. Commit Result on assigned branch and return SHA.

## Completion

Record factual corrections separately from optional editorial suggestions, verification and limits. This is a reviewable first draft for Human collaboration, not completion of all B or A/B/C.

## Result

### Outcome

completed. 主要な計測区間・stream待機・因果関係・局所成功・集約制約の説明に重大な不一致は見つからなかった。owner表記に小さな修正候補1件を以下に示す。本文は編集していない。

### Concrete correction

`Following a run through its observations` 表の `CommitTraversalExtractor` / `FactProjector` streams行は、代表観測としてaccepted-commitとsuccessful-write countersを並べるが、owner列に`ExtractionPipeline`がない。両counterをstream ownerが記録するように読めるため、owner列にpipelineの消費側を含めるか、counterをpipeline行へ移すと正確になる。

根拠: `telemetry-catalog/metrics.yaml` の `extraction_commit_accepted` と `output_write_record` はともに owner を `ExtractionPipeline` とする。前者は `CommitFactExtractor and Git adapter counts do not own this pipeline-level observation` と明記。`src/extraction/extraction-pipeline.ts:runExtraction` の dedup後の`recordCommitAccepted`、sink呼出し後の`completeOutputWrite`、`src/extraction/telemetry/extraction-pipeline-metric-recorder.ts` が実装上の記録点である。値の説明自体は正しく、製品の誤実装指摘ではない。

### Confirmed boundaries

- **spanとmetric:** 表の代表的duration名はmetrics catalogと一致。expansionはcommit batchの取得・構築完了まで、mappingはmapping関数の完了まで、pluginはawaitしたcallbackの完了まで、output-writeはsink call全体を測る。`FileChangeFactExpander.expand`、`BuiltInFactProjector.projectRecords`、`EnrichingFactProjector.runPlugins`、pipelineと対応catalogのrecordingを照合した。具体例のためにbackend実装一覧へ広がっていない。
- **stream待機とsiblings:** `ExtractionPipeline.run` が作る`extractContext`を`runExtraction`からtraversalExtractorとprojectorへ明示的に渡す。`internal-foundation/src/otel-support/async-iterable.ts:createAsyncIterableInstrumenter` は最初のnextで開始しterminal completionで終える。output write中にstream spansが開いたままであること、同じparentでも時間がexclusiveにならない説明は整合する。
- **rootとsummary:** `execution/execute-run.ts:executeWorkerRunRequest` のstartMsはsession/compositionの後、elapsedMs評価はsuccess payload構築時でadapter disposalより前。`execution/telemetry/enabled-worker-telemetry.ts:createEnabledBackend` は初期化末尾でrootを作り、finalizeがapplication disposal後にrootを終えてからflush/collectを進める。mainのstate保存を含めない点と外部process測定の区別も妥当。
- **局所成功:** writerは成功したwriteのbytesをrotation closeより前に記録し、pipelineのsuccessful-record counterはsink callの成功時だけ増える。mapping成功もyieldより前に記録する。草稿は異なるownerの完了を同じsuccess countとして扱っていない。
- **集約:** `execution/telemetry/local-span-processor.ts` はscope/name単位のduration aggregateと独立したattribute summariesを保持する。durationと各attributeの対応やcall treeを表示が復元できるとは主張していない。partial/unavailableをゼロとしない説明も既存契約に整合。

根拠pathは別記しない限り`packages/gitlode/`相対。製品sourceの`9051256`との差分がないことを確認した。

### Optional editorial suggestion

`missing data is not automatically zero work` に対応する診断上の注意として、histogram sample countと別のsuccess/work counterが常に一致するわけではない点へ短いリンクを置く余地がある。例えばpipeline recorderは時計欠測でもsuccessful-record counterを保持する。今回の導入には十分な制約説明があるため必須追加ではなく、今後の診断の読み方を扱う編集単位で検討できる。

### Verification / limits

新節とREADMEの読書案内を読み、代表sourceとcatalogを静的照合した。exact names/attributes/unitsの全一覧を複製せず、execution-flowを前提に観測の意味へ進む説明として自然に接続できる。変更したAssignmentのoxfmt write/check、git diff --checkを確認。製品テスト・性能測定・全observation監査・読解実験は行っていない。

### Deviations / escalations

none. owner表記の補正と任意の将来説明候補をTrunkへ返す。Humanの初稿レビューやB全体の受入を代行しない。
