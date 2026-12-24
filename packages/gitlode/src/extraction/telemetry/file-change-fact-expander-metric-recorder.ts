import {
  createMonotonicTiming,
  getTelemetryAttributeMetadata,
  getTelemetryMetricMetadata,
  type MonotonicTiming,
  type TelemetryAttributeValue,
  type TimingToken,
} from "@gitlode/internal-contracts/telemetry";
import type { Meter } from "@opentelemetry/api";
export type FileChangeType = TelemetryAttributeValue<"git_file_change_type">;
export type FileChangeExpansionOutcome = TelemetryAttributeValue<"file_change_expansion_outcome">;
export type DiffSkipReason = TelemetryAttributeValue<"file_change_diff_skip_reason">;
type SuccessfulFileChangeExpansionOutcome = Extract<FileChangeExpansionOutcome, "success">;
type UnsuccessfulFileChangeExpansionOutcome = Exclude<
  FileChangeExpansionOutcome,
  SuccessfulFileChangeExpansionOutcome
>;
export type FileChangeExpansionCompletion =
  | { readonly outcome: SuccessfulFileChangeExpansionOutcome; readonly size: number }
  | { readonly outcome: UnsuccessfulFileChangeExpansionOutcome };
export interface FileChangeFactExpanderMetricRecorder {
  startExpansion(): TimingToken;
  completeExpansion(token: TimingToken, completion: FileChangeExpansionCompletion): void;
  recordExpanded(type: FileChangeType): void;
  recordDiffSkipped(reason: DiffSkipReason): void;
}
const noopToken = createMonotonicTiming().start(false);
export const NOOP_FILE_CHANGE_FACT_EXPANDER_METRIC_RECORDER =
  Object.freeze<FileChangeFactExpanderMetricRecorder>({
    startExpansion: () => noopToken,
    completeExpansion() {},
    recordExpanded() {},
    recordDiffSkipped() {},
  });
export function createFileChangeFactExpanderMetricRecorder(
  meter: Meter,
  timing: MonotonicTiming = createMonotonicTiming(),
): FileChangeFactExpanderMetricRecorder {
  const durationMetadata = getTelemetryMetricMetadata("file_change_expansion_duration");
  const expandedMetadata = getTelemetryMetricMetadata("file_change_expanded");
  const sizeMetadata = getTelemetryMetricMetadata("file_change_expansion_size");
  const skippedMetadata = getTelemetryMetricMetadata("file_change_diff_skipped");
  const duration = meter.createHistogram(durationMetadata.name, {
    description: durationMetadata.description,
    unit: durationMetadata.unit,
    advice: { explicitBucketBoundaries: [...durationMetadata.explicitBucketBoundaries] },
  });
  const expanded = meter.createCounter(expandedMetadata.name, {
    description: expandedMetadata.description,
    unit: expandedMetadata.unit,
  });
  const size = meter.createHistogram(sizeMetadata.name, {
    description: sizeMetadata.description,
    unit: sizeMetadata.unit,
    advice: { explicitBucketBoundaries: [...sizeMetadata.explicitBucketBoundaries] },
  });
  const skipped = meter.createCounter(skippedMetadata.name, {
    description: skippedMetadata.description,
    unit: skippedMetadata.unit,
  });
  const outcomeKey = getTelemetryAttributeMetadata("file_change_expansion_outcome").key;
  const typeKey = getTelemetryAttributeMetadata("git_file_change_type").key;
  const reasonKey = getTelemetryAttributeMetadata("file_change_diff_skip_reason").key;
  return {
    startExpansion: () => timing.start(true),
    completeExpansion(token, completion) {
      const timingCompletion = timing.complete(token);
      if (!timingCompletion.firstCompletion) return;
      if (timingCompletion.durationSeconds !== null)
        duration.record(timingCompletion.durationSeconds, { [outcomeKey]: completion.outcome });
      if (
        completion.outcome === "success" &&
        Number.isFinite(completion.size) &&
        completion.size >= 0
      )
        size.record(completion.size);
    },
    recordExpanded(type) {
      expanded.add(1, { [typeKey]: type });
    },
    recordDiffSkipped(reason) {
      skipped.add(1, { [reasonKey]: reason });
    },
  };
}
