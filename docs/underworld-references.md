# Underworld design references

These are design options for fictional railways. The observations describe individual examples. Use the right-hand column to review a generated place or plan a new variation. It does not track shipped features.

## London and the ground above

The [London Transport Museum](https://library.ltmuseum.co.uk/portal/Default/en-GB/RecordView/Index/108) describes the open trench construction of the first Metropolitan Railway. For a shallow alignment, allow room for excavation beneath a broad road and close it with a short-span deck. A deep line can use individual round bores, enlarging them at the platforms. [Nathan Darroch, University of York, 2012](https://etheses.whiterose.ac.uk/id/eprint/3905/) describes the relationship between railway and property in detail.

- **Chapters 2 and 3**. Many early lines followed arterial streets. Narrow rights of way could force one tube above its partner. Weight older corridors towards major roads. Give later direct links more freedom to cut across blocks at depth.
- **Chapter 4, especially §4.1**. Island platforms, cross-platform changes, over-track bridges and perpendicular lines all consume different volumes. Test the envelope of the platform cavern, bridge and inclined passage as well as the bore. Place the entrance where there is room for a shaft and connect it laterally to the railway.
- **Chapter 5**. Buildings may span a railway with foundations to either side. Keep a distinction between a building footprint, its basement and deeper supports if those data are available. A station below a tower requires a coordinated arrangement.

TfL's 2015 diagrams, collected by Ian Mansfield, cover [A–B](https://www.ianvisits.co.uk/articles/3d-maps-of-every-underground-station-ab-14630/0/), [C–G](https://www.ianvisits.co.uk/articles/3d-maps-of-every-underground-station-cdefg-14651/), [H–M](https://www.ianvisits.co.uk/articles/3d-maps-of-every-underground-station-hijklm-14683/), [N–S](https://www.ianvisits.co.uk/articles/3d-maps-of-every-underground-station-nopqrs-0/) and [T–W](https://www.ianvisits.co.uk/articles/3d-maps-of-every-underground-station-tuvw-14744/). Direct access to several galleries and image files was intermittent. The index, search excerpts and a [published selection with captions](https://www.businessinsider.com/axonometric-3d-diagrams-of-london-underground-tube-stops-2015-7) informed this review. The approach at Angel, the distributed halls at King's Cross and the separate circulation levels at Oxford Circus suggest three useful tests. Can a player find the platform after a long descent, choose a different exit at a hub and change lines below the ticket gates? The diagrams are indicative, dated and unsuitable for measuring slopes.

## Which objects should be connected?

1. **Physical railway**. [CartoMetro's London track map](https://cartometro.com/metro-tram-london/) and [OpenRailwayMap](https://www.openrailwaymap.org/) distinguish infrastructure from a passenger diagram. A branch diverges at a junction. A siding can terminate at a buffer. Two lines crossing on a map need no shared node. See [OSM railways](https://wiki.openstreetmap.org/wiki/Railways) for separate construction, disuse and abandonment states.
2. **Passenger service**. A line can share track, skip stops or split into several destinations. Derive directions and terminal names from each ordered service. Keep a closed platform in the physical representation even when the passenger map omits it.
3. **Pedestrian route**. [OSM public transport](https://wiki.openstreetmap.org/wiki/Public_transport) groups related stop objects. [GTFS Schedule](https://gtfs.org/documentation/schedule/reference/#pathwaystxt) distinguishes paths, gates, stairs and lifts between identifiable locations on different levels. Walk the passage graph independently of track connectivity. A failed lift can strand a platform even in a connected rail network.

## International variations

| Reference and observation | Generator or playtest idea |
| --- | --- |
| [Paris, RATP](https://www.ratp.fr/en/discover/heritage/vaulted-ceilings-stations) contrasts reflective tiled vaults with beam decks just below the road. | Select the roof section from available cover. Let pale tiles carry light into recesses. |
| [Moscow, Komsomolskaya](https://www.mos.ru/upload/documents/files/940/welcome_small_block_en%282%29.pdf#page=22) uses stone, decorative arches and suspended lights. | Repeat bays along a high central aisle with openings into lower platform aisles. |
| [New York Transit Museum](https://www.nytransitmuseum.org/wp-content/uploads/2023/09/Deep-Dive-IND-Tour-Backgrounder.pdf#page=2) documents four-track express corridors. | Give local and express stops different platform arrangements on a common corridor. |
| [Tokyo Metro](https://www.tokyometro.jp/en/subwaymap/index.html) identifies stops by line and sequence. | Show a short, colour-independent line code beside the name at every turn. |
| [Berlin U7](https://www.visitberlin.de/de/Architektur-Berliner-U-Bahnhoefe) links materials and ornament to districts. | Repeat metal-clad posts in industrial areas and introduce ceramic bands in older centres. |
| [Stockholm, Stadion](https://www.visitstockholm.com/o/stadion-subway-station/) has painted cavern walls. | Vary the exposed rock silhouette above a predictable clear walking width. |
| [Hong Kong MTR](https://www.mtr.com.hk/archive/ch/pdf/tuen-ma-line-passenger-guide.pdf#page=2) illustrates transfers on the same platform level. | Connect selected directions directly across an island. Test the reverse journey separately. |
| [Seoul, Gangnam](https://english.seoul.go.kr/wp-content/uploads/2025/01/2025-Tourist-guidebookENG.pdf#page=30) combines shopping and transit underground. | Place shuttered shops along a public passage before fare gates. |
| [Shanghai](https://english.shanghai.gov.cn/en-CIIE2025Service-Transport/20251013/1ad384ca5970412e81e83f2105a351f2.html) links an exhibition centre to airport and rail arrivals. | Draw high-demand lines to actual distant destinations and give event exits generous holding space. |
| [Beijing Line 8](https://english.beijing.gov.cn/travellinginbeijing/hotroutes/202407/t20240730_3762898.html) follows the historic axis and echoes it in station design. | Share a motif between stations that serve a civic avenue. |
| [Budapest M1](https://bkk.hu/static/archive/2012/08/M1.pdf#page=6) retains its early route and includes a later extension. | Preserve the older trunk and mark the change of era at an extension joint. |
| [Madrid, Chamberí](https://www.museosmetromadrid.es/wp-content/uploads/2024/11/ficha-chamberi.pdf#page=1) was a curved station below a square that later closed. | Leave a curved ghost platform beside a through route. |
| [Singapore LTA](https://www.lta.gov.sg/content/dam/ltagov/who_we_are/statistics_and_publications/books/pdf/Circle_Line_Book.pdf#page=89) describes shelter functions and standby power. | Reserve service rooms for generators near shelter spaces and change the emergency lighting where power survives. |
| [Dubai RTA](https://www.rta.ae/links/magazine/salama220_en.pdf#page=10) documents recurring elemental themes. | Let a small family of material and lighting palettes recur across a modern extension. |
| [Montréal STM](https://encommun.stm.info/wp-content/uploads/2017/09/ncc_metro_2016_histoire.pdf#page=15) pairs individual architecture with a common sign system. | Vary entrance silhouettes and overhead galleries while retaining sign positions. |
| [Prague, Českomoravská](https://www.dpp.cz/en/company/news/detail/342_3284-new-design-and-technology-ceskomoravska-after-reconstruction) gained glass cladding on its existing frame. | Let gaps in new panels expose the previous fabric and old fixing points. |
| [Kyiv, Arsenalna](https://kyivmetro.org/en/m1-line/arsenalna/) descends in two stages beneath a hill. | Break the descent with an intermediate hall. Track depth below local terrain separately from track elevation. |
| [Washington, WMATA](https://www.wmata.com/content/dam/wmata-com/migrated-assets/business/real-estate/upload/station-area-planning-guide-october-2017.pdf#page=6) illustrates a coffered concrete vault. | Use a broad unobstructed span with structural ribs legible in silhouette. |

All patterns above can be generated from fictional geography. No reference artwork, track coordinates, real route names or network datasets are needed as runtime assets.
