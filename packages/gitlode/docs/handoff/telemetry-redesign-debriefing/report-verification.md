# 1st 分析: 検証と関連変更

## 読み方と調査範囲

比較前を `76b124e23fcc069be1278629cf01b62ae1456c7a`（以下 Before）、比較後を `90512564d76490088ecc99da7596128df1c45a2c`（以下 After）とする。以下の根拠はすべてこの revision のファイルと、記載した symbol または節に固定する。リンクは現行 checkout を読むための補助である。

この調査はコード・テスト定義・既存文書の静的確認であり、製品テストや性能測定を新たに実行していない。「テストがある」「既存文書が成功を記録している」「この調査で成功を再現した」を区別する。過去の debriefing の失敗分析は行っていない。

## 前後比較

| 対象                           | Before で確認した事実                                                                                                                         | After で確認した事実                                                                                                              | 根拠                                                                                                                                                                                                                            |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 記録機構                       | 独自 `LocalInstrumentationRecorder` の同期・非同期 span、属性・counter、例外、集約、開始順、async iterable 消費時間を単一テストファイルで検証 | OTel helper、domain recorder、operation owner、worker lifecycle、collector、report、presentation に検証を分離                     | Before: `packages/internal-foundation/test/instrumentation/local-recorder.test.ts` / `LocalInstrumentationRecorder`; After: `packages/gitlode/docs/design/telemetry-verification.md` / Test layers, Operation-owner integration |
| 観測仕様との照合               | 上記 recorder テストは独自 API の具体的な記録結果を期待値として持つ                                                                           | YAML catalog と production metadata/report constants の構造的照合、および catalog 自身の不正例を検証                              | After: `packages/gitlode/test/telemetry/catalog-contract.test.ts` / accepted telemetry catalog contract, production observation metadata, production profile report contract                                                    |
| 主機能への影響                 | 既存の各機能テストが存在                                                                                                                      | 固定 repository、両 adapter、profile off/on、凍結 snapshot による専用回帰テストを追加                                             | After: `packages/gitlode/test/telemetry/behavioral-baseline.test.ts` / baselineScenarios, frozen migration-before legacy behavioral baselines                                                                                   |
| SDK 非使用境界                 | OTel SDK 導入前のため、その SDK の lazy 境界検証はない                                                                                        | source の constructor 検証、bundle の静的 closure、実際の CLI/worker の ESM/CJS load、SDK 拒否、lazy asset 欠落の検証を別々に用意 | After: `packages/gitlode/test/telemetry/sdk-construction-boundary.test.ts`; `packages/gitlode/scripts/tooling/release-telemetry-boundary.ts` / verifyReleaseTelemetryBoundary; `tests/system/scripts/test-installed-package.ts` |
| installed-package テストの配置 | `packages/gitlode/scripts/test-installed-package.ts`                                                                                          | 独立した private workspace `tests/system` へ移動し、strict な専用 typecheck を追加                                                | 両 revision: `package.json`; After: `tests/system/tsconfig.json`, `packages/gitlode/docs/contributing/build-test-release.md` / Checked system tooling and commands                                                              |
| CI/release コマンド            | architecture、schema、source tests、release build、publint、package test                                                                      | system tooling と shared test support の typecheck を追加。package test は root の canonical command へ変更                       | 両 revision: `.github/workflows/ci.yml`, `package.json` / validate:release                                                                                                                                                      |
| Windows test 並列度            | root で Windows 固有の上限なし                                                                                                                | Windows に `maxWorkers: 2` を追加                                                                                                 | 両 revision: `vitest.config.ts`                                                                                                                                                                                                 |

Before 側の欄は確認した具体的な差分であり、「以前は主機能の検証がなかった」という意味ではない。After のテスト追加量だけで品質向上や網羅性を断定しない。

## 主機能の不変性をどのように検証しているか

After の `behavioral-baseline.test.ts` は7シナリオ（commit snapshot、file snapshot、built-in projection、複数 refs、output rotation、incremental、公式 file-type plugin）を両 adapter に対して実行する。各シナリオで profile off/on を比較し、双方を凍結 snapshot と照合する。両モードに同じ drift が入っても baseline との差分を検出するテストもある。

根拠: After:`packages/gitlode/test/telemetry/behavioral-baseline.test.ts` の `baselineScenarios`（256行付近）、`runLegacyBaseline`、333行以降の describe。比較の正規化は After:`tests/support/profile-equivalence.ts` の `frozenBehavioralBaseline` と `verifyProfileEquivalence`、契約は After:`packages/gitlode/docs/design/telemetry-verification.md` の Profile-disabled and profile-enabled equivalence。

注意点として、`runLegacyBaseline` という名前でもテスト本体が呼ぶのは現在の `executeWorkerRunRequest` である。毎回 v0.12.0 バイナリを起動するテストではない。凍結 snapshot の存在・利用は確認したが、その生成時の旧 revision 実行記録まではこの調査で追跡していない。

同一 adapter 内では JSONL ファイル列と bytes を比較する。異なる adapter 間では行順を契約としていないため semantic 比較を使う。elapsed/profile 等の除外、fixture repository path の正規化があるため、「すべての結果フィールドを無加工で比較」という説明も正確ではない。

## 新たな検証の責務

以下は After に存在する契約・テストの責務であり、今回の実行結果ではない。

- **観測内容**: catalog 照合だけでなく、実際の owner を通した階層・記録点・部分作業・失敗時の記録を検証する。metadata 一致だけでは記録の正しさを証明しない設計。
- **障害隔離**: initialization、flush、collection、report build、shutdown の fault injection と idempotent finalization を検証する。元の application result と cleanup を維持することが契約。
- **収集上限と不完全性**: 上限直前・一致・超過、invalid aggregation、partial/unavailable、失われた詳細の要約、fallback transport などを検証する。
- **disabled composition**: no-op recorder 単体だけでなく、実 worker の構成選択を検証する。SDK constructor の非呼び出しは別の source test で扱う。
- **表示**: 値のゼロと unavailable、単位、属性、並び、diagnostic の位置、styled/plain parity を検証する。厳密な余白や列幅は契約にしない。

根拠: After:`packages/gitlode/docs/design/telemetry-verification.md` の Test layers、Bounded collection、Failure injection、Operation-owner integration、Presentation verification。対応するコードは `packages/gitlode/test/telemetry/{local-collection,worker-telemetry-session,worker-telemetry-boundary,sdk-construction-boundary}.test.ts` と `packages/gitlode/test/execution/worker-profile-fallback-transport.test.ts`。domain owner のテストは各 package/domain に分散する。

## ソースと配布成果物の境界

After:`packages/gitlode/scripts/tooling/release-telemetry-boundary.ts` の `verifyReleaseTelemetryBoundary` は `index.js`、`worker-entry.js`、`plugin-api.js` の static imports を辿り、collector/report の eager owner と SDK 系 dependency を拒否する。external dependency は宣言された依存を保守的に辿る。dynamic edge は区別され、参照する asset の存在と enabled implementation の存在も検証する。

After:`tests/system/scripts/test-installed-package.ts` は、インストールしたパッケージに対して両 adapter の disabled/enabled、SDK 拒否、JSONL 同値性を検証する。enabled の正の確認には complete schema-2 report と観測が必要であり、単に抽出が成功するだけでは足りない。必要な lazy asset を一時的に欠落させた負の確認もある。ESM と CJS の guard は `tests/system/scripts/installed-load-guard.ts` にある。

これは「source test が成功したから配布物も同じ境界を満たす」と推定しないための別の検証層である。SDK が依存としてインストールされていることと、disabled 実行で評価・生成されることも別である。これらは機能・境界の検証であり、時間・メモリの性能受入を代替しない。

## 既存の実行・受入記録と限界

根拠は After:`packages/gitlode/docs/handoff/opentelemetry-v013-convergence.md` の Actual-candidate comparison、Obsolete-asset cleanup、Historical conclusions。以下はこの文書に保存された報告の要約である。ローカル raw logs、外部 CI の実行結果はこの調査では再確認していない。

| 記録                  | 文書にある内容                                                                                                                                               | 適用範囲・限界                                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| 実候補の比較          | 候補 `d6dc7e03a99e29a47d0f35b33df489f0eaf87759`、Windows、Node 22.23.1、npm 11.11.0、gitlode 自身の294 commits、isomorphic-git、commit snapshot、plugin なし | この SHA と入力に紐づく。After の実測ではない                                                                                     |
| 時間                  | 各3回、v0.12.0 off 中央値 2.105123秒、候補 off 2.211111秒、候補 on 2.407484秒。旧比 +5.03% / +14.36%、候補 on/off 比 +8.88%                                  | 起動・出力・表示・終了を含む全体時間。数値閾値による pass ではない。依存込みのアプリ版比較であり telemetry 単独の因果効果ではない |
| 抽出結果              | 9回すべて exit 0。294 records、240,988 bytes、直接 byte 比較で一致し共通 SHA-256 を記録                                                                      | 当該設定の証拠。counts/bytes だけで同値性を判断した記録ではない                                                                   |
| Human acceptance      | 2026-10-22 に限定比較を受入、migration-only publish gate を撤去                                                                                              | 大規模 repo、per-file、plugin、git-cli、cold cache、他 OS、メモリを受入済みとする記録ではない                                     |
| 最終 Windows 機能検証 | cleanup 後の `validate:release` が86 files / 1,157 tests、skip なし、release build、publint、installed checks を成功と記録                                   | この節に最終検証対象 SHA の明記はない。After への帰属を独立には確定していない                                                     |
| 過去の限定結果        | 旧 F は disabled RSS 基準に失敗。F2 は Linux/WSL2/ext4、commit-heavy、isomorphic-git、4,430 commits、warm-cache の一条件のみ有効な pass                      | 旧 matrix は停止。廃止により失敗が成功へ変わったわけではなく、現在の再実行指示でもない                                            |

Trunk の追加確認では上記候補 `d6dc7e0...` の Git object がこの checkout に存在せず、After との source 同値性は比較できなかった。既存文書を「現在の HEAD の検証済み証拠」と読み替えない。

## OTel 導入そのものと分けて考える変更候補

差分から確認できる事実と、今後の分類候補を分ける。

| 差分の事実                                                                                                             | 2nd 分析での分類候補（未確定）                                            | 根拠                                                                                                                                         |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| multi-session skills、AGENTS routing、協業文書を追加・拡張                                                             | 開発運用の整備。OTel API を使用するための技術的必須条件とは別             | Before..After:`.agents/skills/`, `AGENTS.md`, `packages/gitlode/docs/agents/collaborative-work.md`                                           |
| system tooling を private workspace に移し strict typing を追加                                                        | 検証基盤の整理。SDK 境界検証という目的と、配置・typing の選択を分けられる | Before..After:`package.json`, `tests/system/`, `.github/workflows/ci.yml`                                                                    |
| Windows `maxWorkers: 2`、fixture ownership support、lint 対象の追加                                                    | 実行環境・test resource 制御。OTel 観測仕様とは別                         | Before..After:`vitest.config.ts`, `.oxlintrc.json`, `tests/support/`; After: build-test-release.md / Source tests                            |
| `Styling` が spinnerGlyph/primaryValue 等から active/value/h1..h4 等に変わり、通常 progress formatter の呼び出しも変更 | profile 表示拡張に伴う表示層共通化の候補。OTel の必須仕様と断定できない   | Before..After:`packages/gitlode/src/presentation/styling.ts` / Styling, styleRules; `presentation/progress/formatters.ts` / formatActiveLine |

途中で作られ後に撤去された性能基盤は、固定2点の最終差分には全容が現れない。撤去の事実は convergence 文書にあるが、開発工数や試行錯誤の量をこの2点だけで推計しない。

## 未確認点と2nd 分析への問い

1. 現在の catalog・owner・collector・package 境界検証は、保守する責務に対してどの程度必要か。テスト量を価値や負担の代用尺度にせず、守る契約別に整理できるか。
2. 凍結 baseline の生成由来や既存検証対象 SHA を、最終成果物でどの粒度まで追跡可能にすべきか。現時点では provenance の確認範囲が限定されている。
3. 既存の限定的な性能受入から語れる導入コストと、語れない性能・メモリ特性をどう分けるか。新規測定の要否はまだ決めない。
4. SDK 境界や partial report の複雑さのうち、OTel 自体に由来する部分と、gitlode の disabled/loss-reporting 要求に由来する部分を分けて説明できるか。
5. 現行文書に残る「migration」「legacy baseline」「convergence の next step」などの語を、現在の保守者向けの説明と未完了事項に整理する必要があるか。今回の1st分析では文書を修正しない。

## この Assignment の検証

固定2点の `git show` / `git diff`、現行 source・docs の `rg` と読み取りで確認した。製品テスト・build・CI・性能計測は実行していない。文書の整形と Git whitespace 検査は Assignment Result に記録する。
