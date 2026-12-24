---
"gitlode": minor
---

[Changed] Replaced `runtime.instrumentation` in the plugin API with OpenTelemetry's `runtime.tracer` and `runtime.meter`. Both are always available and use no-op behavior when profiling is disabled. Plugins using the previous instrumentation API must migrate, and `gitlode/plugin-api` no longer exports the `Instrumentation` or `InstrumentationSpan` types.
