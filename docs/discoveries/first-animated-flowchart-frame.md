# First animated flowchart frame

For [issue #37](https://github.com/Rfaering/Asrai/issues/37), the author describes the graph and its animation in one source document. The evaluator supplies an explicit sample time. Review becomes active at 2000 ms and keeps that state when another node becomes active.

The [animation frame specification](../../specs/animation-frames.md) defines the first source example and the executable checks. The source and expected states were authored for Asrai. Run `node --test reference/tests/animation.test.mjs` to reproduce the pinned Chromium checks with a controlled adapter.

[Issue #42](https://github.com/Rfaering/Asrai/issues/42) covers the full storyboard authoring format.
