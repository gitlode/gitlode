# Span aggregation follow-up material

This is existing future-work material moved from the runtime design document during B editing.
It is input to output C, not an approved implementation plan or a v0.13.0 completion gate.
The current behavior and information loss remain documented in the
[runtime design](../../design/telemetry-runtime.md#from-observations-to-a-report).

Current Scope/name aggregation and independent `single`/`distinct`/`min_max` reducers lose
duration/attribute associations and joint attribute combinations; presentation cannot recover them.
A future design should preserve OTel measurement meaning while making consumer aggregation needs
explicit. Distinguish SDK same-key updates within one Span from aggregation across completed Spans.
Evaluate bounded attribute-set aggregation versus retaining individual observations, including memory
bounds, privacy, admission and loss reporting.
