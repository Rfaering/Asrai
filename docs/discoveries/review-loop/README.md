# Review loop visual study

[Watch one revision](review-loop.mp4) · [Read the proposed contract](../../../specs/animation-review-loop.md) · [Proposal #85](https://github.com/Rfaering/Asrai/issues/85)

![The marker returns from Revise to an unchecked Review along the lower lane](loop.png)

The owner selected this Asrai-authored prototype during exploration. The recording and still come from the browser study with one revision and per-pass checks off. The still shows the return at 4860 ms. The study also allowed direct approval and two revisions.

The browser used the [FC020 engine](https://github.com/Rfaering/Asrai/tree/cff8cf669c247e97e8545d39bb85c19c56a44aef/src) for layout and node transitions. The study sampled the drawn SVG paths, added route color and a moving ball, and hid Review's completion mark while changes were pending. These effects demonstrate the intended sequence. The engine at that revision rejects the offset and bent moves under plain `with handoff`.

To compare a future implementation, sample the worked source at 3150, 4860, 7270 and 8860 ms. Look for the upper outbound lane, lower return lane, bent approval path and final checks. The dark theme, controls, dimmed alternatives and progress sidebar belong to the prototype. The specification defines standalone SVG colors for the light canvas.
