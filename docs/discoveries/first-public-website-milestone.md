# See how a process unfolds

Existing Mermaid users are the first audience for Asrai’s public website. Lead with how Asrai’s animation extension makes workflow status easier to understand. The visitor’s first task is to play a familiar flowchart, make one change in its source, and replay it to see the effect. [Website milestone issue #48](https://github.com/Rfaering/Asrai/issues/48)

## Accepted static baseline

Use the static source from the `review-activation` fixture. It renders three labeled nodes and two directed arrows from left to right. The accepted FC016 revision `ef8c4c6` covers this exact static baseline in independent acceptance. The diagram shows the order of the steps. [Fixture](../../fixtures/animation/cases.json) · [Acceptance evidence](https://github.com/Rfaering/Asrai/pull/57)

```text
flowchart LR
  issue[Issue] --> review[Review] --> merged[Merged]
```

## First visit

Show Issue → Review → Merged on arrival, with **Play** and a live editor prefilled with the storyboard source. When the visitor presses **Play**, a marker moves along the arrow into Review. Review becomes visibly active, and Merged ends with a completion checkmark. The visitor can change `Review` to `Peer review` or change the activation time from `2000ms` to `1800ms`, then replay from the beginning and see the updated result. [Worked storyboard](../../specs/animation-storyboard.md#worked-source)

A first visit succeeds when the visitor can explain what the motion showed about where the work was headed, which step was active, and when it finished, and can replay one working edit and point to its effect.

## Website architecture

The public website lives in `website/` in Rfaering/Asrai and has its own build and deployment. It consumes a pinned, accepted Asrai engine revision through a documented engine interface. The engine and the trusted evaluator run independently of the website and its build.

## Publication gates

- Pin the public demo to an accepted Asrai engine revision whose independent report covers timestamped node states, marker movement and the complete authored storyboard (FC016–FC018). Verify Play and replay with the pinned revision, including playback of the edited source through completion. [Acceptance state](../../specs/accepted.json) · [Playback behavior](../../specs/animation-storyboard.md#explorer-playback)
- Limit compatibility claims to the Mermaid flowchart syntax independently verified for that revision. Describe the storyboard syntax as Asrai’s animation extension. [Flowchart scope and evidence](../../specs/flowchart-core.md#compatibility-and-evidence)
- Treat integrations as separate work. When describing adoption options, list only shipped, verified integrations, derive any count from that list, and link each available setup guide.

## Follow-up after brief review

1. Build the first-visit page around the headline and accepted flowchart example.
2. Connect the storyboard, Play and live editor to the pinned engine after acceptance. Verify that label and timing edits replay visibly and that playback reaches the final checkmark.
3. Review the first-visit task with existing Mermaid users and check public syntax claims against the pinned revision’s evidence.
