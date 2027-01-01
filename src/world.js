import { shireDestinations } from './shire-survey.js';
import { isShire, shireBridges } from './shires.js';
import { formationFeatures, formationMarker } from './form-survey.js';
import { formationAt, formationWater, formationsIn, formationById, formationSection, formationExamples, formationRoute, subsurfaceAt } from './landforms.js';
import { seafloorAt, hydrothermalVentsIn } from './bathymetry.js';
import { rockClimate } from './tectonics.js';
import { parentMaterial } from './material.js';
import { islandAt, islandsIn, islandSample, islandDestinations, onIslandShelf } from './isles.js';
import { sedimentCoast, coastalDestinations, depositAt, distributaryAt } from './sediment.js';
import { damsIn, findHydroStation, hydroDestinations } from './hydropower.js';
import { lowlandFrame, reclaimedCoast, pumpedRoute, lowlandDestinations } from './lowlands.js';
import { workingPort, portDestinations } from './port.js';
import { universityDestinations } from './university.js';
import { karstIn, karstDestinations, karstAt, primaryKarst } from './karst.js';
import { waterscapesIn, waterscapeAt, sampleWaterscape, waterscapeDestinations } from './waterscapes.js';
import { canyonIn, canyonDestinations, canyonAt, primaryCanyon } from './canyons.js';
import { abbeyDestinations } from './abbey.js';
import { utilitiesIn, utilityAt, primaryUtilities, utilityDestinations } from './utilities.js';
import { ghostAt, ghostTownsIn, primaryGhostTown, ghostDestinations } from './ghost.js';
import { hillsideHomes } from './hillside-home.js';
import { cityLevels, interchangeTour } from './interchange.js';
import { undergroundDiagram, undergroundNetwork, undergroundWindow, undergroundEntrance } from './underworld.js';
import { GENERATOR_ID } from './revision.js';
import { seedToken } from './world-depth/seed.js';
import { BuiltGround, elevationProfile, builtFeature } from './grade.js';
import {hillsideAt} from './countryside.js';
import {earthworkAt} from './road-verge.js';
import { DisplayCache } from './display.js';
import { landmarkProgramme } from './landmarks.js';
import { facilitiesIn, facilitiesFor, facilityReservations } from './facilities.js';
import { airportsIn } from './aviation.js';
import { languageAt, languageCell, languages, languageList, languageRegions } from './languages.js';
import {
  hash,
  LRU,
  dist,
  dist2,
  segDist2,
  bounds,
  inside,
  hits,
  pad,
  centerBox,
  point,
  clamp,
  contains,
  overlaps
} from './math.js';
import { habitatAt, regionAt } from './habitat.js';
import { wildernessDestinations } from './wilderness.js';
import { terrainRaster, biomeDestinations, summits, climatePoint } from './relief.js';
import { nearby } from './search.js';
import { coastalPlaces, coastBelt, waterfront, passengerFerries } from './coast.js';
import { populateMetro, metroLayout, cityExamples, metroLandmarks, metroUniversity } from './metro.js';
import { makeGeography, coastalWater, continentalField } from './geography.js';
import { sheets, land, protectedAreas } from './terrain.js';
import { civicPlace, politicalMap, countryAt, countriesIn, regionalSeas } from './politics.js';
import {
  makeBasin,
  rivers,
  waterfalls,
  waterfallDestinations,
  watercourseAt,
  riverProfile,
  traceRiver,
  terrainAt
} from './drainage.js';
import { contextAt, supportsMeadow } from './landscape.js';
import {
  site,
  findSites,
  townSpeeds,
  regionalCities,
  footprint,
  transport,
  anchors,
  pitches,
  scenicRoads
} from './network.js';
import { roadRelief } from './climbs.js';
import { gradedSections, profileRoad, streetFrontage } from './pass-grade.js';
import { townMargin } from './fringe.js';
import { circleStreets, reserveCircles, joinCircles } from './circle-streets.js';
import { planTown } from './city.js';
import { blockCacheKey, corridorIndex, reserveCorridors, develop, zone, roadsideZones } from './blocks.js';
import { countryside, cultivatedLand, mayReachFarm, woodlandClearings } from './country.js';
import { holdingSurvey, isolatedSurvey, outlyingHoldings } from './outskirts.js';
import { sections, splitBridges, lakesideStreets, physicalMainlines, mainlineTurnouts } from './topology.js';
import {
  streetDetails,
  busPlatforms,
  stationReach,
  riverWalks,
  stationPassage,
  passageRadius
} from './detail.js';
import { profiles, placeName, facilityName } from './names.js';
import { railReach, railBoarding, railwayServices } from './rail-platforms.js';

// Refine the actual coast at both administrative anchors and settlements.
// A town takes precedence when both anchors fall in the same coarse cell.
function atlasSites(borders, towns) {
  const countries = borders.filter(f => f.tags.place === 'country').map(f => ({ id: f.id, p: f.p[0] }));
  return { sites: countries.concat(towns), hidden: new Set() };
}

export const VERSION = '1.4.0';
export const metersPerPixel = z => 100000 / 2 ** z;
export const chunkSize = z => Math.pow(2, Math.max(8, 25 - Math.floor(z)));
export function createWorld(seed = 'Halcyon', options = {}) {
  return new World(seed, options);
}
// Include a stroke margin at map scale and the bore width at street
// scale. A segment can cross the window with both endpoints outside it.
// Keep complete routes and their original ordering when any span hits.
function trackInWindow(points, box, zoom) {
  const [west, north, east, south] = pad(box, Math.max(7, 5 * metersPerPixel(zoom)));
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if ((a[0] < west && b[0] < west) || (a[0] > east && b[0] > east) ||
        (a[1] < north && b[1] < north) || (a[1] > south && b[1] > south)) continue;
    // Project the rectangle on the normal of the segment. Together
    // with its x and y bounds these are all separating axes.
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const lo = dx * ((dx > 0 ? north : south) - a[1]) - dy * ((dy > 0 ? east : west) - a[0]);
    const hi = dx * ((dx > 0 ? south : north) - a[1]) - dy * ((dy > 0 ? west : east) - a[0]);
    if (lo <= 0 && hi >= 0) return true;
  }
  return false;
}

export class World {
  constructor(seed = 'Halcyon', options = {}) {
    this.seed = String(seed);
    this.s = hash(this.seed);
    const lakeStage = options.lakeStage ?? 'current';
    if (!['low','current','high'].includes(lakeStage)) throw new RangeError('Invalid lake stage');
    Object.defineProperty(this,'lakeStage',{value:lakeStage, enumerable:true});
    this.earth = makeGeography(this.s);
    this.oceanName = placeName(1, this.s + 52) + ' Ocean';
    this.straitName = placeName(2, this.s + 174) + ' Sea';
    this.basin = makeBasin(this);
    this.grade = new BuiltGround(this);
    this.version = VERSION;
    this.generatorId = GENERATOR_ID;
    const cache = clamp(options.cacheScale ?? 1, 0.04, 5);
    this.displayBlocks = new DisplayCache(cache);
    for (const [id, n] of Object.entries({
      expressways: 48,
      drainage: 38500,
      fallCells: 48,
      // At zoom 4 even a small pan used to evict the first visible tiles
      // before finishing a wide screen. Keep one atlas view plus its edges.
      cultures: 1680,
      countries: 1500,
      seaLabels: 768,
      provinces: 130,
      frontiers: 5600,
      peaks: 6200,
      ridges: 1820,
      reserves: 520,
      urbanCover: 21,
      avenues: 4700,
      campuses: 84,
      relief: 420,
      formations: 26,
      ghosts: 192,
      utilities: 96,
      landformCells: 1200,
      limestone: 2048,
      canyonCells: 2048,
      floodplainCells: 2048,
      places: 19800,
      conurbations: 9,
      railSurveys: 4,
      stationEntries: 512,
      shorelines: 40,
      ferries: 256,
      subdivisions: 3,
      wards: 280,
      shapes: 1400,
      routes: 5800,
      passGrades: 72,
      hillCorridors: 16,
      atlasRoads: 1200,
      hydro: 950,
      impoundments: 840,
      powerAreas: 384,
      brooks: 110,
      atlasSheets: 1440,
      atlasChannels: 2300,
      sheets: 620,
      poolRims: 256,
      waterBodies: 16384,
      towns: 83,
      blocks: 2800,
      fields: 1350,
      fieldCuts: 5600
    }))
      this[id] = new LRU(Math.ceil(n * cache));
  }
  clear() {
    this.grade.clear();
    this._lithosphere = null;
    this._hotspots = this._abyss = this._abyssLast = null;
    this._landformCell = null;
    this._limestoneCell = null;
    this._canyonCell = null;
    this._floodplainCell = null;
    this._ghostCell = null;
    this._utilityCell = null;
    this._hydroCell = null;
    for (const v of Object.values(this)) if (v instanceof LRU) v.clear();
  }
  get home() {
    return site(this, 0, 0, 0);
  }
  region(x, y) {
    const island = islandAt(this, x, y);
    if (island) return island.name;
    if (dist2([x, y], this.earth.bay.p) < 35500 ** 2) return 'Pacific coast';
    if (dist2([x, y], this.earth.ocean.p) < 1400000 ** 2) return 'Open ocean';
    return profiles[regionAt(this, [x, y]).k].name;
  }
  languageAt(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError('Expected world coordinates');
    return languages[languageAt(this, [x, y])];
  }
  countryAt(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError('Expected world coordinates');
    return countryAt(this, [x, y]);
  }
  countriesIn(b) {
    if (
      !Array.isArray(b) ||
      b.length !== 4 ||
      !b.every(Number.isFinite) ||
      b[0] >= b[2] ||
      b[1] >= b[3] ||
      b.some(x => Math.abs(x) > 2 ** 40) ||
      Math.max(b[2] - b[0], b[3] - b[1]) > 34800000
    )
      throw new RangeError('Expected a finite regional window');
    return countriesIn(this, b);
  }
  languageRegions(b, z = 7) {
    return languageRegions(this, b, z);
  }
  shireDestinations(origin) {
    if (origin && (!Array.isArray(origin) || origin.length !== 2 || !origin.every(Number.isFinite)))
      throw new TypeError('Expected a village search origin in world metres');
    return shireDestinations(this, origin);
  }
  languageDestinations() {
    if (this._languageDestinations) return this._languageDestinations;
    const chosen = new Map(),
      consider = t => {
        if (!t) return;
        const lang = languages[t.l];
        if (chosen.has(lang.code)) return;
        chosen.set(lang.code, {
          name: t.name,
          region: lang.name + ' · ' + lang.native,
          p: t.p,
          k: t.k,
          l: t.l,
          language: lang,
          z: t.metro ? 13.91 : 15.2,
          icon: 'town'
        });
      };
    consider(this.home);
    for (const t of coastalPlaces(this)) if (t.metro) consider(t);
    const done = () => chosen.size === languageList.length;
    const pitch = pitches[0];
    // Search a bounded number of regional anchors and prove every jump by
    // locating an actual generated city in the requested language.
    for (let r = 0; r <= 56 && !done(); r++) {
      for (let i = -r; i <= r; i++)
        for (let j = -r; j <= r; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          const cell = languageCell(this, i, j),
            code = languages[cell.l].code;
          if (chosen.has(code)) continue;
          const [x, y] = cell.anchor.map(u => Math.round(u / pitch));
          for (const [dx, dy] of [
            [0, 0],
            [0, -1],
            [0, 1],
            [1, 0],
            [-1, 0],
            [1, -1],
            [1, 1],
            [-1, -1],
            [-1, 1]
          ]) {
            if (chosen.has(code)) break;
            consider(site(this, 0, x + dx, y + dy));
          }
        }
    }
    return (this._languageDestinations = Array.from(chosen.values()).sort((a, b) =>
      a.language.name.localeCompare(b.language.name, 'en')
    ));
  }
  formationAt(x,y) {
    if(!Number.isFinite(x) || !Number.isFinite(y) || Math.max(Math.abs(x),Math.abs(y))>2**40)
      throw new RangeError('Expected finite coordinates in world bounds');
    return formationAt(this,x,y);
  }
  formationsIn(b) {
    return formationsIn(this,b);
  }
  formation(id) {
    return formationById(this,id);
  }
  formationSection(id,options) {
    return formationSection(this,id,options);
  }
  formationRoute(id) {
    return formationRoute(this,id);
  }
  subsurfaceAt(x,y) {
    return subsurfaceAt(this,x,y);
  }
  formationExamples(model,options) {
    return formationExamples(this,model,options);
  }
  hydrothermalVentsIn(box) {
    return hydrothermalVentsIn(this, box);
  }
  seafloorAt(x,y) {
    return seafloorAt(this,x,y);
  }
  geologyAt(x,y) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.max(Math.abs(x),Math.abs(y))>2**40)
      throw new RangeError('Expected finite coordinates in world bounds');
    const c=climatePoint(this,x,y,{});
    const ocean=continentalField(this,x,y)<0 && coastalWater(this,x,y)==='ocean';
    const rock=ocean ? 'basalt' : parentMaterial(this,x,y,c.height);
    return rockClimate(this,x,y,c,rock,ocean);
  }
  earthworkAt(x,y,roads) {
    return earthworkAt(this,x,y,roads);
  }
  hillsideAt(x,y) {
    return hillsideAt(this,x,y);
  }
  contextAt(x, y) {
    return contextAt(this, x, y);
  }
  traceRiver(id, options) {
    return traceRiver(this, id, options);
  }
  riverProfile(id) {
    return riverProfile(this, id);
  }
  hydroStation() {
    if (this._powerStation === undefined) this._powerStation = findHydroStation(this);
    return this._powerStation;
  }
  drainageRoute(id) {
    return pumpedRoute(this.lowlands(), id);
  }
  lowlands() {
    return reclaimedCoast(this);
  }
  monastery(origin) {
    if (origin) return karstAt(this, ...origin)?.abbey || null;
    if (this._abbey === undefined) this._abbey = primaryKarst(this, true)?.abbey || null;
    return this._abbey;
  }
  ghostTown(origin) {
    if (origin) return ghostAt(this, ...origin);
    if (this._ghostTown === undefined) this._ghostTown = primaryGhostTown(this);
    return this._ghostTown;
  }
  islandDestinations() {
    return islandDestinations(this);
  }
  heritageDestinations(origin) {
    const home = this.monastery();
    const local = origin && this.monastery(origin);
    const ghost = this.ghostTown();
    const nearby = origin && this.ghostTown(origin);
    return [
      ...(local && local.id !== home?.id ? abbeyDestinations(local) : []),
      ...(nearby && nearby.id !== ghost?.id ? ghostDestinations(nearby) : []),
      ...abbeyDestinations(home),
      ...ghostDestinations(ghost)
    ];
  }
  damsIn(b) {
    if (
      !Array.isArray(b) ||
      b.length !== 4 ||
      !b.every(Number.isFinite) ||
      b[0] > b[2] ||
      b[1] > b[3] ||
      Math.max(b[2] - b[0], b[3] - b[1]) > 630000 ||
      b.some(x => Math.abs(x) > 2 ** 40)
    )
      throw new RangeError('Invalid dam window');
    return damsIn(this, b);
  }
  watercourseAt(x, y) {
    if (Number.isFinite(x) && Number.isFinite(y)) {
      const s = sampleWaterscape(waterscapeAt(this, x, y), x, y);
      if (s?.channel) return { id: s.channel, water: s.bankWater, elevation: s.bankLevel, bankDistance: s.bankDistance };
      const lake = formationWater(this,x,y);
      if (lake) return lake;
    }
    return watercourseAt(this, x, y);
  }
  terrainAt(x, y) {
    return terrainAt(this, x, y);
  }
  groundAt(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError('Expected world coordinates');
    const h = this.grade.height(x, y);
    return sampleWaterscape(waterscapeAt(this, x, y), x, y, h)?.height ?? h;
  }
  elevationProfile(feature, index) {
    return elevationProfile(this.grade, profileRoad(this,feature,sections), index);
  }
  habitatAt(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError('Expected world coordinates');
    const island = islandSample(this, x, y);
    if (island) return {
      natural: island.cover, water: island.water, biome: island.biome, height: island.h,
      fertile: island.fertile ?? 0, cultivation: island.cultivation ?? 0, island: island.island
    };
    if (formationAt(this,x,y)) {
      const t=this.terrainAt(x,y);
      return {natural:t.cover,water:t.water,biome:t.biome,height:t.elevation,fertile:0,cultivation:0,formation:t.formation};
    }
    if (waterscapeAt(this, x, y)) {
      const t = this.terrainAt(x, y);
      if (t.waterscape) return { natural: t.cover, water: t.water, biome: t.biome, height: t.elevation, fertile: 0, cultivation: 0 };
    }
    if (land(this, x, y) < 0) {
      if (distributaryAt(this, x, y, 0))
        return { natural: 'water', water: 'river', biome: 'ocean', tidal: true, height: 0, fertile: 0 };
      return { natural: 'water', biome: coastalWater(this, x, y), fertile: 0 };
    }
    const deposit = depositAt(this, x, y);
    if (deposit) {
      const t = this.terrainAt(x, y);
      return {
        ...habitatAt(this, x, y),
        natural: deposit.cover,
        biome: t.biome,
        height: t.elevation,
        fertile: 0,
        cultivation: 0
      };
    }
    const cover = habitatAt(this, x, y),
      channel = this.watercourseAt(x, y);
    if (channel?.bankDistance <= 0)
      return {
        ...cover,
        natural: 'water',
        water: channel.water,
        height: channel.elevation,
        fertile: 0,
        cultivation: 0,
        isolation: 0
      };
    if (canyonAt(this, x, y)) {
      const t = this.terrainAt(x, y);
      if (t.canyon)
        return {
          ...cover,
          height: t.elevation,
          natural: t.exposed ? 'bare_rock' : cover.natural,
          fertile: 0,
          cultivation: 0
        };
    }
    if (karstAt(this, x, y)) {
      const t = this.terrainAt(x, y);
      if (t.exposed) return { ...cover, natural: 'bare_rock', fertile: 0, cultivation: 0, height: t.elevation };
      if (t.karst) return { ...cover, height: t.elevation };
    }
    return cover;
  }
  waterscapesIn(box) {
    return waterscapesIn(this, box);
  }
  waterscapeDestinations() {
    return (this._waterscapeDestinations ??= waterscapeDestinations(this));
  }
  landformDestinations() {
    return (this._landformDestinations ??= [
      ...this.karstDestinations(),
      ...this.coastalDestinations(),
      ...this.waterfallDestinations(),
      ...this.canyonDestinations(),
      ...this.waterscapeDestinations()
    ]);
  }
  waterfallDestinations() {
    return (this._waterfallDestinations ??= waterfallDestinations(this));
  }
  canyon(kind) {
    if (kind !== 'slot' && kind !== 'gorge') return null;
    const sites = (this._canyons ??= {});
    if (sites[kind] === undefined) sites[kind] = primaryCanyon(this, kind);
    return sites[kind];
  }
  canyonDestinations() {
    return (this._canyonDestinations ??= canyonDestinations(this));
  }
  coastalDestinations() {
    return (this._coastalDestinations ??= coastalDestinations(this));
  }
  karstDestinations() {
    return (this._karstDestinations ??= karstDestinations(this));
  }
  wildernessDestinations() {
    return (this._wildernessDestinations ??= wildernessDestinations(this));
  }
  mountainRoads() {
    return (this._mountainRoads ??= scenicRoads(this));
  }
  levelDestinations() {
    return (this._levelDestinations ??= [...hillsideHomes(this), ...interchangeTour(this)]);
  }
  cityLevels(town = this.home) {
    return cityLevels(this, town);
  }
  containerPort(town = coastalPlaces(this).find(t => t.metro && t.port)) {
    return town?.metro && town.coast ? workingPort(this, town, metroLayout(this, town)) : null;
  }
  university(town = this.home) {
    return metroUniversity(this, town);
  }
  universityAt(p) {
    for (const t of findSites(this, centerBox(p, 19000), 0)) {
      if (!t.metro) continue;
      const campus = this.university(t);
      if (!campus || !inside(p, pad(campus.box, 3))) continue;
      if (contains(p, campus.ring) || campus.ring.some((q, i) => segDist2(p, campus.ring.at(i - 1), q) < 0.01))
        return campus;
      if (campus.gates.some(g => segDist2(p, g.p, g.start) <= 25)) return campus;
    }
    return null;
  }
  utilityDistrict(origin) {
    if (origin) return utilityAt(this, ...origin);
    if (this._utilityDistrict === undefined) this._utilityDistrict = primaryUtilities(this);
    return this._utilityDistrict;
  }
  infrastructureDestinations(origin) {
    const towns = [this.home, ...coastalPlaces(this).filter(t => t.metro)];
    this._infrastructure ??= [
      ...portDestinations(this.containerPort()),
      ...towns.flatMap(t => universityDestinations(this.university(t))),
      ...hydroDestinations(this.hydroStation()),
      ...lowlandDestinations(this.lowlands()),
      ...utilityDestinations(this.utilityDistrict())
    ];
    if (origin) {
      const near = towns.some(t => dist(t.p, origin) < 44000)
        ? []
        : findSites(this, centerBox(origin, 42500), 0).filter(t => t.metro);
      const power = damsIn(this, centerBox(origin, 1700)).filter(s => s.id !== this.hydroStation()?.id);
      const district = this.utilityDistrict(origin);
      const works = district && district.id !== this.utilityDistrict()?.id ? utilityDestinations(district) : [];
      if (near.length || power.length || works.length)
        return [
          ...works,
          ...near.flatMap(t => universityDestinations(this.university(t))),
          ...power.flatMap(hydroDestinations),
          ...this._infrastructure
        ];
    }
    return this._infrastructure;
  }
  roadProfile(road) {
    return roadRelief(this, profileRoad(this,road,sections));
  }
  biomeDestinations() {
    return (this._biomeDestinations ??= biomeDestinations(this));
  }
  terrainRaster(b, z) {
    return terrainRaster(this, b, z);
  }
  riversIn(b, z = 12) {
    if (
      !Array.isArray(b) ||
      b.length !== 4 ||
      !b.every(Number.isFinite) ||
      b[0] >= b[2] ||
      b[1] >= b[3] ||
      !Number.isFinite(z) ||
      Math.max(b[2] - b[0], b[3] - b[1]) > (z >= 12 ? 630000 : 4200000) ||
      b.some(x => Math.abs(x) > 2 ** 40)
    )
      throw new RangeError('Invalid drainage window');
    const ways = onIslandShelf(this, b) ? [] : rivers(this, b, clamp(Math.floor(z), 6, 20));
    for (const s of islandsIn(this, b))
      for (const f of s.features) if (f.tags.waterway && hits(f.box, b)) ways.push(f);
    if (z >= 12) for (const k of karstIn(this, b)) for (const f of k.channels) if (hits(f.box, b)) ways.push(f);
    if (z >= 12) for (const s of waterscapesIn(this, b))
      for (const f of s.features) if (f.tags.waterway && hits(f.box, b)) ways.push(f);
    return ways;
  }
  drainageIn(b, z = 12) {
    const sites = z >= 12 ? formationsIn(this,b) : [];
    const ways = this.riversIn(b,z);
    // Closed ponds are water areas for the drainage layer. They have no
    // downstream segment, reach, direction or discharge in the river graph.
    if (z >= 12) {
      for (const s of sites) if (s.basin?.shore)
        for (const f of formationFeatures(s)) if (f.formation.part === 'shore' && hits(f.box,b)) ways.push(f);
    }
    return ways;
  }
  nearby(origin, query, options) {
    return nearby(this, origin, query, options);
  }
  // Regional searches never need to build every town within the radius.
  // Generate a detailed plan only for the rare settlements eligible for a site.
  townPlan(t, roads, water) {
    return this.towns.get(t.id, () => {
      if (landmarkProgramme(t).length) {
        const full = pad(footprint(this, t).box, townMargin);
        return planTown(this, t, transport(this, full, 2), rivers(this, full, 14));
      }
      // A z11 shoreline preview can create the cached street plan. Use
      // detailed river banks for it regardless of which zoom arrives first.
      if (t.coast) water = rivers(this, pad(footprint(this, t).box, townMargin), 14);
      return planTown(this, t, roads, water);
    });
  }
  landmarkSites(t) {
    if (t.metro) return metroLandmarks(this, t);
    return landmarkProgramme(t).length ? this.townPlan(t).landmarks : [];
  }
  landmarksIn(b) {
    if (
      !Array.isArray(b) ||
      b.length !== 4 ||
      !b.every(Number.isFinite) ||
      b[0] > b[2] ||
      b[1] > b[3] ||
      Math.max(b[2] - b[0], b[3] - b[1]) > 550000 ||
      b.some(x => Math.abs(x) > 2 ** 40)
    )
      throw new RangeError('Invalid landmark window');
    return findSites(this, pad(b, 11000), 0)
      .flatMap(t => this.landmarkSites(t))
      .filter(s => inside(s.p, b));
  }
  landmarks(x = 0, y = 0) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.max(Math.abs(x), Math.abs(y)) > 2 ** 40)
      throw new TypeError('Expected world coordinates');
    const p = [x, y],
      sites = this.landmarksIn(centerBox(p, 55000));
    const ids = new Set(sites.map(s => s.id));
    for (const t of [this.home, ...coastalPlaces(this).filter(t => t.metro)]) {
      if (sites.some(s => s.cityId === t.id && inside(t.p, centerBox(p, 44000)))) continue;
      for (const s of this.landmarkSites(t)) if (!ids.has(s.id)) sites.push(s);
    }
    return sites
      .map(({ id, name, type, city, cityId, feature, p: focus, centre, front, road, box, span, z }) => ({
        id,
        name,
        type,
        city,
        cityId,
        feature,
        p: focus,
        centre,
        front,
        road,
        box,
        span,
        z,
        distance: dist(focus, p)
      }))
      .sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id, 'en'));
  }
  facilitiesIn(b) {
    return facilitiesIn(this, b);
  }
  airportsIn(b, options) {
    return airportsIn(this, b, options);
  }
  startingFacilities() {
    return facilitiesFor(this, this.home);
  }
  undergroundDiagram(town = this.home) {
    return undergroundDiagram(this, town);
  }
  underworld(town = this.home) {
    return undergroundNetwork(this, town);
  }
  cityNetwork(town = this.home, { roadsOnly = false } = {}) {
    if (!town.metro) return [];
    const roads = metroLayout(this, town, roadsOnly).network;
    return roadsOnly ? roads.filter(f => f.tags.highway) : roads;
  }
  neighbourhoods(x = 0, y = 0) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError('Expected world coordinates');
    const p = [x, y];
    const metro =
      findSites(this, centerBox(p, 56000), 0)
        .filter(t => t.metro)
        .sort((a, b) => dist2(p, a.p) - dist2(p, b.p))[0] || this.home;
    return cityExamples(this, metro);
  }
  placesIn(b, t = 2) {
    return findSites(this, b, t).map(a => civicPlace(this, a));
  }
  // Non-iterative jumps. Each destination is a real site in this seed.
  destinations() {
    if (this._destinations) return this._destinations;
    const e = this.earth,
      home = this.home,
      coast = coastalPlaces(this);
    const bay = coast.find(a => a.metro),
      port = coast.find(a => a.port && a.head) || coast.find(a => a.head);
    const mega = (t, title) => ({
      name: t.name,
      region: title + ' · ' + (t.population / 1e6).toFixed(1) + 'M',
      p: t.p,
      k: t.k,
      z: 10.88,
      icon: t.coast ? 'water' : 'town',
      type: t.form
    });
    const out = [mega(home, 'River metropolis')];
    if (bay) out.push(mega(bay, 'Bay megacity'));
    out.push({
      name: (port?.name || 'Seaside') + ' Coast',
      region: 'Seaside towns on a headland',
      p: e.head.at(-2050, 0),
      k: 2,
      z: 12.84,
      icon: 'water',
      type: 'headland'
    });
    if (port)
      out.push({
        name: port.name,
        region: 'Working harbour',
        p: port.coast.shore,
        k: port.k,
        z: 15.12,
        icon: 'water',
        type: 'port'
      });
    out.push({
      name: this.straitName,
      region: 'Peninsula & offshore islands',
      p: e.cape.at(0, e.cape.len * 0.55),
      k: 2,
      z: 6.02,
      icon: 'water',
      type: 'peninsula'
    });
    out.push({
      name: this.oceanName,
      region: 'Open ocean & continental shelves',
      p: e.ocean.p,
      k: 2,
      z: 4.94,
      icon: 'water',
      type: 'ocean'
    });
    const seen = new Set();
    for (let r = 1; r <= 13 && seen.size < 6; r++) {
      for (let i = -r; i <= r; i++)
        for (let j = -r; j <= r; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          const a = site(this, 0, i, j);
          if (!a || seen.has(a.k) || a.metro) continue;
          seen.add(a.k);
          out.push({
            name: a.name,
            region: profiles[a.k].name,
            p: a.p,
            k: a.k,
            z: 15.4,
            icon: 'town',
            type: 'town'
          });
        }
    }
    const v = findSites(this, centerBox([0, 0], 46000))
      .filter(t => t.t === 2)
      .sort((a, b) => dist2(a.p, [0, 0]) - dist2(b.p, [0, 0]))[0];
    if (v)
      out.push({ name: v.name, region: 'Countryside', p: v.p, k: v.k, z: 14.1, icon: 'tree', type: 'country' });
    return (this._destinations = out);
  }
  // Select an old publisher's explicit version to look up its unchanged cache.
  // New addresses never decode or overwrite the legacy URI namespace.
  chunk(i, j, zoom = 16, namespace = 'ew1') {
    if (!Number.isSafeInteger(i) || !Number.isSafeInteger(j))
      throw new TypeError('Chunk coordinates must be integers');
    if (!Number.isFinite(zoom)) throw new TypeError('Invalid chunk zoom');
    if (namespace !== 'ew1' && namespace !== VERSION) throw new TypeError('Unknown chunk namespace');
    const stage = this.lakeStage;
    if (!['current', 'low', 'high'].includes(stage)) throw new TypeError('Invalid lake stage');
    const id = namespace === 'ew1'
      ? ['ew1', GENERATOR_ID, seedToken(this.seed), zoom, i, j, stage].join('/')
      : [VERSION, encodeURIComponent(this.seed), zoom, i, j].join('/') +
        (stage === 'current' ? '' : '/' + stage);
    const n = chunkSize(zoom),
      bounds = [i * n, j * n, (i + 1) * n, (j + 1) * n];
    return {
      id,
      bounds,
      features: this.query(bounds, zoom)
    };
  }
  // Optional game data. Derive complete frontage plots separately, so a
  // street query or display cache does not have to hold every land title.
  parcelsIn(b) {
    const survey = { bounds: b, records: [] };
    this.query(b, 19, { survey });
    return survey.records.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  query(b, zoom = 16, opts = {}) {
    if (!Array.isArray(b) || b.length !== 4 || !b.every(Number.isFinite) || b[2] <= b[0] || b[3] <= b[1])
      throw new RangeError('Expected [west,north,east,south] in metres, with south positive');
    if (!Number.isFinite(zoom)) throw new RangeError('Zoom must be finite');
    const z = clamp(Math.floor(zoom), 4, 20),
      maxSize =
        z >= 14 ? 33800 : z >= 12 ? 131000 : z >= 10 ? 545000 : z >= 8 ? 2200000 : z >= 6 ? 8560000 : 34800000;
    if (Math.max(b[2] - b[0], b[3] - b[1]) > maxSize || b.some(x => Math.abs(x) > 2 ** 40))
      throw new RangeError('Query a smaller window or coarser zoom');
    const out = [], circles = [],
      world = this;
    let atlas, woodlands;
    let basins = [],
      ferries = [];
    // A fixture may shift along the verge to clear a gate or path just
    // outside this crop. Keep those approaches until placement is complete.
    const fixtures =
      z >= 17 && !opts.roadsOnly && !opts.poisOnly
        ? { box: pad(b, 24), paths: [], schools: [], buildings: [] }
        : null;
    function append(f, detail = z) {
      // Route queries use the regional road zoom even when their two
      // endpoints are on a local footpath or an individual front step.
      if (opts.roadsOnly && z >= 13 && f?.tags.highway && (f.roadAnchor || f.isle || f.abbey || f.yard || f.ghost || f.hydro || f.polder)) detail = 19;
      if (fixtures && f?.roadAnchor && hits(f.box, fixtures.box)) fixtures.paths.push(f);
      if (fixtures && f?.tags.building && f.kind === 'area' && hits(f.box, fixtures.box))
        fixtures.buildings.push(f);
      if (
        fixtures &&
        f?.kind === 'point' &&
        (f.tags.barrier === 'gate' || f.tags.barrier === 'entrance') &&
        hits(f.box, fixtures.box)
      )
        fixtures.paths.push(f);
      if (!f || f.detail > detail || !hits(f.box, b)) return;
      const t = f.tags;
      // A single loop line encloses thousands of streets. A box hit alone
      // would send its entire geometry to the worker and grade every track
      // sample even when the nearest rail is kilometres from this crop.
      if (t.railway === 'subway' && f.kind === 'line' && !trackInWindow(f.p, b, z)) return;
      if (opts.display && t.place !== 'country' && atlas?.hidden.has(f.id)) return;
      // Footpaths, house drives and street furniture are added after the main
      // road network. They need the same shoreline clearance as the streets.
      if (
        basins.length &&
        !t.bridge && !f.underworld &&
        (f.kind === 'point' || t.highway === 'service' || t.highway === 'footway' || t.highway === 'cycleway')
      ) {
        for (const lake of basins)
          if (hits(f.box, lake.box) && (f.kind === 'point' ? contains(f.p[0], lake.p) : overlaps(f.p, lake.p)))
            return;
      }
      if (opts.roadsOnly && !t.highway && !(opts.activeTravel && (t.barrier || t.kerb || t.entrance))) return;
      if (
        opts.poisOnly &&
        !(
          f.landmark ||
          f.formation?.part === 'site' ||
          f.fringe?.part === 'yard' ||
          f.yard?.type === 'lot' ||
          (f.ghost && ['town', 'pit', 'works'].includes(f.ghost.kind)) ||
          (f.polder && ['polder', 'quarter', 'pump', 'mill', 'waterbus', 'beacon'].includes(f.polder.kind)) ||
          f.port?.kind === 'port' ||
          (f.hydro && ['dam', 'pool', 'hall'].includes(f.hydro.kind)) ||
          f.campus?.kind === 'building' ||
          t.amenity ||
          t.shop ||
          t.tourism ||
          t.railway === 'station' ||
          t.leisure === 'park' ||
          f.aviation ||
          t.aeroway === 'aerodrome' ||
          t.landuse === 'military'
        )
      )
        return;
      if (opts.display) {
        if (
          z < 15 &&
          f.kind === 'point' &&
          !f.landmark &&
          !f.isle &&
          t.highway !== 'motorway_junction' &&
          !t.place &&
          !t.railway &&
          !t.man_made &&
          t.natural !== 'peak' &&
          !f.karst &&
          !f.formation &&
          !f.canyon &&
          !f.waterscape &&
          !f.hydro &&
          !f.polder &&
          !f.abbey &&
          !f.yard &&
          !f.ghost &&
          !f.delta &&
          t.waterway !== 'waterfall' &&
          t.highway !== 'turning_circle'
        )
          return;
        if (z < 16 && t.shop) return;
        if (
          z < 8 &&
          f.kind === 'line' &&
          !f.atlasConnector &&
          (t.railway || ['tertiary', 'residential'].includes(t.highway))
        )
          return;
      }
      if (t.amenity === 'ferry_terminal') {
        const served = ferries.some(g => dist2(f.p[0], g.p[0]) < 0.001 || dist2(f.p[0], g.p.at(-1)) < 0.001);
        out.push({ ...f, tags: { ...t, public_transport: 'platform', ferry: served ? 'yes' : 'no' } });
      } else if (t.place === 'city' && z >= 6) {
        const { tags, countryId, countryName, provinceId } = civicPlace(world, {
          t: 0,
          p: f.p[0],
          id: f.id,
          tags: t
        });
        out.push({ ...f, tags, countryId, countryName, provinceId });
      } else out.push(f);
    }
    function finish() {
      const features = woodlands ? woodlands.apply(out) : out;
      if (!opts.elevations) return features;
      const index = new Map(features.map(f => [f.id, f]));
      return features.map(f => builtFeature(f) ? { ...f, elevation: world.elevationProfile(f, index) } : f);
    }
    if (z >= 8) {
      for (const site of islandsIn(this, b)) for (const f of site.features) append(f);
      if (onIslandShelf(this, b)) {
        if (!opts.roadsOnly && !opts.poisOnly) for (const f of sheets(this, b, z, 'sea')) append(f);
        return finish();
      }
    }
    const e = this.earth;
    if (z <= 8) {
      if (!opts.roadsOnly && !opts.poisOnly) for (const f of regionalSeas(this, b)) append(f);
      append(point('sea/' + this.s, e.ocean.p, { place: 'sea', name: this.oceanName }));
      append(
        point('coast-name/' + this.s, e.cape.at(-447000, e.cape.len * 0.6), {
          place: 'sea',
          name: this.straitName
        })
      );
    }
    if (z < 6) {
      const labels = !opts.poisOnly && !opts.roadsOnly;
      // A label just beyond the crop can refine the same coastal cell.
      // Use the same one-cell halo for gameplay, export and display.
      const extent = pad(b, 20000);
      const map = labels ? politicalMap(this, extent, z) : [];
      const capitals = map.filter(f => f.tags.capital).map(f => ({ id: f.id, p: f.p[0] }));
      const seats = new Set(capitals.map(f => f.id));
      const cities = labels ? regionalCities(this, extent, z).filter(t => !seats.has(t.id)) : [];
      if (labels) atlas = atlasSites(map, capitals.concat(cities));
      for (const f of sheets(this, b, z, opts.display ? 'display' : null, atlas, labels)) append(f);
      if (labels) for (const f of rivers(this, b, z)) append(f);
      for (const f of map) append(f);
      for (const t of cities) append(point(t.id, t.p, t.tags, { region: t.k, regional: true }));
      return out;
    }
    const tier = z >= 10 ? 2 : z >= 8 ? 1 : 0;
    const surroundings = pad(b, z >= 12 ? 13100 : z >= 10 ? 6900 : 4900);
    const towns = findSites(this, pad(b, 6600), tier);
    const seenSites = new Set(towns.map(t => t.id));
    const regional = findSites(this, pad(b, 55300), 0);
    for (const m of regional) if (m.metro && !seenSites.has(m.id)) towns.push(m);
    const waters = rivers(this, surroundings, z),
      trunks = transport(this, surroundings, tier, !opts.display || z >= 8, z === 7 && !opts.poisOnly);
    const walkPoints = z >= 13 && opts.roadsOnly && opts.walkAccess && opts.accessPoints;
    const stationBox = walkPoints || (z >= 17 && !opts.poisOnly && !opts.roadsOnly)
      ? pad(b, stationReach + 35) : null;
    const subways = [], platforms = [];
    // The rail marker stays on the alignment. Resolve a boarding point
    // only in detailed views or near the endpoints of a walking request.
    const railBox = walkPoints || (z >= 16 && !opts.poisOnly && !opts.roadsOnly) ? pad(b, railReach + 24) : null;
    const railView = p => railBox && inside(p, railBox) &&
      (!walkPoints || walkPoints.some(q => dist2(q,p) < (railReach + 35) ** 2));
    const passages = [],
      passageBox = (z >= 14 || opts.walkAccess) && !opts.poisOnly ? pad(b, passageRadius) : null;
    basins = waters.filter(f => f.surface === 'basin' && hits(f.box, surroundings));
    const detailedSea = z >= 14 ? sheets(this, pad(b, 680), 14, 'sea') : [];
    const ponds = detailedSea.filter(f => f.surface === 'basin');
    basins.push(...ponds);
    if (z >= 10 && inside(e.head.p, pad(b, 22500)))
      for (const f of coastBelt(this)) {
        if (f.kind === 'line') trunks.push(f);
        else append(f);
      }
    if (z >= 8)
      for (const t of towns) {
        const colours = (!opts.roadsOnly || walkPoints) &&
          undergroundWindow(this, t, b, z, stationBox, append, subways, walkPoints);
        if (t.metro) {
          const layout = metroLayout(this, t);
          // A shared bay approach is already emitted with the town anchors.
          for (const f of layout.network) if (!f.sharedAvenue && hits(surroundings, f.box)) {
            const colour = colours && colours.get(f.id);
            trunks.push(colour ? { ...f, tags: { ...f.tags, colour } } : f);
          }
          if (passageBox) for (const f of layout.stops) if (inside(f.p[0], passageBox)) passages.push(f);
          if (railBox) for (const stop of layout.stops) if (stop.tags.train && railView(stop.p[0]))
            platforms.push({ stop, services: railwayServices(layout).filter(l => l.stops.some(s => s.id === stop.id)) });
          if (z >= 12 && t.stop && (inside(t.stop, b) || railView(t.stop))) {
            const lines = trunks.filter(f => f.tags.usage === 'main' && (f.from === t.id || f.to === t.id));
            if (lines.length) {
              const stop = point(t.id + '/station', t.stop, {
                railway: 'station', public_transport: 'station', train: 'yes', name: facilityName(t.l,t.s,'station',t.name)
              });
              append(stop);
              if (railView(t.stop)) platforms.push({ stop, services: railwayServices({ network: lines }) });
            }
          }
        }
      }
    // Populate the actual stops as well as the crop. Wards already add a
    // 210 m halo. Include the remainder around each centre, even when the
    // request touches just the opposite end of a long surface link.
    const isolated = z >= 14 && !opts.roadsOnly ? isolatedSurvey(this, b, towns) : null;
    const streetBox = (isolated?.extent || b).slice();
    function includeStop(centre, reach) {
      const r = centerBox(centre, reach + 16 - 210);
      for (let i = 0; i < 2; i++) {
        streetBox[i] = Math.min(streetBox[i], r[i]);
        streetBox[i + 2] = Math.max(streetBox[i + 2], r[i + 2]);
      }
    }
    for (const { station } of subways) includeStop(station.centre, stationReach);
    for (const { stop } of platforms) includeStop(stop.p[0], railReach);
    const sites = z >= 9 ? facilitiesIn(this, pad(b, 1850)) : [];
    for (const campus of sites) {
      for (const f of campus.features) append(f);
      trunks.push(...campus.roads);
    }
    const streets = trunks.slice(),
      plans = [];
    if (z >= 11 && !opts.roadsOnly)
      for (const f of trunks) if (f.junctions) for (const exit of f.junctions) append(exit);
    if (!opts.poisOnly && !opts.roadsOnly) {
      const borders = z <= 13 ? politicalMap(this, z < 8 ? pad(b, 5800) : b, z) : [];
      if (z <= 8) atlas = atlasSites(borders, towns);
      for (const f of sheets(this, b, z, opts.display ? 'display' : null, atlas, z < 8)) append(f);
      for (const f of borders) append(f);
    }
    for (const f of waters) append(f);
    const schemes = z >= 10 ? damsIn(this, pad(b, 2100)) : [];
    for (const s of schemes) for (const f of s.parts) append(f);
    const frame = z >= 10 && lowlandFrame(this);
    const polder = frame && hits(frame.box, pad(b, 2600)) ? this.lowlands() : null;
    if (polder) for (const f of polder.parts) append(f);
    const abbeys =
      z >= 10
        ? karstIn(this, pad(b, 1200))
            .map(s => s.abbey)
            .filter(Boolean)
        : [];
    for (const a of abbeys) if (hits(a.box, b)) for (const f of a.parts) append(f);
    if (z>=12 && !opts.roadsOnly) {
      for(const site of formationsIn(this,b)) {
        if ((z<13 && !site.basin) || opts.poisOnly) append(formationMarker(site));
        else for(const f of formationFeatures(site)) append(f);
      }
    }
    if (z >= 11 && !opts.roadsOnly && !opts.poisOnly)
      for (const site of waterscapesIn(this, b)) for (const f of site.features) append(f);
    const utilities = z >= 12 ? utilitiesIn(this, pad(b, 2100)) : [];
    for (const s of utilities) if (hits(s.box, b)) for (const f of s.parts) append(f);
    const ghosts = z >= 11 ? ghostTownsIn(this, pad(b, 2100)) : [];
    for (const s of ghosts) if (hits(s.box, b)) for (const f of s.parts) append(f);
    if (z >= 10 && !opts.roadsOnly && !opts.poisOnly)
      for (const f of sedimentCoast(this)?.features || []) if (f.kind !== 'line') append(f);
    if (z >= 12 && !opts.roadsOnly && !opts.poisOnly)
      for (const site of karstIn(this, b)) for (const f of site.features) append(f);
    if (z >= 11 && !opts.roadsOnly && !opts.poisOnly) for (const f of waterfalls(this, b, z)) append(f);
    if (z >= 10 && !opts.roadsOnly)
      for (const site of canyonIn(this, b))
        if (z >= (site.kind === 'slot' ? 12 : 10)) for (const f of site.features) append(f);
    if (z >= 8 && !opts.roadsOnly) {
      // The two small headland harbours can serve a regional port. A
      // search cropped to either deck needs the same full sailing horizon.
      const reach = pad(b, 55300);
      const ports = regional.concat(coastalPlaces(this).filter(t => t.t > 0 && t.port && inside(t.p, reach)));
      if (!opts.poisOnly || ports.some(t => t.port && inside(t.p, pad(b, 4500))))
        ferries = passengerFerries(this, ports, b);
    }
    if (z >= 8 && !opts.poisOnly && !opts.roadsOnly) {
      for (const f of ferries) append(f);
      for (const f of summits(this, b, z)) append(f);
      const development = p => [
        ...findSites(this, centerBox(p, 19000), 1).filter(t => t.t === 1),
        ...findSites(this, centerBox(p, 56500), 0)
      ];
      for (const f of protectedAreas(this, b, development)) append(f);
    }
    for (const t of towns) {
      if (t.metro) {
        for (const f of anchors(this, t))
          if (f.kind === 'point') append(f);
          else streets.push(f);
        populateMetro(this, t, streetBox, z, streets, plans, append, opts);
        continue;
      }
      const districtBox = isolated?.extent || b;
      if (!inside(t.p, pad(districtBox, 1.6 * t.r + townMargin))) continue;
      const fp = footprint(this, t, z < 12);
      const detailed = z >= 12 && hits(pad(fp.box, t.t < 2 ? townMargin : 250), districtBox);
      const shore = t.coast && z >= 11 && (detailed || waterfront(this, t).some(f => hits(f.box, b)));
      const town = detailed || shore ? this.townPlan(t, trunks, waters) : null;
      if (shore && !detailed) streets.push(...town.preview);
      if (shore)
        for (const f of town.shore) {
          if (f.tags.highway) streets.push(f);
          else append(f);
        }
      if (z < 12) append(fp);
      for (const f of anchors(this, t)) {
        if (f.kind === 'line') streets.push(f);
        else append(f);
      }
      if (detailed) {
        // Route a nearby search to the public boarding point. Keep the
        // station feature on the track for inspection and export.
        if (t.head && town.railStop) {
          const index = out.findIndex(f => f.id === t.id + '/halt');
          if (index >= 0) out[index] = { ...out[index], railStop:town.railStop,
            ...(opts.poisOnly && town.platform && { focus:town.platform.p[0] }) };
        }
        circles.push(...town.circles);
        for (const f of circleStreets(town)) streets.push(f);
        for (const f of town.extra) {
          if (opts.poisOnly && town.platform && f.tags.railway === 'station')
            append({ ...f, focus: town.platform.p[0] });
          else append(f);
        }
        plans.push([t, town]);
      }
    }
    const corridorBox = pad(b, 2100);
    const local =
      z >= 10
        ? lakesideStreets(
            streets.filter(f => hits(f.box, corridorBox)),
            basins
          )
        : [];
    // Parking aisles and storefront walks are dead ends. Only the endpoint
    // blocks need their lots generated, even on intercity routes.
    const access =
      opts.roadsOnly && z >= 13 && (opts.accessPoints?.map(p => centerBox(p, 35)) || (opts.walkAccess && []));
    const walkAccess = access && opts.walkAccess;
    // Establish structures before placing gates. A road may pass a house
    // on a bridge or in a cutting. The building plan, travel graph and map
    // must use the same dry street segments on either side of a span.
    const visible = pad(streetBox, 230);
    const detailed = z >= 14 || access;
    const reach = detailed ? pad(streetBox, 680) : visible;
    let ways, cut, signed, gradeAccess;
    if (z >= 12) {
      ways = physicalMainlines(
        local.filter(f => hits(f.box, reach) || f.tags.usage === 'main').flatMap(f=>gradedSections(this,f,sections(f),reach))
      ).filter(f => hits(f.box, reach));
      // A street in the crop can cross a motorway well outside the visible
      // grade survey. Keep the whole motorway for the lazy crossing check.
      const motorways = trunks.filter(f => f.tags.highway === 'motorway');
      const spanBox = pad(b, 9200);
      cut = splitBridges(ways, ponds.length ? waters.concat(ponds) : waters, spanBox, motorways,
        f => gradedSections(this, f, sections(f), spanBox));
      if (towns.some(isShire))
        cut = shireBridges(cut, towns, waters, motorways.flatMap(sections).concat(ways.filter(f => f.tags.railway === 'rail')));
      signed = townSpeeds(this, ways, cut, towns);
      if (z >= 14 && !opts.roadsOnly)
        for (const marker of mainlineTurnouts(signed)) append(marker);
      if (detailed) {
        cut = cut.map(streetFrontage);
        // Keep each original way in the main corridor index. A farm's
        // reserved driveway identifies its own frontage by that object.
        // Only the few ways cut into structures need an access overlay.
        const parents = new Map();
        for (const f of ways) if (f.tags.highway && f.parent) parents.set(f.id, f.parent);
        const changed = new Set(),
          parts = [];
        for (const f of signed) {
          if (!f.tags.highway) continue;
          const source = f.source ?? f.id;
          // A bridge approach can already have been partitioned into
          // street frontage and rural grade. Its source section then
          // has no standalone way. Keep the original corridor identity.
          const original = f.parent ?? parents.get(source) ?? source;
          if (f.id === original) continue;
          changed.add(original);
          if (!f.tags.bridge && !f.tags.tunnel) parts.push(f);
        }
        if (changed.size) gradeAccess = { changed, parts: corridorIndex(parts, reach, 92) };
      }
    }
    const mainlines = passages.length
      ? local.filter(f => f.tags.railway === 'rail' && f.tags.usage === 'main')
      : [];
    if (mainlines.length)
      for (const stop of passages) {
        const walks = stationPassage(this, stop, local, waters, plans, mainlines);
        if (fixtures) fixtures.paths.push(...walks);
        for (const f of walks) append(f);
      }
    let corridors;
    if (z >= 10 && (!opts.roadsOnly || access)) {
      // Check only the trip ends for farm access. Use the same full
      // surroundings that keep a long field track clear of obstacles.
      const farmEnds = walkAccess && access.filter((_, i) => mayReachFarm(towns, opts.accessPoints[i]));
      const neighbourhoods =
        access && access.map(box => pad(box, farmEnds && farmEnds.includes(box) ? 2100 : 680));
      const relevant = f =>
        !access ||
        opts.activeTravel ||
        (walkAccess && (f.tags.railway === 'rail' || f.tags.waterway)) ||
        neighbourhoods.some(box => hits(f.box, box));
      const constraints = local
        .filter(f => f.tags.tunnel !== 'yes' && relevant(f))
        .concat(
          waters.filter(f => (f.tags.waterway || f.surface === 'basin') && hits(f.box, corridorBox) && relevant(f))
        );
      for (const s of schemes) constraints.push(s.pool, s.works);
      if (polder) constraints.push(polder.claim);
      for (const a of abbeys) constraints.push(a.claim);
      // A curved waterfront may run between the analytic samples used to
      // site the district. Reserve the same coast polygons used by the map.
      if (access) for (const box of neighbourhoods) constraints.push(...sheets(this, box, 14, 'sea'));
      else if (z >= 14) constraints.push(...detailedSea);
      corridors = corridorIndex(constraints, corridorBox, z < 12 ? 590 : 92, p => land(this, ...p) > 0);
      // Leave a margin inside the loaded streets for driveway and pavement
      // searches. Route-only queries can further restrict nearby corridors.
      corridors.blockWindow = {
        covered: pad(streetBox, 120),
        limited: !!access,
        key: '/crop/' + JSON.stringify([b, streetBox, z, access, !!opts.activeTravel, !!walkAccess, !!opts.poisOnly])
      };
      reserveCircles(corridors, circles, corridorBox);
      // Reserve the whole former town, including the last edge of its
      // concave boundary. A track must not enter through the open end of
      // a polyline or cut across a deserted yard on a short route query.
      for (const { claim } of [...ghosts, ...utilities]) corridors.add(claim.box, { area: claim.p, buffer: claim.box });
      if (gradeAccess) corridors.gradeAccess = gradeAccess;
      // A walking request may have no endpoints here. Its normal
      // corridor index then omits local streets and coastal polygons.
      // Survey the full park on demand. The visible signed spans can
      // stop halfway across a long block at the lower map zooms.
      corridors.parkSurvey = box => {
        const water = rivers(this, box, 18).concat(sheets(this, box, 14, 'sea'));
        const fronts = lakesideStreets(streets.filter(f => hits(f.box, box)), water.filter(f => f.surface === 'basin'));
        const spans = fronts.flatMap(f => gradedSections(this, f, sections(f), box));
        const roads = splitBridges(spans, water, box).filter(f => !f.tags.tunnel);
        const wet = water.filter(f => f.tags.waterway || f.surface === 'basin' || f.surface === 'sea');
        const view = corridorIndex(roads.concat(wet), box, 92, p => land(this, ...p) > 0);
        view.banks = water.filter(f => f.surface === 'river');
        return view;
      };
      // A street beside a railway may have a usable pavement on just one
      // side. Generate the same paths as the map, only on failed approaches.
      if (detailed)
        corridors.frontagePaths = p => streetDetails(this, cut, towns, centerBox(p, 12), 16, null, corridors);
      // A park in the middle of a trip needs the same bank geometry as its
      // detailed map, even when the endpoints are in other districts.
      if (z >= 14 || walkAccess)
        corridors.banks = waters.filter(f => f.surface === 'river' && hits(f.box, corridorBox));
      if (fixtures) {
        fixtures.corridors = corridors;
        if (z >= 18 && signed) fixtures.shireSections = signed.filter(f => f.shireGuide);
      }
      if (z >= 14 || walkAccess) {
        const walks = riverWalks(local, corridors, b);
        if (walks.length) {
          reserveCorridors(corridors, walks, corridorBox);
          if (fixtures) fixtures.paths.push(...walks);
          for (const walk of walks) append(walk, walkAccess ? 16 : z);
        }
      }
      const mapView = !opts.poisOnly && !opts.roadsOnly;
      const fringe = isolated && holdingSurvey(this, b, towns, corridors, isolated);
      const yards = [];
      let rural;
      if (mapView || fringe) {
        const scope = fringe ? fringe.scope : fixtures?.box || b;
        if (mapView) woodlands = woodlandClearings(out, b, z, scope);
        rural = countryside(this, scope, z, towns, local, corridors, facilityReservations(sites),
          'map', yards, woodlands?.extent, fringe);
        if (fringe) {
          for (const f of outlyingHoldings(this, fringe, plans, corridors, fringe.reserved, rural)) {
            if (fixtures && f.kind === 'line' && f.tags.highway) fixtures.paths.push(f);
            append(f);
          }
          rural = rural.filter(f => hits(f.box, f.surface === 'field' && woodlands ? woodlands.extent : fixtures?.box || b));
        }
      }
      if (mapView) {
        for (const s of schemes) yards.push(s.pool, s.works);
        if (polder) yards.push(polder.claim);
        for (const a of abbeys) yards.push(a.claim);
        for (const s of [...ghosts, ...utilities]) yards.push(s.claim);
        const crops = cultivatedLand(this, rural, z, towns, trunks, waters, sites, yards);
        woodlands?.resolve(crops);
        for (const f of crops) {
          // Hedges belong to the uncut field. A reclaimed plot has a
          // ditch on its boundary and must not inherit a mainland hedge.
          if (polder && f.tags.barrier === 'hedge' && hits(polder.claim.box, f.box)) continue;
          if (f.tags.barrier === 'hedge' && abbeys.some(a => hits(a.claim.box, f.box))) continue;
          if (f.tags.barrier === 'hedge' && utilities.some(s => hits(s.claim.box, f.box))) continue;
          if (f.tags.barrier === 'hedge' && ghosts.some(s => hits(s.claim.box, f.box))) continue;
          if (fixtures && f.kind === 'line' && f.tags.highway) fixtures.paths.push(f);
          append(f);
        }
      } else if (farmEnds?.length) {
        const seen = new Set(),
          reserved = facilityReservations(sites);
        for (const end of farmEnds)
          for (const f of countryside(this, end, 13, towns, local, corridors, reserved, 'tracks')) {
            if (seen.has(f.id)) continue;
            seen.add(f.id);
            append(f);
          }
      }
      // A frontage drive is a destination, never a through shortcut.
      // Recover it and any walking links at either trip end from the
      // detailed survey, including farm tracks, banks and actual grades.
      if (access?.length) {
        const seen = new Set();
        for (const end of access) {
          if (!holdingSurvey(this, end, towns, corridors)) continue;
          for (const f of this.query(end, 14)) {
            if (!(f.fringe?.part === 'lane' || f.fringe?.part === 'trail') || seen.has(f.id)) continue;
            seen.add(f.id);
            append(f, 19);
          }
        }
      }
      let plotsReady = mapView || !!fringe;
      for (const [t, town] of plans) {
        for (const block of town.blocks)
          if (block.kind !== 'landmark' && hits(block.box, fixtures?.box || b)) {
            if (block.kind === 'meadow' && !supportsMeadow(this, ...block.c)) continue;
            // Public paths can shorten the middle of a walk. Generate just
            // the links along the trip, leaving private lots and planting out.
            if (walkAccess && block.kind === 'grass' && isShire(t) && access.some(box => hits(block.box, box))) {
              for (const f of develop(block, t, corridors, 16, this))
                if (f.tags.highway === 'footway') append(f, 17);
              continue;
            }
            if (walkAccess && block.kind === 'park') {
              for (const f of develop(block, t, corridors, 13, this)) append(f);
              continue;
            }
            if (
              access &&
              (!access.some(box => hits(block.box, box)) ||
                (!(
                  walkAccess &&
                  (block.kind === 'residential' || block.kind === 'school' || block.kind === 'pitch')
                ) &&
                  !['commercial', 'retail', 'industrial', 'church', 'hospital', 'parking'].includes(block.kind)))
            )
              continue;
            if (z >= 13 && block.id.includes('/strip/')) {
              // A nearby search may fill the block cache before the map.
              // Reserve just the yard footprints, without generating roads.
              if (!plotsReady) {
                const reserved = facilityReservations(sites);
                for (const scope of access || [b])
                  countryside(this, scope, 13, towns, local, corridors, reserved, 'plots');
                plotsReady = true;
              }
              if (!access) roadsideZones(block, t, corridors, append);
            } else if (!access) append(zone(block, t, corridors));
            if (z >= 14 || access) {
              if (opts.compact && !access) {
                const cached = this.displayBlocks.read(block, t, corridors, this);
                if (cached.data.length) opts.compact.push(cached);
                for (const f of cached.rest) append(f);
              } else {
                const fs = opts.survey
                  ? develop(block, t, corridors, 19, this, undefined, opts.survey)
                  : this.blocks.get(blockCacheKey(block, t, corridors), () => develop(block, t, corridors, 19, this));
                for (const f of fs) {
                  if (!access || f.tags.service === 'parking_aisle') append(f);
                  else if (opts.activeTravel && f.kind === 'point' && (f.tags.barrier || f.tags.kerb || f.tags.entrance))
                    append(f, 19);
                  else if (
                    walkAccess &&
                    f.tags.highway === 'footway' &&
                    (block.kind === 'school' ||
                      block.kind === 'church' ||
                      block.kind === 'pitch' ||
                      f.tags.access === 'customers' ||
                      f.court)
                  )
                    append(f, 17);
                  if (fixtures && f.kind === 'line' && f.tags.highway && hits(f.box, fixtures.box)) {
                    fixtures.paths.push(f);
                    if (block.kind === 'school' && f.tags.highway === 'footway') fixtures.schools.push(f);
                  }
                }
              }
            }
          }
      }
    }
    if (opts.poisOnly) return out;
    if (z >= 12) {
      if (detailed) {
        ways = ways.filter(f => hits(f.box, visible));
        // Keep both kerbs of a long bridge available to a crop entirely
        // inside its deck. Only the visible sections reach the output.
        const adjoiningDeck = (f, g) => g?.tags.bridge && g.source === f.source && hits(g.box, visible);
        cut = cut.filter(
          (f, i) =>
            hits(f.box, visible) ||
            (f.source && (z >= 16 || walkAccess) && (adjoiningDeck(f, cut[i - 1]) || adjoiningDeck(f, cut[i + 1])))
        );
      }
      for (const record of subways) undergroundEntrance(this, record, cut, corridors, plans, append);
      for (const { stop, services } of platforms) {
        const result = railBoarding(this, stop, services, cut, corridors, plans);
        const i = out.findIndex(f => f.id === stop.id);
        if (i >= 0) out[i] = { ...out[i], railStop: result.record };
        for (const f of result.parts) append(f);
      }
      if (z >= 14)
        for (const f of ways)
          if (f.turningHead && dist2(f.turningHead, f.p.at(-1)) < 0.01)
            append(point(f.id + '/turn', f.turningHead, { highway: 'turning_circle', diameter: '15' }));
      if (z >= 16)
        for (const f of streetDetails(this, cut, towns, b, z, fixtures, corridors, !!corridors)) append(f);
      else if (walkAccess && opts.activeTravel) {
        // A rider can use a protected track midway through a trip. A
        // step-free journey must also see every connecting pavement and
        // crossing, even outside the two small door-to-street windows.
        for (const f of streetDetails(this, cut, towns, b, 17, null, corridors, true))
          if (f.boarding || f.tags.footway || f.tags.highway === 'cycleway' || f.tags.barrier === 'kerb') append(f, 17);
      } else if (walkAccess) {
        // Keep the detailed pavement network around the two trip ends.
        // Intercity searches still follow streets between those windows.
        const seen = new Set();
        for (const endpoint of access) {
          const view = pad(endpoint, 180);
          for (const f of streetDetails(this, cut, towns, view, 17, null, corridors, true)) {
            if (
              (!f.boarding && !f.tags.footway && f.tags.highway !== 'cycleway') ||
              seen.has(f.id) ||
              !hits(f.box, view)
            )
              continue;
            seen.add(f.id);
            append(f, 17);
          }
        }
      }
      for (const f of signed) {
        // A walking route uses the estate paths even at its coarser graph zoom.
        append(f, walkAccess && f.site ? Math.max(z, 14) : z);
      }
      if (z >= 15 && z < 16 && !opts.roadsOnly)
        for (const f of cut) busPlatforms(this, f, towns, b, corridors, append);
    } else for (const f of physicalMainlines(streets)) append(f);
    // Add a separate vertical network after the surface plan is complete.
    // Never turn a whole block into a road reservation for an underground
    // hall, or use a bridge deck to choose a house's street address.
    if (z >= 13 && !opts.baseStreets) {
      const reservations = [];
      for (const t of towns) {
        if (!t.metro) continue;
        for (const f of cityLevels(this, t, b, z)) {
          append(f, opts.walkAccess ? Math.max(15, z) : z);
          if (z >= 16 && ['lift', 'column', 'pier'].includes(f.transit.kind) && inside(f.p[0], pad(b, 4))) {
            reservations.push([f.p[0], f.transit.kind === 'lift' ? 3.4 : 1.25]);
          }
        }
      }
      // Reserve the whole lift apron, including its part beyond a tile
      // edge, before handing the same street fixtures to both clients.
      if (reservations.length)
        for (let i = out.length - 1; i >= 0; i--) {
          const f = out[i],
            t = f.tags;
          if (f.kind !== 'point' || (t.natural !== 'tree' && t.highway !== 'street_lamp' && t.amenity !== 'bench'))
            continue;
          if (reservations.some(([p, r]) => dist2(p, f.p[0]) < r * r)) out.splice(i, 1);
        }
    }
    joinCircles(out, circles, b, append);
    return finish();
  }
}
