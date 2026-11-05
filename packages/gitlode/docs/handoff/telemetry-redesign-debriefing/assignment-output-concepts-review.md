# Assignment: B入口の独立レビュー

## Goal

合意済み配置に沿って再構成したtelemetry.mdが、初読者に目的・全体像・概念・設計理由を説明でき、既存契約を損なっていないか確認する。

## Scope

Base: `work/telemetry-redesign-debriefing`。Work: `review/telemetry-b-concepts`。
比較元: `7908dc6`。対象は今回の文書差分と根拠となる代表的な実装・catalog。
新規説明はtelemetry.md。instrumentation/runtime/developmentは既存契約の移設段階であり、後続の本文拡充は未実施。

## Constraints and Authority

Read-only Assignment。製品コード・文書・Gitを変更せず、具体的な修正候補をTrunkへ返す。TrunkがResultをcanonicalizeする。全経路監査や新規実測は不要。
このターンのHuman承認は配置案と次の執筆単位の実施であり、B全体の完成・PR・baseへの統合は含まない。

## Completion

- 概念説明の実装との矛盾、誇張、前提不足、説明順の重大な問題を確認。
- 旧契約の欠落、移設後リンクや「below」等の参照不整合を確認。
- 代表的な根拠と検証の限界を短く返す。必須修正と任意提案を区別する。

## Result

レビュー待ち。
