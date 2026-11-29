# Product developer tests

Add focused `*.test.mjs` tests here as product capabilities are implemented. `npm test` runs these with the engine and factory tests. Browser-backed checks run under `reference/tests/` and the explorer’s `verify.mjs`.

Transport and fixture doubles exercise the harness. Compatibility results come from evaluating the actual candidate adapter with the trusted contract.
