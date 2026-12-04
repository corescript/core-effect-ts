## Observability

Effect has built-in support for structured logging, distributed tracing, and metrics. `@corescript/std` provides the logging, tracing and metric contracts with lightweight default providers; exporters such as OTLP belong to modules CS-0002 defers, so connect a `Logger` or `Tracer` of your own to your telemetry backend.
