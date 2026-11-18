import {
  createMonotonicTiming,
  getTelemetryAttributeMetadata,
  getTelemetryMetricMetadata,
  type MonotonicTiming,
  type TelemetryAttributeValue,
  type TimingToken,
} from "@gitlode/internal-contracts/telemetry";
import type { Meter } from "@opentelemetry/api";
export type ProjectionFactType = TelemetryAttributeValue<"projection_fact_type">;
export type ProjectionOutcome = TelemetryAttributeValue<"projection_outcome">;
export interface BuiltInFactProjectorMetricRecorder {
  startProjection(): TimingToken;
  completeProjection(
    token: TimingToken,
    factType: ProjectionFactType,
    outcome: ProjectionOutcome,
  ): void;
}
const token = createMonotonicTiming().start(false);
export const NOOP_BUILT_IN_FACT_PROJECTOR_METRIC_RECORDER =
  Object.freeze<BuiltInFactProjectorMetricRecorder>({
    startProjection: () => token,
    completeProjection() {},
  });
export function createBuiltInFactProjectorMetricRecorder(
  meter: Meter,
  timing: MonotonicTiming = createMonotonicTiming(),
): BuiltInFactProjectorMetricRecorder {
  const durationMetadata = getTelemetryMetricMetadata("projection_duration");
  const duration = meter.createHistogram(durationMetadata.name, {
    description: durationMetadata.description,
    unit: durationMetadata.unit,
    advice: { explicitBucketBoundaries: [...durationMetadata.explicitBucketBoundaries] },
  });
  const factKey = getTelemetryAttributeMetadata("projection_fact_type").key;
  const outcomeKey = getTelemetryAttributeMetadata("projection_outcome").key;
  return {
    startProjection: () => timing.start(true),
    completeProjection(token, factType, outcome) {
      const timingCompletion = timing.complete(token);
      if (timingCompletion.firstCompletion && timingCompletion.durationSeconds !== null)
        duration.record(timingCompletion.durationSeconds, {
          [factKey]: factType,
          [outcomeKey]: outcome,
        });
    },
  };
}
