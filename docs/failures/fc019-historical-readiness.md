# FC019 Foundation failure

The first hosted Foundation run for FC019 failed on 2026-12-08. Feature head `e4d800b4ada0327a040d734461a17d9287524cf2` had candidate source digest `b2fbeb8327fdc93b007e9415861543d6ae3d7ab038dbc77e25268ce30f607e50` and trusted contract digest `e2c4b9c989e1aac0f25a175ff63547a50bf410522c8d4a3af65ed1ffae9ad53a`. [Foundation job](https://github.com/Rfaering/Asrai/actions/runs/48139682069/job/147737596351) · [Factory issue](https://github.com/Rfaering/Asrai/issues/74)

Run `node --test factory/tests/backlog.test.mjs` with FC001 through FC019 in `specs/accepted.json`. The historical FC016–FC018 scenario should start with FC016 ready. Its seed removed FC016–FC018 from current acceptance and kept FC019, so backlog validation returned `FC019 accepted before its dependencies`.

The factory test now seeds the earlier capabilities by priority before simulating FC016–FC018 in order. The original failure reproduced locally on the feature head. The separate factory change preserves the production backlog and its validation.


After the correction, `npm run check` and `npm test` passed on the factory branch (72 tests) and on a local snapshot of the FC019 feature head with the correction applied (76 tests).
