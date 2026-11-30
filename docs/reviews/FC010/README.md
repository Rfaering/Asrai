# FC010 render evidence

The `edge-label` case draws a directed edge labeled `yes` between `Start` and `Finish`. [Flowchart source](edge-label.mmd)

`edge-label.svg` is the `svg` field returned by the Asrai adapter at source commit `53ba7df8788fff8d798a74915a04f04375ca0288`. The PNG shows that exact SVG at 2× scale in pinned Chromium 159.0.8154.6. [SVG output](edge-label.svg) · [Asrai diagram PNG](edge-label.png)

Run this command from the candidate checkout in PowerShell.

```powershell
'{"protocolVersion":1,"operation":"render","source":"flowchart LR\nA[Start] -->|yes| B[Finish]"}' | node src/adapter.mjs
```

`edge-label-render.png` shows the same candidate output and the FC010 result in the test explorer from trusted base `de7905f0b7148d187bee8a9541f5674e8c3ac479`. The capture script checked the report digests and waited for `Matches expectation` before taking the screenshot. [Test explorer capture](edge-label-render.png)

The reviewer ran the trusted command from that base with an absolute path to the separate candidate checkout.

```powershell
$candidate = (Resolve-Path ../fc010-implementation).Path
node factory/ci-accept.mjs --candidate $candidate --base de7905f0b7148d187bee8a9541f5674e8c3ac479 --capability FC010 --mode review
node docs/reviews/interactive/capture.mjs --candidate $candidate --report artifacts/trusted-acceptance/report.json
```

The trusted review passed 46 of 46 checks, including the accepted regressions.

- Candidate source SHA-256 `001c62e9d373c18fe31b31a6dda30018c506390943072e335b87480da6a87ebc`
- Trusted contract SHA-256 `57a99ff70f05ec401d7389a7a4b2143fcc006e7088336675f36e01310f314abe`
