# Output first step: runtime documentation review

## Goal / Scope

Review the first collaborative B draft: architecture.md End-to-end runtime flow and the related git-traversal.md state lifecycle correction. Check against current source (product NEW remains 90512564d76490088ecc99da7596128df1c45a2c). Check conceptual data flow versus actual AsyncIterable scheduling, facts/records, per-commit buffering, plugin flow, main/worker, cleanup and checkpoint semantics. Assess whether the explanation is understandable without telemetry knowledge and progresses from introductory concepts to actual control. Do not expand to a full product audit.

## Binding / Authority

Trunk base: work/telemetry-redesign-debriefing. Assigned work: work/debrief-output-runtime-review, isolated worktree .worktrees/debrief-output-runtime-review. Read Task and relevant AGENTS/skill instructions. Production code and canonical docs are read-only for this assignment. Write only this Assignment's Result. Return concrete corrections with source evidence and optional readability suggestions; Trunk edits the draft. No dependency install, product test runs, performance work, or additional agents. Read-only review can complete without a commit if writing is blocked; otherwise commit the Result on assigned branch.

## Completion

Report factual errors separately from editorial choices. The user requested a reviewable first draft to discuss depth and organization, not completion of all A/B/C. Inspect actual source and diff. Record verification and limits, then return checkpoint SHA.

## Result

### Outcome

completed. 草稿の対象差分を独立確認した範囲では、修正必須と判断する重大な事実不一致は見つからなかった。主機能の説明を Human が検討する最初の草稿として提示可能。全製品の無欠陥証明や A/B/C 完了の判定ではない。

### Source verification

- 概念順序と実行順序: `architecture.md:215` は図を conceptual data flow と明示し、後段の Preparing/consumption 節で実行順序を説明している。`src/extraction/extraction-pipeline.ts:runExtraction` は plans を先に取得し、各 plan の stream を構築・消費してから次の plan へ進む。`CommitFactExtractor.traverseBranch` の date filtering と pipeline の run-wide deduplication を、草稿の抽象度で正しく表現している。
- facts/records と plugin: `BuiltInFactProjector.projectRecords` は各 fact を対応する1 recordへ写す。`EnrichingFactProjector.projectRecords` は fact と base record の対応を保持し、`runPlugins` は extensions を付ける。file 粒度の `FileChangeFactExpander.expand` は file facts を出し、追加の commit record を出さない。草稿の cardinality は正常な処理経路として整合する。
- pull/buffering: pipeline は `for await` で record を取得し、`await sink.write` 後に次を要求する。expander は1 commitの facts を配列へ溜めてから `yield*` する。草稿は pipeline の逐次消費を全I/Oの逐次性や定数メモリと混同していない。
- cleanup/error: pipeline の sink close は消費ループの finally にある。`executeWorkerRunRequest` は applicationWork 内の `await using gitAdapter` の disposal を経て session を finalizeし、結果を返す。草稿は成功の順序を説明し、別節で consumption/write failure 時の close attempt と partial output を説明する。sink close の失敗から成功結果や checkpoint returnへ進むとは書いていない。
- main/worker/checkpoint: `worker-entry.ts` は progress/diagnostic を実行中に postMessageし、result を別送信。`executeRun` は worker successかつ stateStoreあり・refs非空の場合だけ saveStateFileする。`state/state-file-loader.ts:saveStateFile` が v2へ変換し、`state/node-state-store.ts:write` が temporary write→renameする。architectureとgit-traversalの候補作成・return・永続化の3段階はこれに整合する。

根拠パスは、別記しない限り `packages/gitlode/` 相対。`git diff 9051256 HEAD -- packages/*/src` に差分がないことを確認した。対象docs差分と上記sourceを静的に読み、製品テスト・計測は実行していない。

### Optional editorial suggestions

1. `architecture.md:231` の cardinality 段落を `On the successful processing path, ...` 等で始めると、accepted commitが必ず書込済みrecordになるという失敗時の保証との混同を防げる。現段落は概念説明として読めるため blocker ではない。必要なら plugin の `skip`/continueはそのpluginのextensionをnullにし、record自体を削除しないことを一文追加できる（`EnrichingFactProjector.runPlugins`）。fatal policyの詳細はplugins.mdへ委ねる。
2. Preparing... 節の番号付き手順の直前に「通常の成功経路を先に示す」と短く明記すると、step 5の cleanup 成功を異常系まで無条件に保証するようには読まれにくい。詳細な error taxonomy は追加不要。
3. 現在の「概念図→値の意味→run進行→pull例→buffer→checkpoint」の段階構成は維持を推奨する。commit/no-pluginの sequence例は焦点が明確で、file経路の文章例で0対多とbufferを補えている。これを全failureやtelemetry lifecycleまで広げると今回の主機能導入の焦点が弱くなる。計測との対応は合意済みの次の編集単位でよい。

### Verification / limits

変更はこの Result のみ。oxfmt write/check と git diff --check を確認。Mermaid の実レンダリング、読者による読解テスト、全adapter/strategyの監査はしていない。存在しない `src/state/state-store.ts` を一度参照した後、rgで実際のstate-file-loader/node-state-storeへ辿って確認した。結論に未読ファイルを根拠として含めていない。

### Deviations / escalations

none. 正本文書は編集せず、任意の文章調整とレビュー結果を Trunk に返す。
