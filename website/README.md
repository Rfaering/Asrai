# Asrai website

The homepage shows the accepted Issue → Review → Merged flowchart and plays its three-second Asrai storyboard on demand. The initial diagram is rendered at build time and is visible without JavaScript. Play and Replay start at 0 ms. With reduced motion enabled, playback shows discrete one-second samples. [Homepage issue](https://github.com/Rfaering/Asrai/issues/62) · [Approved milestone brief](https://github.com/Rfaering/Asrai/pull/61)

## Build and preview

Use Node.js 24.13.1 and a Git checkout with the full engine commit from [engine.json](engine.json). Run these commands from the repository root.

```sh
npm ci --prefix website --ignore-scripts
npm run build --prefix website
npm run preview --prefix website
```

Open [the local homepage](http://127.0.0.1:4173/). Rebuild after changing source files. The static output is in `website/dist/`. Set `PORT` to override the preview port.

## Engine interface

[engine.json](engine.json) pins the full merged revision of FC018 and names the passing trusted acceptance job. That merge contains the same `src/` Git tree as the reviewed PR head. The build exports the pinned Git blobs under `src/` as browser modules in `dist/engine/`. It requires the Git object locally and leaves the working-tree engine files alone. The generated site serves the pin in `engine.json`. [Merged engine change](https://github.com/Rfaering/Asrai/pull/65) · [Independent acceptance report](https://github.com/Rfaering/Asrai/actions/runs/47869348758/job/146804532254)

The website calls `execute(request)` from the pinned `src/index.mjs`, using protocol version 1. The build sends `render` with the static flowchart. In the browser, Play sends `renderFrame` with the authored storyboard and an integer `timestampMs`, then displays the returned SVG. The pinned engine determines layout and animation state. The website schedules frames, announces playback status, and styles the SVG using the pinned output's data attributes and active paint. Review those selectors when changing the pin. The site uses fixed authored source. [Protocol](../specs/protocol.md) · [Worked storyboard](../specs/animation-storyboard.md)

## Verify

```sh
npm exec --prefix website -- playwright install chromium
npm test --prefix website
```

The test command rebuilds and serves the production output at a repository-style path. Chromium checks the initial static graph, verifies the bytes of the engine modules requested by the page against the pin, and exercises Play and Replay through the exact 1000, 2000, and 3000 ms frames. It also checks the no-script fallback, Play visibility at short viewport sizes, and mobile playback on the browser clock. Set `WEBSITE_SCREENSHOTS=artifacts/website` in the environment to capture the desktop, mobile, midpoint, activation, and completion screenshots. Paths are relative to `website/`. The Actions run uploads these as `homepage-browser-evidence`.

## Deploy

The [Asrai website workflow](../.github/workflows/website.yml) builds and verifies the site on a website pull request. After owner review and merge, the owner can select GitHub Actions as the repository's Pages source and run the workflow on `main`. Leave **Publish to GitHub Pages** unchecked for a build-only run. When ready to publish, check it to deploy the verified `website/dist/` artifact to the `github-pages` environment. The workflow reports the deployed URL on the deployment job. Relative asset URLs support the default repository subpath. [GitHub Pages publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
