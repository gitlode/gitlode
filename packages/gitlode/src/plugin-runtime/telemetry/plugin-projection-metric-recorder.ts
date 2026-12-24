import {
  createMonotonicTiming,
  getTelemetryAttributeMetadata,
  getTelemetryMetricMetadata,
  type MonotonicTiming,
  type TelemetryAttributeValue,
  type TimingToken,
} from "@gitlode/internal-contracts/telemetry";
import type { Meter } from "@opentelemetry/api";
type ProjectionFactType = TelemetryAttributeValue<"projection_fact_type">;
export type PluginProjectionOutcome = TelemetryAttributeValue<"plugin_projection_outcome">;
export interface PluginProjectionMetricRecorder {
  startProjection(): TimingToken;
  completeProjection(
    token: TimingToken,
    factType: ProjectionFactType,
    outcome: PluginProjectionOutcome,
  ): void;
}
const token = createMonotonicTiming().start(false);
export const NOOP_PLUGIN_PROJECTION_METRIC_RECORDER = Object.freeze<PluginProjectionMetricRecorder>(
  { startProjection: () => token, completeProjection() {} },
);
export function createPluginProjectionMetricRecorder(
  meter: Meter,
  timing: MonotonicTiming = createMonotonicTiming(),
): PluginProjectionMetricRecorder {
  const operationMetadata = getTelemetryMetricMetadata("plugin_projection_operation");
  const durationMetadata = getTelemetryMetricMetadata("plugin_projection_duration");
  const operations = meter.createCounter(operationMetadata.name, {
    description: operationMetadata.description,
    unit: operationMetadata.unit,
  });
  const duration = meter.createHistogram(durationMetadata.name, {
    description: durationMetadata.description,
    unit: durationMetadata.unit,
    advice: { explicitBucketBoundaries: [...durationMetadata.explicitBucketBoundaries] },
  });
  const factKey = getTelemetryAttributeMetadata("projection_fact_type").key;
  const outcomeKey = getTelemetryAttributeMetadata("plugin_projection_outcome").key;
  return {
    startProjection: () => timing.start(true),
    completeProjection(token, factType, outcome) {
      const timingCompletion = timing.complete(token);
      if (!timingCompletion.firstCompletion) return;
      const attributes = { [factKey]: factType, [outcomeKey]: outcome };
      operations.add(1, attributes);
      if (timingCompletion.durationSeconds !== null)
        duration.record(timingCompletion.durationSeconds, attributes);
    },
  };
}
