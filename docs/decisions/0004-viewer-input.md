# 0004 · Exercise an optional viewer across the existing adapter

Proposed with [FC055](../../specs/quiet-focus.md).

The reader should be able to inspect a graph without changing its source or making a saved diagram executable. The evaluator must also avoid loading product code into the trusted browser.

Keep a small optional viewer in the product. It binds browser events, tracks the current preview and paints an inert view over the ordinary model and layout. Reuse the same event handling and painting in the adapter's replay operation. Live use needs only the current state. The history is a test input for fresh processes. No runtime server, new parser production or animation dependency is needed.

The evaluator mounts named targets from the returned order and verified geometry, records real pointer and keyboard events and passes those events as data. It compares returned snapshots to the static render. This independently checks the event policy and paint. The trusted bridge cannot prove the product's own DOM listeners are connected. Require focused developer tests and independent inspection of that binding, keyboard focus visibility and listener cleanup in the implementation PR. Website integration is a later delivery.
