# Imported 3D models — provenance (0018)

All imported models are by **Kenney** (www.kenney.nl), licensed
**Creative Commons Zero (CC0)** — free for personal, educational
and commercial use, attribution not required (credited here anyway).
License text from each kit zip is kept in `assets/licenses/`.
Downloaded 2027-01-01 from the kit pages below; license verified
per kit from its included `License.txt` before use.

Conversion: `tools/convert-models.mjs` reads the GLB files from
extracted kit folders, bakes material/colormap colours into vertex
colours, normalizes each model to a unit cube, welds duplicate
vertices, quantizes (int16 positions, int8 normals, uint8 colours,
uint16 indices) and emits base64 geometry in `host/models.js`
(generated, committed). No original GLB/texture files ship.

| Mesh kind | Name | Source file | Kit | Triangles |
|---|---|---|---|---|
| 6 | palm | `palm-detailed-straight.glb` | [Pirate Kit 2.1](https://kenney.nl/assets/pirate-kit) | 482 |
| 7 | pine | `tree_pineDefaultA.glb` | [Nature Kit 2.1](https://kenney.nl/assets/nature-kit) | 230 |
| 8 | oak | `tree_oak.glb` | [Nature Kit 2.1](https://kenney.nl/assets/nature-kit) | 196 |
| 9 | grass | `grass_leafs.glb` | [Nature Kit 2.1](https://kenney.nl/assets/nature-kit) | 36 |
| 10 | bush | `plant_bushDetailed.glb` | [Nature Kit 2.1](https://kenney.nl/assets/nature-kit) | 104 |
| 11 | hedge | `hedge.glb` | [Platformer Kit 4.1](https://kenney.nl/assets/platformer-kit) | 72 |
| 12 | flower | `flower_redA.glb` | [Nature Kit 2.1](https://kenney.nl/assets/nature-kit) | 76 |
| 13 | cactus | `cactus_tall.glb` | [Nature Kit 2.1](https://kenney.nl/assets/nature-kit) | 122 |
| 14 | rock | `rock-a.glb` | [Survival Kit 2.0](https://kenney.nl/assets/survival-kit) | 104 |
| 15 | barrel | `barrel.glb` | [Platformer Kit 4.1](https://kenney.nl/assets/platformer-kit) | 148 |
| 16 | crate | `crate.glb` | [Platformer Kit 4.1](https://kenney.nl/assets/platformer-kit) | 156 |
| 17 | container | `shipping-container-a.glb` | [City Kit Industrial 2.0](https://kenney.nl/assets/city-kit-industrial) | 402 |
| 18 | car | `sedan.glb` | [Car Kit 3.1](https://kenney.nl/assets/car-kit) | 2032 |
| 19 | streetlamp | `light-curved.glb` | [City Kit Roads 2.2](https://kenney.nl/assets/city-kit-roads) | 92 | (unused since 0019: road lamps are destructible bodies) |
| 20 | crane | `crane.glb` | [Factory Kit 3.0](https://kenney.nl/assets/factory-kit) | 564 |
| 21 | tank | `detail-tank-large.glb` | [City Kit Industrial 2.0](https://kenney.nl/assets/city-kit-industrial) | 566 |
| 22 | silo | `hopper-round.glb` | [Factory Kit 3.0](https://kenney.nl/assets/factory-kit) | 144 |
| 23 | signpost | `signpost.glb` | [Survival Kit 2.0](https://kenney.nl/assets/survival-kit) | 44 |
| 24 | fence | `fence.glb` | [City Kit Suburban 2.0](https://kenney.nl/assets/city-kit-suburban) | 88 |
| 25 | cone | `cone.glb` | [Factory Kit 3.0](https://kenney.nl/assets/factory-kit) | 66 |
| 26 | boat | `boat-row-small.glb` | [Pirate Kit 2.1](https://kenney.nl/assets/pirate-kit) | 168 |
| 27 | cloud | `rock_largeA.glb` | [Nature Kit 2.1](https://kenney.nl/assets/nature-kit) | 80 |
| 28 | cannonball | `cannon-ball.glb` | [Pirate Kit 2.1](https://kenney.nl/assets/pirate-kit) | 48 | (unused since 0019: ball is a smooth procedural sphere) |
| 29 | planter | `planter.glb` | [City Kit Suburban 2.0](https://kenney.nl/assets/city-kit-suburban) | 204 |
| 30 | pathstones | `path-stones-long.glb` | [City Kit Suburban 2.0](https://kenney.nl/assets/city-kit-suburban) | 48 |
| 31 | log | `log.glb` | [Nature Kit 2.1](https://kenney.nl/assets/nature-kit) | 200 |
| 32 | stump | `stump_round.glb` | [Nature Kit 2.1](https://kenney.nl/assets/nature-kit) | 56 |
| 33 | watertower | `water-tower.glb` | [City Kit Industrial 2.0](https://kenney.nl/assets/city-kit-industrial) | 968 |
| 34 | mushroom | `mushroom_red.glb` | [Nature Kit 2.1](https://kenney.nl/assets/nature-kit) | 48 |
| 35 | sign | `sign.glb` | [Platformer Kit 4.1](https://kenney.nl/assets/platformer-kit) | 76 |

Total: 30 models, 7620 triangles of geometry.

Notes / honest exceptions:

- `cloud` reuses Nature Kit `rock_largeA.glb` geometry rendered flat
  white and flattened (MAT_CLOUD). A verified CC0 cloud model
  (Quaternius Modular Platformer Pack, CC0 per its pack page) was
  not downloadable on 2027-01-01: its Google Drive files returned
  "Quota exceeded". Swap in a real cloud via the converter manifest
  when available.
- `barrel` / `container` models also render the corresponding
  destructible bodies (same OBB physics); all other destructible
  blocks keep the procedural chamfered-box look.
- Cannon, lamp posts (destructible), houses and structures remain
  procedural/authored — the cannon articulates (aim/recoil) and lamp
  posts are multi-body destructibles, which a single imported mesh
  would not preserve.
