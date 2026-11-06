# Assignment: telemetry runtime説明のレビュー

## Goal / Scope

instrumentation文書はHuman受入済み。次の共同編集単位telemetry-runtime.mdの全体説明をレビューする。
Base: `work/telemetry-redesign-debriefing`。Work: `review/telemetry-runtime-doc`。比較元: `d745165`。
新規のruntime概要・状態・lifecycle・集約例と既存契約の整合、詳細部の見出し、現状/将来案の分離が対象。

## Constraints / Authority

Read-only。派生worktreeで差分と代表実装を確認し、結果をTrunkへ返す。ファイル/Git変更なし。TrunkがResultを保存する。
コード変更、全経路監査、測定、将来機能の設計、後続profiling/developmentの拡充は対象外。

## Completion

特にsession所有、no-op/degraded、収集時点、終了順序、集約の保持/損失、statusと表示の区別について、誤り・重大な説明不足を根拠付きで報告。必須補正と任意提案を分ける。

## Result

レビュー待ち。
