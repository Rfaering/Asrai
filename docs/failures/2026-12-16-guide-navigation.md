# Guide navigation could target the previous page

The [first website run for #98](https://github.com/Rfaering/Asrai/actions/runs/49895273647/job/153766717405) failed one of 25 tests at `9bf6c34` (website tree `85978691b06fe6b2c827935b85b8f92832a29fea`, FC024 pin `ee28250`). Both bent route cases passed. The keyboard test timed out waiting for the guide tiles after pressing Enter on All guides.

This was a test synchronization failure in the infrastructure. In Chromium, open Decisions, press Enter on Next guide, wait for the Animation URL, then press Enter on All guides. Delaying the hash change handler until the old link received focus reproduced the timeout. The reader replaced that link and focused the new heading before the key press reached its target.

Waiting for the destination guide’s first lesson heading after the URL change fixed the controlled reproduction. The same keyboard actions and five-second timeout still apply. The first correction passed all 25 tests with `npm test --prefix website` on Node 24.13.1. The application and engine stayed unchanged.
