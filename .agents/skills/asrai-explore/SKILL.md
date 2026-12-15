---
name: asrai-explore
description: Investigate an Asrai idea, compare alternatives or prototype a behavior so the owner can choose a direction.
---

# Explore an idea

Start with the question, example, or issue from the request or current conversation. If the topic is unclear, ask what the owner wants to explore. Read relevant architecture only when it helps answer the question. Skip queue and wiki maintenance.

1. Check existing issues, discoveries and accepted behavior for relevant work. Reuse an existing example or study where possible. Identify the decision the owner needs to make.
2. Try the smallest experiment that answers the question. For visual behavior, show a representative rendering or playable prototype. For compatibility questions, use public documentation and observed input/output from the pinned reference. Record the input, version, result and uncertainty.
3. Show what you learned, recommend a direction and explain the tradeoffs. A chat answer is enough for a lightweight exploration. Put reusable studies under `docs/discoveries/` and link their issue and documentation PR when saving to the repository. For a PR follow [risk and handoff](../../../docs/github-workflow.md#risk-and-handoff), preserving owner decisions on the direction. Explain any architecture impact there.

Stop for the owner to iterate, park the idea or take it to `/asrai-spec`. Leave capability IDs, acceptance criteria and production code for the later stages.
