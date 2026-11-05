# Assignment: instrumentation文書の独立レビュー

## Goal / Scope

入口telemetry.mdはHuman受入済み。次の共同編集単位であるtelemetry-instrumentation.mdの読書経路、処理との対応、output writeの記録例、completionの説明をレビューする。
Base: `work/telemetry-redesign-debriefing`。Work: `review/telemetry-instrumentation-doc`。比較元: `ff2a313`。

## Constraints / Authority

Read-only。派生worktree内で文書差分と代表source/catalogを確認し、結果をTrunkへ返す。ファイル/Git変更なし。結果はTrunkが保存する。全経路監査・測定・後続runtime本文の執筆は対象外。

## Completion

新規例の意味・成功/失敗/時計欠測の区別、既存契約との整合、初読と参照の経路を確認。必須補正と任意提案を分け、根拠と限界を返す。

## Result

Completed (read-only)。`ff2a313..8bf9c0a`を比較。必須補正なし。

pipeline/recorder/timingの開始・完了・時計欠測、writerのbyte記録とrotation close、expanderのpartial countと成功batch-sizeおよびyield境界を代表source/catalogで確認。初読と詳細参照の経路は妥当。任意提案の「sink失敗かつ時計欠測」の行はTrunkが実装照合して追加した。

Trunkはstate-machine counterの記述を現行metric catalogの範囲へ限定して補正。37リンク/anchor、全体format:write/check、差分を確認。製品コード変更・製品テスト・実測・全経路監査・Mermaid実レンダリングなし。逸脱・escalationなし。Human本文レビュー待ち。

Branchに変更・commitなし。結果はTrunkが本artifactに保存し、派生worktree/branchはclean確認後に削除済み。統合すべきBranch差分なし。
