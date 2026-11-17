# Telemetry Design

## Purpose and reading path

gitlode uses telemetry to help its developers find and investigate performance problems in the
product code. A profile should help distinguish how much work a run performed from how costly that
work was, and identify which operation deserves closer investigation. It supplies evidence for that
investigation; it does not automatically identify a bottleneck or prescribe a code change.

This document explains the overall design and the concepts needed to read the rest of the telemetry
documentation. Start with the [product architecture](architecture.md) and
[execution flow](execution-flow.md) if the extraction pipeline is unfamiliar. No prior knowledge of
gitlode's telemetry implementation is required here.

For a first reading, follow this sequence. Each document also serves as a direct entry for its topic.

| Read                                            | Question it answers                                                      |
| ----------------------------------------------- | ------------------------------------------------------------------------ |
| This design overview                            | What is telemetry for, and why is it organized this way?                 |
| [Instrumentation](telemetry-instrumentation.md) | Which product work is observed, and what do measurement boundaries mean? |
| [Runtime](telemetry-runtime.md)                 | How do observations become a report, including when collection fails?    |
| [Profile interpretation](../profiling.md)       | How should I read the output and its limitations?                        |
| [Development](telemetry-development.md)         | Where do I start when changing operations, recording, or collection?     |
| [Verification](telemetry-verification.md)       | What evidence establishes correctness and non-interference?              |

## From product work to a profile

Telemetry observes the extraction path that gitlode already executes. Here, product work means
gitlode's repository reading, fact extraction, projection, and output; a product operation is a
particular piece of that work, such as writing a record. These are ordinary descriptions, not names
of additional components. The same operations run with profiling enabled or disabled.

Instrumentation is the code that observes this work. An operation owner is the component whose
control flow determines when the operation starts, completes, or fails. It uses helpers to manage
span lifetimes and domain recorders to translate operation-specific measurements into metrics.
A recorder is a recurring gitlode implementation pattern, explained
[below](#domain-recorders-connect-operations-to-metrics), rather than an OTel type or one shared class.

OpenTelemetry (OTel) supplies the tracing and metrics API used by that instrumentation and the SDK
used to collect it. gitlode supplies the product-specific observations and local profile behavior.

As described in the [execution flow](execution-flow.md#preparing-executing-and-completing-a-run),
repository work runs in a worker thread, while the main thread coordinates the invocation and
presentation. Telemetry recording and collection happen in the worker; the main thread receives the
report and renders the profile to stderr. Both sides participate in telemetry: this is an execution
boundary, not a division between product code and telemetry code.

```mermaid
flowchart LR
  P["Product operation"] --> I["Owner's instrumentation: helpers and recorders"]
  I --> A["OTel API: Tracer and Meter"]
  A --> N["Disabled: no-op behavior"]
  A --> S["Enabled: worker-owned OTel SDK"]
  S --> C["Local collection and aggregation"]
  C --> R["ProfileReport"]
  R --> V["Main thread: profile presentation"]
```

The arrows show the observation path, not additional extraction stages. The product still supplies
facts and records through its normal pipeline. `WorkerTelemetrySession` selects and owns the
telemetry runtime for one worker run. In enabled mode, completed spans are aggregated locally and
metrics are collected during finalization. The worker returns an SDK-independent `ProfileReport`,
which presentation turns into the profile display. Application resource disposal precedes the end
of the run span; telemetry collection and shutdown follow it.

Profiling disabled uses no-op API objects and no-op domain recorders: callers use the recording
interfaces, but no measurements are collected. Initialization failure selects
degraded no-op behavior so extraction can continue. Collection failures can instead leave a partial
report with diagnostics. These are different states: no report is not the same as a successfully
collected empty report. The [runtime contract](telemetry-runtime.md) explains their exact behavior.
The CLI currently displays a profile only for a successful, non-quiet run.

The local profile is an aggregate, not a stored trace. It keeps useful totals, counts, distributions,
and bounded explanatory attributes; it does not retain individual spans, their parent relationships,
or raw histogram samples. External export is not implemented. This makes collection and output
manageable, at the cost of losing details needed for some diagnostic questions.

## Basic concepts in gitlode

### Spans describe operation lifetimes

A `Tracer` creates spans. A span represents one bounded operation with a start, an end, attributes
(named values describing the operation), and status. For example,
`gitlode.extract` describes extraction from planning through output close and result construction.
An error status describes the observed operation's outcome, not necessarily a new application
failure introduced by telemetry.

A span can also describe consumption of a logical stream. `gitlode.projection` remains open across
iterator calls, including waits while its consumer writes output. Its duration therefore differs
from time spent mapping facts to records. Parent and child relationships express causality; they
do not partition elapsed time into exclusive costs. The
[instrumentation guide](telemetry-instrumentation.md#connecting-product-work-to-observations)
connects these lifetimes to the pull-driven pipeline.

### Metrics describe repeated work

A `Meter` creates named instruments. A counter adds quantities, such as the number of records
successfully written. A histogram records samples, such as the duration of each output write; the
collected result describes their count, sum, range, and configured buckets rather than preserving
each sample. Attributes distinguish bounded categories of observations.

These signals answer complementary questions. A long extraction span shows an elapsed interval;
a successful-record count gives work volume; write-duration samples describe the cost of sink calls.
They can help distinguish a larger workload from more expensive operations. Their durations may
overlap, so they cannot simply be added into a runtime budget. Different observations can also
cover different successful or failed attempts; their recording boundaries must be checked before
comparing their counts or calculating a per-operation cost.

### Domain recorders connect operations to metrics

Throughout these documents, a domain recorder means an operation-specific object that holds metric
instruments and exposes recording methods in that operation's vocabulary. Its factory receives a
`Meter` and creates the needed counters and histograms in advance. For example, the extraction
pipeline's recorder handles accepted-commit counts and output-write measurements; other owners have
their own recorder interfaces and factories.

The owner calls those methods at the appropriate points in its control flow. The recorder supplies
the cataloged instrument names, attributes, units, and timing mechanics. It does not execute the
product operation, collect the whole run's telemetry, or build `ProfileReport`. No-op implementations
provide the same operation-specific recording interface when profiling is disabled.

The term names this shared pattern, not a common `Recorder` base type.
The [ownership design choice](#keep-recording-decisions-with-the-operation-owner)
explains why application control flow and recording mechanics remain separate.

### Context carries causal relationships

OpenTelemetry `Context` carries the active span and other context values through instrumented work.
It is distinct from an operation's input data and from its attributes. A child operation can use the
active context or an explicit parent context to establish its relationship to other work.

This distinction matters for asynchronous code. The iterator that happens to request a value should
not accidentally determine the intended parent of every connected stream. gitlode explicitly makes
traversal and projection siblings under extraction. Its iterable helper activates a stream's context
while calling the source iterator, without making downstream consumer work a child of that stream.
The SDK-side context manager supports asynchronous propagation on the enabled path; no-op mode does
not install that manager. See the [session contract](telemetry-runtime.md#worker-telemetry-session)
for existing-manager and disabled-mode behavior.

### Instrumentation scope identifies the recording source

An instrumentation scope identifies who supplies instrumentation, using a name and optional version.
For example, `gitlode.extraction` identifies core extraction instrumentation, while a plugin normally
receives its package name and version. This is separate from an observation name such as
`gitlode.output.write.duration`, and from attributes describing an observed operation.

The profile groups observations by scope. That grouping is not execution order, a call tree, or a
separate run for each scope. Two registrations of the same plugin package intentionally share its
scope. The [scope policy](#instrumentation-scopes) defines the concrete identities.

## Telemetry domains

Telemetry has its own division of responsibilities across the product's source domains. This view
groups code by its role in measurement, rather than by package or directory. For example, domain
recorders share one role here even though their implementations live beside different operation
owners. The product's extraction, Git, output, and plugin components are condensed into operation
owners so the telemetry boundaries remain visible.

### Responsibilities

| Domain in this view                      | Owns                                                                                        | Boundary                                                                                 |
| ---------------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Operation owners                         | Product control flow and the points at which work starts, completes, or fails               | Use recording contracts without selecting collection implementations                     |
| Domain recorders                         | Translate operation-specific outcomes into metrics, using instruments created in advance    | Do not execute product work or collect the run's report                                  |
| Tracing helpers                          | Reusable span, context, and iterator lifecycle mechanics                                    | Depend on the OTel API; generic helpers do not own gitlode observation names or policies |
| OTel API                                 | The tracing, metrics, and context contracts used for recording                              | Lets callers use enabled or no-op behavior without depending on SDK implementations      |
| OTel SDK                                 | Providers and the tracing/metric collection machinery behind the API                        | Is selected and owned by worker execution, not by instrumented product code              |
| gitlode telemetry contracts              | Observation vocabulary, metadata, collection policy, and the SDK-independent report model   | Share product-specific meaning across recording, collection, and presentation            |
| Local collection and report construction | gitlode's span aggregation, metric conversion, diagnostics, and report assembly             | Retain bounded evidence and produce `ProfileReport` rather than exposing SDK objects     |
| Runtime composition                      | Select enabled/no-op behavior, supply instrumentation, and own telemetry resource lifetimes | Connect the contracts to implementations for a worker run                                |
| Profile presentation                     | Interpret the report for display                                                            | Consume report data and shared identifiers without SDK or collector dependencies         |

### Dependencies and composition

Node colors and shapes follow [domain design](domain-design.md): blue stadiums represent contracts,
orange subroutine boxes implementations, green rounded rectangles policy or orchestration, purple
rectangles application boundaries, and gray hexagons generic foundations. Operation owners and
domain recorders are classified by their control-flow and recording-policy roles in this view;
their source implementations remain distributed across product domains.

Subgraphs distinguish product-specific recording, shared gitlode support, the external OTel
framework, and application runtime/presentation. Sharing does not imply generic behavior:
telemetry contracts contain gitlode-specific vocabulary and policy, while generic tracing helpers
remain independent of them. The node styles preserve that distinction within the shared group.
Groups are explanatory, not packages, execution threads, or permission to depend on every member.
For example, presentation runs on the main thread while collection runs in the worker.

Arrow styles also follow the focused dependency view in that document:

- solid arrows point from a consumer to a contract or mechanism it depends on;
- dashed arrows point from an implementation to the contract it implements; and
- thick arrows show runtime composition selecting or constructing the target.

Dependencies include both type-level knowledge and runtime use. The diagram shows the principal
telemetry boundaries, not every dependency or direct source import. Arrows do not show execution
order or measurement delivery. The
[observation path](#from-product-work-to-a-profile) and
[runtime overview](telemetry-runtime.md#runtime-overview) describe those flows.

```mermaid
flowchart TB
  subgraph Recording["Product-specific recording"]
    O("Operation owners")
    R("Domain recorders")
  end
  subgraph Application["Application runtime and presentation"]
    X("Runtime composition")
    L[["Local collection and report construction"]]
    V["Profile presentation"]
  end
  subgraph Shared["Shared gitlode support"]
    C(["gitlode telemetry contracts"])
    H{{"Generic tracing helpers"}}
  end
  subgraph OTel["OpenTelemetry"]
    A(["OTel API"])
    S[["OTel SDK"]]
  end

  classDef contract fill:#dbeafe,stroke:#2563eb,color:#172554
  classDef implementation fill:#ffedd5,stroke:#ea580c,color:#431407
  classDef policy fill:#dcfce7,stroke:#16a34a,color:#052e16
  classDef boundary fill:#f3e8ff,stroke:#9333ea,color:#3b0764
  classDef foundation fill:#f3f4f6,stroke:#6b7280,color:#111827

  class A,C contract
  class S,L implementation
  class O,R,X policy
  class V boundary
  class H foundation

  O --> R
  O --> H
  O --> A
  O --> C
  R --> A
  R --> C
  H --> A
  C -->|configured tracing bindings| H
  S -.-> A
  L --> S
  L --> C
  V --> C
  X ==> R
  X --> A
  X --> C
  X ==>|enabled| S
  X ==>|enabled| L
```

The API-to-SDK distinction is central: the SDK implements the API contracts, while operation owners,
recorders, and helpers use those contracts. Recording through an SDK-backed `Tracer` or `Meter`
does not give its caller a dependency on SDK implementation types. The local processor and reader
do depend on SDK extension points; presentation needs only the shared report contract. The local
collection node includes both SDK-facing adapters and SDK-independent report logic, so its SDK
edge does not imply that every module represented by that node imports the SDK.

Runtime composition creates the enabled providers and collectors, supplies API objects to
instrumented collaborators, and selects the domain recorder implementations. On the disabled path
it supplies no-op behavior without loading the enabled backend. `WorkerTelemetrySession` owns that
selection and finalization boundary; the SDK-dependent implementation stays behind it. The thick
edges summarize these responsibilities, not a single factory that constructs every object directly.

The contracts node also groups several responsibilities rather than prescribing one interface for
all consumers. A recorder reads observation metadata and timing support; a collector reads retention
policy and report definitions; presentation reads report definitions and shared identifiers.
gitlode-specific tracing bindings combine catalog policy with generic helpers. The generic helpers
remain independent of that policy.

The generic DAG algorithm is omitted from the operation-owner node's OTel dependencies: it exposes
independent observation hooks, and the Git implementation supplies the telemetry binding. Likewise,
the diagram describes instrumented implementations, not additional telemetry requirements on stable
ports such as `GitAdapter`. These boundaries are explained below in
[product ports and algorithms](#preserve-product-ports-and-generic-algorithm-boundaries).

For the concrete placement of these responsibilities, follow
[source and dependency boundaries](telemetry-runtime.md#source-and-dependency-boundaries).
[Domain design](domain-design.md) remains the authority for package/domain charters and source-import
rules. This telemetry view explains the responsibilities those source boundaries protect.

## Design choices and their trade-offs

### Use the OTel API for recording, and keep the SDK in execution

The OpenTelemetry API supplies the tracing and metric contracts used by instrumented code. The SDK
provides the concrete providers, processors, readers, and context management used to collect those
observations. gitlode configures these pieces in worker execution rather than exposing SDK machinery
through product interfaces.

This boundary lets a product operation use the same `Tracer` or `Meter` contract with enabled or
no-op behavior. It also lets collection change without requiring product ports to describe a
particular processor or report builder. gitlode still owns its observation vocabulary, recording
semantics, collection policy, and presentation: using OTel does not determine which product work
should be measured or what the local profile preserves.

### Keep recording decisions with the operation owner

The operation owner knows when an attempt starts and which effects completed. A domain recorder
translates those decisions into cataloged metrics using instruments created in advance. The owner
retains application control flow; the recorder does not run the operation or decide how its failure
should affect extraction.

For example, `ExtractionPipeline` records a successful output record only after `OutputSink.write`
resolves. The writer separately records bytes after underlying writes succeed. A later failure can
therefore leave recorded bytes without a successful record for that sink call. These are observations
of different effects, each with a local owner. Keeping that distinction explicit makes measurement
meaning reviewable when product code changes.

### Preserve product ports and generic algorithm boundaries

`GitAdapter` and `LineDiffCalculator` express product capabilities. Their implementations can record
their own internal work without adding telemetry parameters to those stable ports. Composition
supplies instrumentation to the implementation that needs it.

The generic DAG algorithm is a further boundary: it exposes Git- and OTel-independent observation
hooks for graph-work evidence; the Git implementation binds those hooks to gitlode's OTel
observations. This keeps gitlode-specific names and collection policy out of the generic algorithm.
The trade-off is that maintainers must
follow both the operation owner and its binding when tracing an observation to its source. The
[source boundaries](telemetry-runtime.md#source-and-dependency-boundaries) document those locations.

### Use metrics for high-frequency work and spans for logical structure

Recording a separate leaf span for every record, blob, or diff would multiply tracing work with
repository size. gitlode instead uses counters and histograms for that repeated work, reserving spans
for meaningful operation and stream boundaries. Shared helpers handle span lifecycle; domain
recorders handle repeated measurements.

This preserves work volume and distributions without retaining a per-item history. It also limits
what can be reconstructed: a slow individual item cannot be identified from an aggregate alone.
The [signal policy](telemetry-instrumentation.md#signal-selection) defines the boundaries and explicit
exceptions, such as cataloged external-command spans.

### Bound retained detail and make loss visible

Observation names and attributes use cataloged, bounded vocabulary. Paths, object IDs, raw errors,
and arbitrary configuration are not diagnostic dimensions to record by default. Local collection
also limits retained groups and details and reports partial or unavailable evidence explicitly.
These policies constrain sensitive data exposure and retained report size.

They do not imply a global bound on every runtime allocation: for example, the report's metric-point
limit is applied after SDK collection. Nor does a complete report retain every original relationship.
Span attributes are summarized independently of duration, and individual duration/attribute
associations cannot be recovered. Read the [collection contract](telemetry-runtime.md#local-collection)
and [report contract](telemetry-runtime.md#profile-report-and-presentation) before treating missing
data as zero or using aggregates to support a more specific claim.

## Behavioral invariants

Telemetry is observational. Its configuration, absence, internal lifecycle failure, or collection
limit must not change:

- extracted facts, records, JSON schema, or JSONL serialization;
- traversal, filtering, range, deduplication, or checkpoint semantics;
- plugin-produced extension values;
- output ordering guarantees;
- application result classification or exit behavior; or
- disposal of application-owned resources.

Enabling profiling must not select a different extraction path. Representative JSONL output must
be compared with profiling disabled and enabled as part of equivalence verification.

The profile display itself is not a stable machine-readable format. Its durable requirement is to
retain useful diagnostic evidence for phase cost, Git access, traversal efficiency, diff and blob
work, projection, plugins, output, fallback decisions, and errors. Detailed compatibility with the
display layout is not a goal. Observational behavior does not mean zero overhead; empirical timing
results remain workload-specific evidence, not runtime design guarantees.

## API boundary

Instrumented code uses types from `@opentelemetry/api` directly:

- `Tracer` and `Span` for tracing;
- `SpanOptions`, `Context`, attributes, events, and status;
- `Meter`, `Counter`, and `Histogram` for metrics; and
- OpenTelemetry no-op behavior when profiling is disabled.

gitlode must not retain reduced copies of these contracts or a custom no-op tracing abstraction.
OpenTelemetry SDK types, providers, processors, readers, exporters, and context-manager
implementations must not appear in product, adapter, DAG, or plugin contracts.

Domain-specific metric recorders are permitted. They express application observations and own
pre-created instruments; they are not replacements for the OpenTelemetry metrics API.

## Instrumentation scopes

Core scopes are stable, low-cardinality identifiers:

- `gitlode.execution`
- `gitlode.extraction`
- `gitlode.dag`
- `gitlode.git`
- `gitlode.line_diff`
- `gitlode.plugin_runtime`

A plugin receives a tracer and meter scoped to its package name and version when available. If a
stable package name cannot be resolved, the host uses a bounded fallback of
`gitlode.plugin.<namespace>`. Registering the same package under multiple namespaces intentionally
uses the same package scope. Namespace must not be added as a metric attribute solely to
distinguish those registrations.

## Where to read next

Continue with [instrumentation](telemetry-instrumentation.md) to connect these concepts to product
operations and their recording boundaries. Exact observation names, attributes, units, and buckets
live in the [observation catalogs](telemetry-instrumentation.md#observation-catalog-rules); they are
reference material, not a prerequisite to reading the overview.
