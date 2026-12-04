# Third-party notices

The oracle runs the tests of [Effect](https://github.com/Effect-TS/effect)'s `effect` package, version 4.2.0, which it fetches from upstream at commit [`b16fde22dd9ade441a56c0b05006b171cf3a31a8`](https://github.com/Effect-TS/effect/tree/b16fde22dd9ade441a56c0b05006b171cf3a31a8/packages/effect/test). `adapted/` holds trimmed copies of six of them (`Cache.test.ts`, `Metric.test.ts`, `Request.test.ts`, `StackCapture.test.ts`, `Tracer.test.ts` and `typetest/schema/SchemaCompiler.tst.ts`), without the cases that import module families CS-0002 defers or APIs its deviation ledger omits, and copies of two more (`SchemaAOTCompiler.test.ts` and `SchemaAOTCompilerBuild.test.ts`) changed where the ledger changes what they assert. Effect is distributed under the following license:

```text
MIT License

Copyright (c) 2023 Effectful Technologies Inc

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
