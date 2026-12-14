# Where Fairport meets the fields

Fairport has two street directions. One follows the harbour, the other follows the surveyed blocks inland. The grid makes sense for a planned port. The conspicuous row of four sharp turns beyond the houses was an error. Two streets could meet at the planning boundary, and each counted the other as a reason to continue into the countryside.

[OpenMapTiles around Glenelg and Glengowrie](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.84/-34.9877/138.5217) shows a planned street grid near water. [Margate and Westgate-on-Sea](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#13.17/51.3787/1.374) illustrates streets meeting fields and older roads at different angles. The [UK National Model Design Code, paragraphs 19–21](https://www.gov.uk/government/publications/national-model-design-code/national-model-design-code-part-2-guidance-notes-html-accessible-version) discusses street connections and movement. Those are visual and planning references. The comparisons below show only Elsewhere data.

## North of town

| Before | After |
| --- | --- |
| [![Two grids form repeated acute turns in the fields](images/fairport-north-before.webp)](images/fairport-north-before.webp) | [![Streets stop at the last useful links and leave fields open](images/fairport-north-after.webp)](images/fairport-north-after.webp) |

`#seed=Halcyon&x=318600&y=69160&z=15.48`

The four old turns had an interior angle of about 22°. Water Way, Theatre Road, George Road and School Road still connect to the centre in both directions. A separate turning head near the eastern edge serves a footpath. The test checks that it stays.

## Bath Street

| Before | After |
| --- | --- |
| [![An empty residential spur from the A494](images/fairport-bath-before.webp)](images/fairport-bath-before.webp) | [![The A494 and neighbouring occupied streets survive the change](images/fairport-bath-after.webp)](images/fairport-bath-after.webp) |

`#seed=Halcyon&x=316512.70&y=69202.81&z=16.78`

This 115 m spur had open ground on one side and meadow on the other, with neither an address nor a connecting path. A turning circle kept it alive after subdivision. The town now drops that road and circle before drawing, routing or writing XML. The homes on Millbrook Lane still have their street. The wider camera is `#seed=Halcyon&x=318015.25&y=70963.87&z=14.20`.

## How to check the result

1. Fit the coastline and preserve the ends of public walks. Measure occupied frontage along the original street paths, including civic sites. Retain a clipped piece if the original plot corners are missing.
2. Split the local network at its actual junctions. Walk inward only along unused ends. At a two-arm return, require a short, two-way public alternative. Give acute corners a little more detour allowance. Ordinary grid corners need a shorter alternative.
3. Keep shared endpoints exact. Two roads aligned within a fraction of a degree can suffer a false split from floating-point cancellation, particularly millions of metres from the origin.
4. Check both route directions and the exported positions. The [regression tests](../tests/town-fringe.test.js) cover the original cameras, public access, clipped plots, road order and millimetre-scale endpoints.

The [street audit](../tools/street-edge-audit.mjs) uses Fairport once and three fixed draws of other inland and coastal settlements. A flag is a drive endpoint on a local way over 30 m long by open land, with no developed block along the way and no onward walking connection. A developing street can have a good reason to stop. Inspect flags before changing geometry.

| Measure across 166 towns | Earlier generator | Updated generator |
| --- | ---: | ---: |
| Empty-end flags | 326 | 0 |
| Developed streets reachable from the central road node | 82,768 | 82,781 |
| Narrow two-arm corners next to open land, under 35° | 70 | 56 |

All 82,768 previously reachable street IDs stayed reachable in this sample. The angle count is a diagnostic. It also includes junctions serving occupied blocks. A zero count for empty ends here makes no guarantee for another seed, a smaller hamlet or a large metropolitan district.

```sh
node --test tests/town-fringe.test.js
node tools/street-edge-audit.mjs --quick
node tools/street-edge-audit.mjs --details
```

For the full comparison, run that last command with the same audit file in checkouts of `89c94b5` and `8e032eb`. Compare each row by `loc`, checking the previous `active` IDs against the new set. The screenshots above use the same 1280 × 820 cameras in the offline builds `e495c06b3c` and `65b5d942ad` (first ten characters of each SHA-256).
