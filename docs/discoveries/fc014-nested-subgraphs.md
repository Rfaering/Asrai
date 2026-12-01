# FC014 nested flowchart subgraphs

The inputs in `fixtures/flowchart/cases.json` were authored for Asrai. Mermaid 11.17.2 ran with the existing strict configuration in Playwright 1.65.1 and Chromium 159.0.8154.6. The capture records fixture, adapter, lockfile and configuration digests. The public syntax documentation describes group declarations, explicit IDs, links and local direction. [Mermaid 11.17.2 flowchart documentation](https://github.com/mermaid-js/mermaid/blob/mermaid%4011.17.2/packages/mermaid/src/docs/syntax/flowchart.md#subgraphs)

Run `npm run reference:verify` to reproduce the acceptance, model and rendered group coverage observations recorded in `reference/observations.json`. The reference adapter projects the pinned flowchart database's group member IDs into direct node membership and parent IDs. The SVG observation checks rendered cluster IDs, labels and positive rectangles. Asrai's geometry checks independently enforce containment and non-overlap on the candidate scene and actual SVG.

| Authored input | Pinned reference observation | FC014 contract |
| --- | --- | --- |
| `subgraph-nested-links` | Renders Workflow, Intake, Révision and Delivery. A top-level edge may reference a later group member. The inner check node belongs directly to Révision even when an outer statement links to it. | Preserve direct membership, group ancestry, node labels and links across groups. Draw all four labeled rectangles. |
| `subgraph-semicolon` | One-line statements under `graph TD` produce a Work cluster and a link from its member to a top-level node. | Support semicolon separation and TB normalization. |
| `subgraph-missing-end`, `subgraph-stray-end` | Validation rejects each input. | Return a structured syntax diagnostic. |
| `subgraph-endpoint`, `subgraph-direction` | Validation accepts both forms. | Return a structured unsupported diagnostic for the deferred syntax. |
| `subgraph-empty`, `subgraph-ambiguous-member`, `subgraph-id-collision`, `subgraph-duplicate-id` | Validation accepts these inputs. Discovery also observed that Mermaid assigns a node mentioned in two sibling groups to the first group and leaves the other empty. | Require nonempty groups and unambiguous node membership and IDs. |

Discovery also rendered a group whose only child was another subgraph. Both rectangles were present and the outer group's only direct member ID was the child group ID. The candidate represents this by the child's `parentId` and an empty direct node membership list for the parent.

The contract leaves group-to-group links, local directions, collapse metadata, styling, and exact reference edge routing, placement and SVG styling to future work.
