# 追加レビュー: TimingToken と span helper の保守性

## 要約と既存評価への補足

製品対象は NEW `90512564d76490088ecc99da7596128df1c45a2c`。既存の [通常レビュー](phase2-review.md) は代表経路の正しさの確認として保持する。ただし「異なる記録意味を維持する必要がある」ことから「現行の重複・コード配置を維持すべき」とは結論できない。本追加では、次の具体的なコード改善を C 候補として推奨する。

1. `TimingToken` の opaque 型を既存 `Brand` に揃え、使っていない runtime brand property を省く。
2. span の start/context/catch/finally/end を共通 mechanism に寄せ、error policy を注入する。Git/setup wrapper の薄い binding は必要に応じて残す。
3. 上記と近接する recorder の短縮変数名・複数宣言を読みやすくする。recorder の業務意味まで一つの汎用 factory にまとめることとは分ける。

これらは重大な実行時欠陥の修正としてではなく、型表現の一貫性、変更箇所の削減、主処理と計装を読み分ける負担の軽減として提案する。文書の追記だけでは解消しないコード改善である。今回、製品コードは編集していない。

## H1: TimingToken の runtime symbol は opaque 型のためだけに置かれている

**確認事実:** `packages/internal-contracts/src/telemetry/timing.ts` の `timingTokenBrand` は `Symbol("timingToken")` で作られ、`TimingToken` の型キーと、enabled/no-op object の property 作成に使われる。`complete()` はその property を一度も読み取らない。no-op 判定は `token === NOOP_TOKEN`、二重完了の判定は内部 state の `completed` である。

`packages/internal-foundation/src/type-utils/index.ts:Brand<T, Name>` は `declare const brand: unique symbol` による型だけの印である。`docs/design/domain-design.md:type-utils` は全 domain からの利用を許可する。contracts は既に foundation に依存し、`model/types.ts` の `CommitOid` / `BlobOid` も Brand を使う。TimingToken で利用しても runtime dependency を増やす必要はない。

**評価:** runtime property に独立した検証・識別責務は見当たらないため、既存 Brand で十分表現できる。`TimingToken = Brand<number, ...>` に変える話ではない。mutable state を隠した object の opaque handle という役割を保つ。

方向性の例（提案であり現在の実装ではない）:

```ts
import type { Brand } from "@gitlode/internal-foundation/type-utils";

export type TimingToken = Brand<object, "TimingToken">;
interface MutableTimingToken extends TimingToken {
  startMilliseconds: number | null;
  completed: boolean;
}

const NOOP_TOKEN = Object.freeze({}) as TimingToken;
```

enabled object の生成時に内部の `MutableTimingToken` assertion を一箇所置く。現行も `complete` で内部 state 型への assertion を使っており、token は runtime validator ではない。Brand への統一を runtime validation 強化と説明してはいけない。

**保持すべき意味:** 同じ no-op object の共有、時計を読まない disabled path、enabled token ごとの state、最初の完了権、時計異常で count/size は失わないこと。symbol property の削除と NOOP_TOKEN の参照同一性は別問題であり、前者を削除しても後者は維持できる。

**影響と未確認:** 変更範囲は timing の内部表現と型、関連テストが中心。元の unique-symbol-key と文字列名 Brand は型の区別方法が異なるので、同名 Brand の衝突を避けたいなら `Brand<object, typeof declaredTimingBrand>` も選べる。既存慣例に揃えるか、固有性を維持するかは着手時の小さな判断に残す。性能改善量は測定しておらず、この整理の主目的にしない。

**確認した小実験:** 一時ファイルに既存 Brand の正確な定義と上記 token/state/no-op 型を置き、plain object の token への代入拒否、他 Brand への代入拒否、公開 token から state が見えないことを `@ts-expect-error` 付きで確認した。ローカル `tsc --ignoreConfig --noEmit --strict --skipLibCheck --target es2022` は exit 0。一時ファイルは削除済み。production package の export/build や runtime の検証を代替する実験ではない。

**着手時の検証:** `packages/internal-contracts/test/telemetry/timing.test.ts` の clock read 回数、共有 no-op、二重完了、throw/nonfinite/backward clock を維持し、公開型の拒否ケースも typecheck する。型だけのimportと既存 package export 境界を守る。

## H2: error policy の違いを理由に lifecycle を複製する必要はない

| helper / 所在                                                               | 共通 lifecycle                                                        | error policy / 引数の差                                                                              |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `withAsyncSpan` — foundation `src/otel-support/tracing.ts`                  | start → active context → await callback → catch/rethrow → finally end | 全 thrown value を `recordSpanError`。options任意、parentはactiveが既定、PromiseLike callback        |
| `withGitAsyncSpan` — git-adapters `src/git-impl/telemetry/git-telemetry.ts` | 同上                                                                  | GitAdapterErrorはERRORのみ、それ以外はrecordSpanError。options引数あり、parent必須、Promise callback |
| `withSetupAsyncSpan` — gitlode `src/execution/execute-run.ts`               | 同上                                                                  | **Git helper と同じ error policy**。optionsはundefined固定、parent必須、Promise callback             |
| `withSetupSpan` — 同上                                                      | 同期版の同じ構造                                                      | 同じtyped-error policy。callbackとparentの引数順は同期/非同期setupでも異なる                         |

**評価:** Git/setup の error policy を維持する必要はあるが、3つの async helper の start/context/end を個別保守する理由にはならない。今後 context・終了処理を直すとき、同じ修正を複数箇所で確認する必要がある。setup helper の実装が `execute-run.ts` にあることも、composition を読む途中に一般的な lifecycle を読ませる負担になる。

**共通化の方向:** foundation の mechanism に `(span, error) => void` という error-recording policy を注入できる形を用意し、既存 `recordSpanError` を既定とする。options/parent/return identity/exception identity/end は共通 mechanism が担当し、GitAdapterError 判定は domain 側に残す。factoryでbindingを作るか、helperのoptions等へpolicyを渡すかは着手時に選べる。既存 `createAsyncIterableInstrumenter(onCompletion, onError)` に同種の分離があり、repository 内の方式とも整合する。

直接 Git 用 helper を execution から deep import する案や、foundation に GitAdapterError をimportする案は避ける。型付きGit失敗のpolicy自体も共通化したい場合は、Git実装の既存の公式export面から公開するか等、依存規則に沿った置き場所を確認する。**まず lifecycle を共通化し、数行の policy は local に残す**範囲でも価値がある。小さなpolicyの完全重複排除を目的に新domain/packageを設けない。

**そのままの置換では不可:** 現行 `withAsyncSpan` で Git/setup callback を包むだけだと、GitAdapterErrorにも exception event が付く。callback 内で typed error を処理して再throwしても外側が再び記録する。policy injection はこの挙動差を解消するための具体的な seam である。

**維持すべき意味:** typed failure はERRORだけ、unexpected failureは正規化したexceptionとERROR、成功はstatus未設定。raw messageをstatus descriptionに置かない。explicit parentと既定active parent、attributesを含むSpanOptions、await後のactive context、callbackの戻り値とthrow/rejection identity、finallyの一度のendを保持する。API自体の任意故障を新たにすべて握り潰す仕様変更は混ぜない。

`setGitProcessError` は unexpected error を固定のsanitized exceptionに変えるため、Git helper のpolicyと完全には同じでない。`plugin-enriching-projector.ts:recordProjectionError` も returned/thrown failure を区別する。共通mechanismができても、これらの意味まで同一policyに統合しない。

**着手時の検証:** foundation `test/otel-support/tracing.test.ts` のoptions/active parent/await後context/identity/endに加え、typed failureはexceptionなし、普通のErrorとunknown thrown valueは正規化し元の値を再throwすることを確認する。gitlode `test/execution/execute-run.test.ts` のtyped/ordinary setup failure、adapter owner testを再利用する。mechanismテストだけでoperation owner側の適用が正しいとみなさない。

## H3: 同期 setup helper は既存の型ガードを引き継げていない

**確認事実:** foundation `withSpan` は `Synchronous<T>` によって PromiseLike 戻り値を拒否する。一方、`execute-run.ts:withSetupSpan` は `(span: Span) => T` を受けるため、async callback を渡せる型になっている。実装はcallbackをawaitせず finallyでendする。

**評価:** 現在の呼び出し `validatePriorCheckpoint` は同期であり、現行の計測が壊れている指摘ではない。ただし将来setupの処理をasync化したとき、誤って同期helperを使い続けても型が守らず、spanが早く終了する。この具体的な保守上のguard差は、mechanismの重複がもたらす負担の一例である。

**扱い:** H2にまとめ、同期版bindingも共通の同期制約を維持する。単にcallback順序を統一するだけではこの問題は解消しない。同期helperへのasync callbackを拒否するcompile-time検証を追加する。現行の不具合修正とは分類しない。

## H4: recorder の読みやすさは意味を統合せずに改善できる

`gitlode/src/extraction/telemetry/file-change-fact-expander-metric-recorder.ts` のfactoryは `dm/em/sm/km` と複数のcomma宣言でmetadata→instrumentの対応を記述する。`built-in-fact-projector-metric-recorder.ts` は `m/c`、plugin recorderは `om/dm/c` を使う。初見で変更する開発者は略称から観測名へ何度も戻る必要がある。

`durationMetadata` / `sizeMetadata` / `completion` などの役割名と個別のconst宣言に整理すれば、ownerごとの記録意味を保ったまま読解負担を下げられる。これはformatterでは改善されず、すべてのrecorderを汎用化しなくても実施できる。短縮名をどこまで改めるかは局所的に決めればよく、全面renameや性能測定は不要。

## A/B/C と既存reportへの反映

- **既存評価の修正:** `phase2-review.md:R3` の「全recorderの単一factory化を導けない」は維持する。ただし、それをhelperの機構共有やBrand統一を不要とする根拠に広げない。構造上の責務が整合していても、コードの変更時認知負荷は改善できる。
- **A:** この追加だけで現在のCLI説明を変える必要はない。
- **B:** 現行のopaque tokenとcompletion ownership、mechanismとerror policyの区別を正しく説明する。提案したBrandやpolicy-injectionが実装済みとは書かない。
- **C:** H2/H3を具体的な保守性改善として優先し、H1を小さな型表現整理、H4を近接する可読性整理として残す。別々の大きなTaskにする必要はない。採否・順序はTrunk/Humanが決める。

調査は指定helperと近傍に限定した。製品テスト・性能測定・全helper監査は未実施。runtime symbolが必要でないという判断はNEW内の参照検索に基づき、公開serialized形式などを変更する提案ではない。
