## Running Effect programs

Run an Effect at the edge of your program. `Effect.runPromise` runs it to a `Promise`, `Effect.runFork` starts it as a fiber you can interrupt, and a `ManagedRuntime` runs many effects against one application `Layer`. `@corescript/std` has no platform runtime module: the platform packages that provide `runMain` are deferred, so a long-running program is a fiber that your host's lifecycle interrupts.
