---
name: asrai-explore
description: Investigate an Asrai idea, compare alternatives or prototype a behavior so the owner can choose a direction.
---

# Explore an idea

Run the shared [architecture check](../../../docs/github-workflow.md#keep-the-architecture-wiki-current) on entry. If you save a discovery, explain its architecture impact in the PR.

Start with the question, example, or issue from the request or current conversation. If the topic is unclear, ask what the owner wants to explore. Follow the [workflow](../../../docs/github-workflow.md).

1. Check existing issues, discoveries and accepted behavior for relevant work. Reuse an existing example or study where possible. Identify the decision the owner needs to make.
2. Try the smallest experiment that answers the question. For visual behavior, show a representative rendering or playable prototype. For compatibility questions, use public documentation and observed input/output from the pinned reference. Record the input, version, result and uncertainty.
3. Show what you learned, recommend a direction and explain the tradeoffs. A chat answer is enough for a lightweight exploration. Put reusable studies under `docs/discoveries/` and link their issue and draft documentation PR when saving to the repository.

Stop for the owner to iterate, park the idea or take it to `/asrai-spec`. Leave capability IDs, acceptance criteria and production code for the later stages.
