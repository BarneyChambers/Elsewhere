import { localPlace, localStreet, localFacility, placePhrase } from './languages.js';
import { pick, roll, hashInt, hash, dist2 } from './math.js';

// A profile affects geometry and land cover as well as names. Synthetic combinations
// can coincide with real names. No gazetteer or recorded building footprint is used.
export const profiles = [
  {
    name: 'River lowlands',
    lang: 'fr',
    grid: 0.26,
    spacing: 103,
    front: 12,
    orchard: 0.07,
    head: 'Bellen Mont Roche Marne Clair Vaux Val Bonne Pont Vill Font Beau Châtea Ros Saint-Ar Saint-Mont Lune Fleur Vign Pless Cour Aub Bret Chant Ar Ver Cast Rain Neuv Aum Mal Sauve Dour Louv Lor Argen Mort Joli Fresne Haut Blan Man Char Grand Ron Mais Leuv Ber Sar Arde Clam Cham Avon Breuil Saint-Vin',
    tail: 'ville court bois mont aux val y ac on ay elle sur-Lys eau eaux ès ille ais ère ier ey ault ois el esc ury et teuil ières eron lin an nes bert arde aine mes art igny aumont',
    streets:
      'des Écoles|du Moulin|du Port|Pasteur|des Lilas|Saint-Paul|de la Fontaine|du Marché|du Château|de la Gare|des Érables|Victor Hugo|du Parc|du Canal|des Prés|des Tilleuls|de la Liberté|des Vignes|des Fleurs|de la Paix|Gambetta|des Jardins|de la République|Voltaire|Jean Jaurès|du Lavoir|des Arts|des Pêcheurs|de la Mairie|de l’Église|de la Source|des Mésanges|des Pins|de la Rivière|du Pont|du Stade|du Bois|de la Tour|de la Côte|des Roses|des Acacias|du Centre|des Peupliers',
    park: 'Parc de ',
    school: 'École ',
    hospital: 'Hôpital ',
    station: 'Gare de ',
    church: 'Église Saint-',
    hotel: 'Hôtel ',
    cafe: 'Café ',
    brand:
      'Le Cèdre|Le Petit Pont|La Place|Les Arcades|Du Midi|La Rive|Le Relais|Le Marché|L’Étoile|Au Soleil|La Colline|Les Halles|Le Jardin|Belle Vue|Le Renard|La Maison',
    road: 'D',
    motor: 'A'
  },
  {
    name: 'Central uplands',
    lang: 'de',
    grid: 0.42,
    spacing: 117,
    front: 15,
    orchard: 0.06,
    head: 'Wald Alten Falken Lichten Hohen Marien Eisen Linden Tannen Freuden Raben Franken Adler Mühl Stein Ober Rosen Wild Bären Kreuz Eichen Rot Schwan Hasel Fürsten Eber Brunn Grün Lauter Nord Dorn Hirsch Kron Wasser Salz Nieder Saar Neu Kirsch Weil Sonnen Eulen Schöne Silber Engel Blumen West Wolf Tal Sieben Weissen Bach Königs',
    tail: 'heim burg berg felden hof stadt stein bruch furt brück tal wald au dorf weiler hausen feld hügel heide rode kirchen hain see witz eck em lingen bach mühle land ow els leben bad',
    streets:
      'Bahnhof|Haupt|Linden|Kirch|Garten|Schul|Mühlen|Berg|Park|Friedens|Rosen|Markt|Dorf|Wald|Wiesen|Birken|Sonnen|Brücken|Ring|Jäger|Post|Hafen|Kloster|Blumen|Buchen|Feld|Bach|Mozart|Kaiser|Schiller|Goethe|Friedrich|Lessing|Schloss|Eichen|Königs|Kant|Lerchen|Stein|Kapellen|Ludwig|Bismarck|Amsel|Höhen|Kastanien|Wall|Industrie|Rathaus',
    park: 'Stadtpark ',
    school: 'Schule ',
    hospital: 'Klinikum ',
    station: 'Bahnhof ',
    church: 'Sankt ',
    hotel: 'Hotel ',
    cafe: 'Café ',
    brand:
      'Zum Hirsch|Hofgarten|Goldene Krone|Zur Post|Markthalle|Lindenhof|Adler|Waldhaus|Stern|Bergblick|Am Markt|Sonnenhof|Zur Brücke|Weißes Haus|Alte Mühle',
    road: 'B',
    motor: 'A'
  },
  {
    name: 'Atlantic shires',
    lang: 'en',
    grid: 0.21,
    spacing: 105,
    front: 10,
    orchard: 0.03,
    head: 'Ash Barn Beck Birch Bishop Black Brad Brent Brier Brook Cam Canter Chat Clay Cleve Coal Crow Dart Deer Dun East Fair Farn Fern Finch Fleet Glen Gold Green Har Hart Hen High Hill Kings Kirk Lang Little Lock Long Low Mar Marsh Mill Monk Moor Nor North Oak Old Red Ridge Rose Sand Shaw South Ston Thorn West Whit Wick Wil Win Wood Wren York',
    tail: 'bury ford ton brook hurst wood borough ham well field wick stead ley dale castle by haven heath worth combe stone mouth cliff hill bridge port mere wall ington mill holm way wick chine thorpe land den moor fell head view',
    streets:
      'Station|High|Church|Park|Mill|School|Victoria|King|Green|Manor|Queen|Spring|Rose|The|North|West|Market|South|Castle|River|Orchard|London|Grove|Hill|George|Main|Chapel|Meadow|Maple|Birch|Harbour|Bridge|Albert|New|Willow|Oak|Richmond|Abbey|John|Wood|Broad|College|Prince|Ash|Queens|Union|Water|Cedar|Wellington|Theatre|Elm|Holly|Field|Beck|Garden|Foundry|Bath|Old',
    park: '',
    school: '',
    hospital: '',
    station: '',
    church: 'St ',
    hotel: '',
    cafe: '',
    brand:
      'The Swan|The Crown|The White Hart|The Blue Bell|The George|The Rose|The Anchor|The Railway|The Fox|Kings Arms|The Oak|The Mill|The Bridge|The Boathouse|The Stag|The Bell|The Pantry',
    road: 'A',
    motor: 'M'
  },
  {
    name: 'Southern terraces',
    lang: 'es',
    grid: 0.51,
    spacing: 89,
    front: 10,
    orchard: 0.27,
    head: 'Alta Arroyo Bella Campo Canta Castra Castil Cerro Corta Costa Cuen Estella Font Fuente Guadal Hondo La Vega La Torre Las Palmas Loma Los Arcos Mar Mira Molina Monte Nava Oliva Peñal Pinar Playa Port Prado Puebla Puerto Real Ribera Río Roca Rosa Sal San Pedro Santa Cruz Santa María Serra Sierra Tor Torre Valle Vega Villa Vista Zar Manzana Val Buen Sol',
    tail: 'verde alta baja clara rica nueva vieja mora de Oro del Río de la Sierra del Sol de Mar del Monte blanca rosa grande seca brava onda al ena ada ón eña ero illo ato osa ana redo',
    streets:
      'Mayor|Real|de la Iglesia|del Mercado|de las Flores|del Sol|de la Fuente|de la Estación|del Río|del Carmen|de los Olivos|de Andalucía|de la Paz|de la Luna|del Castillo|del Puerto|de San José|de la Cruz|del Parque|de la Libertad|de España|del Molino|de las Huertas|de la Plaza|de la Rosa|del Mar|de la Palma|del Prado|del Norte|de San Juan|del Agua|de las Eras|de los Pinos|de la Sierra|del Laurel|de la Vega|del Olmo|de la Concepción',
    park: 'Parque de ',
    school: 'Colegio ',
    hospital: 'Hospital ',
    station: 'Estación de ',
    church: 'Iglesia de San ',
    hotel: 'Hotel ',
    cafe: 'Café ',
    brand:
      'La Plaza|El Olivo|La Fuente|El Faro|La Esquina|El Patio|La Costa|El Jardín|Las Flores|La Terraza|El Molino|La Estrella|Casa Rosa|La Perla|El Puerto|La Cabaña',
    road: 'N-',
    motor: 'A-'
  },
  {
    name: 'Northern lakes',
    lang: 'sv',
    grid: 0.48,
    spacing: 121,
    front: 17,
    orchard: 0.015,
    head: 'Sund Karls Vall Lind Öster Väster Nord Norr Södra Järn Hässel Strand Falk Berg Dal Väners Säve Marie Göte Älv Sjö Åker Vik Väst Björk Skog Tall Torp Lilla Örn Ås Guld Kvarn Eke Gran Fager Bäck Tors Fors Kung Rönn Hag Skär Öster Stor Kull Ny Sten Ed Häll Ryd',
    tail: 'vik by berg fors stad köping näs hamn sjö sund torp lund dal borg holm å träsk hult skog backa udde bro sand sved järn gård mark land strand slätt ryd sta vall hammar inge',
    streets:
      'Storg|Kyrk|Park|Skol|Stations|Kung|Drottning|Berg|Strand|Vall|Hamn|Björk|Skogs|Sjö|Ängs|Fabrik|Lind|Vasa|Kvarn|Back|Ek|Torg|Bäck|Bro|Gran|Södra|Östra|Haga|Norr|Väst|Tall|Käll|Rosen|Kapell|Gård|Vik|Löv|Sol|Trädgårds',
    park: 'Park ',
    school: 'Skola ',
    hospital: 'Sjukhus ',
    station: 'Station ',
    church: 'Sankt ',
    hotel: 'Hotell ',
    cafe: 'Café ',
    brand:
      'Torget|Bryggan|Parken|Solgläntan|Stjärnan|Stationen|Kvarnen|Viken|Stranden|Eken|Terrassen|Hörnet|Rådhuset|Björken',
    road: '',
    motor: 'E'
  },
  {
    name: 'Great plains',
    lang: 'us',
    grid: 0.95,
    spacing: 144,
    front: 20,
    orchard: 0.025,
    head: 'Willow Pine Lake Oak Springfield Black West New Silver Red Clear North Rock Round Prairie East Cedar Glen Long Maple Hill Rose Green South White Mill Fair Brook Stone Grand High Fort River Cherry Summer Pleasant Crystal Bell Sun Wood Blue Eagle Cotton Sand Spring Golden Wild Elm Canyon Copper Timber Lakeview Union Clay',
    tail: 'town field wood view hill port side land ville burg ton dale ford haven ridge falls point valley city creek plains bay lake heights park springs harbor grove bluff mesa Bend River Beach Junction',
    streets:
      'Main|Cedar|Oak|Elm|Maple|Washington|Lake|Pine|Walnut|Spring|Highland|Lincoln|Park|Broad|Jefferson|Church|Center|North|South|West|Willow|Water|Union|College|River|Green|Forest|Chestnut|Cherry|School|Jackson|Madison|Adams|Sunset|Market|State|Franklin|Parkview|Hickory|King|Birch|Liberty|Jefferson|Central|Pearl|Monroe|High|Hillcrest|Railroad|Grand|Valley|Commerce|Wilson|Ridge|Laurel|Cypress|Garden|Front|Spruce',
    park: '',
    school: '',
    hospital: '',
    station: '',
    church: 'St ',
    hotel: '',
    cafe: '',
    brand:
      'The Grove|The Corner|River House|Blue Sky|The Depot|The Oak|The Bay|Copper House|Parkside|The Stone Mill|Cedar Hill|The Garden|Corner Market|The Lodge|The Hearth',
    road: 'US ',
    motor: 'I-'
  }
];
profiles.push({ name: 'Pacific coast', lang: 'ja', grid: 0.64, spacing: 92, front: 9.2, orchard: 0.048 });
for (const p of profiles.slice(0, 6)) {
  p.head = p.head.split(' ');
  p.tail = p.tail.split(' ');
  p.streets = p.streets.split('|');
  p.brand = p.brand.split('|');
}
profiles[3].head =
  'Alta Arroyo Bella Campo Canta Castra Castil Cerro Corta Costa Cuen Estella Font Fuente Guadal Hondo La-Vega La-Torre Las-Palmas Loma Los-Arcos Mar Mira Molina Monte Nava Oliva Peñal Pinar Playa Port Prado Puebla Puerto Real Ribera Río Roca Rosa Sal San-Pedro Santa-Cruz Santa-María Serra Sierra Tor Torre Valle Vega Villa Vista Zar Manzana Val Buen Sol'.split(
    ' '
  );
profiles[3].tail =
  'verde alta baja clara rica nueva vieja mora de-Oro del-Río de-la-Sierra del-Sol de-Mar del-Monte blanca rosa grande seca brava onda al ena ada ón eña ero illo ato osa ana redo'.split(
    ' '
  );
export function placeName(k, s) {
  if (k >= 6) return localPlace(k, s);
  const p = profiles[k],
    a = pick(p.head, s, 4),
    b = pick(p.tail, s, 7);
  if (k === 3) {
    const qualifier = pick(
      [
        'del Río',
        'del Monte',
        'del Sol',
        'de Mar',
        'del Valle',
        'de la Vega',
        'de la Sierra',
        'de los Olivos',
        'de Abajo',
        'de Arriba'
      ],
      s,
      21
    );
    const stem = a.split('-').at(-1);
    const suffix = qualifier.endsWith(' ' + stem) ? (roll(s, 22) < 0.5 ? 'de Arriba' : 'de Abajo') : qualifier;
    if (a.includes('-')) return a.replaceAll('-', ' ') + (roll(s, 11) > 0.55 ? ' ' + suffix : '');
    if (['Guadal', 'Castil', 'Peñal', 'Font', 'Cuen', 'Mont', 'Val', 'Tor'].includes(a))
      return (
        a +
        pick(['era', 'osa', 'én', 'ar', 'ete', 'amar', 'ada', 'alba', 'ón', 'ora', 'illa', 'ares', 'al'], s, 21)
      );
    if (roll(s, 2) < 0.52) return a + ' ' + suffix;
    const adj =
      pick(['Nuev', 'Alt', 'Sec', 'Blanc', 'Dorad', 'Brav', 'Clar', 'Viej'], s, 11) +
      (a.endsWith('a') ? 'a' : 'o');
    return a + ' ' + adj;
  }
  if (k === 0 && b === 'sur-Lys') return a + '-sur-Lys';
  if (k === 5 && (b.length >= 5 || b[0] === b[0].toUpperCase() || roll(s, 5) < 0.26))
    return a + ' ' + b[0].toUpperCase() + b.slice(1);
  return a + (a.at(-1) === b[0] ? b.slice(1) : b);
}
// Match the geographic words the place lexicons actually emit. For example
// "Mar" stands alone in Spanish, whereas "María" is a personal name.
// Ambiguous roots (e.g. Urdu given names) need no shoreline constraint.
const waterTerms = [
  { river: /-sur-Lys$/ },
  { lake: /see$/ },
  { port: /port$/, sea: /mouth$/ },
  {
    sea: /(?:^| )(?:Mar|Costa)(?: |$)/,
    shore: /^Playa /,
    port: /^(?:Port|Puerto) /,
    river: /(?:^| )(?:Río|Arroyo)(?: |$)/
  },
  { port: /hamn$/, shore: /^Strand|strand$/, lake: /^Sjö|sjö$/ },
  { shore: /(?:Beach|[Bb]ay)$/, port: /(?:[Pp]ort|Harbor)$/, lake: /^Lake|[Ll]ake$/, river: /^River|River$/ },
  { sea: /^海/, shore: /[浜浦]$/, river: /川/ },
  { sea: /海/, port: /港$/, shore: /湾$/, lake: /湖$/, river: /[河江]/ },
  { river: /^नदी/ },
  { sea: / البحر$/ },
  { river: /^নদী/ },
  {
    sea: / Mar$/,
    shore: /(?:^| )Praia(?: |$)/,
    port: /^Porto /,
    lake: /(?:^| )Lagoa(?: |$)/,
    river: /(?:^| )Rio(?: |$)/
  },
  { shore: /^Teluk /, river: /^Sungai / },
  {},
  { lake: /^Озер/, river: /^Речн/ },
  { sea: /^Deniz/, lake: /^Göl|göl$/ },
  { sea: /^Costa | (?:Mare|Marina)$|^Marina /, port: /^Porto /, lake: /^Lago | Lago$/ }
];
export function waterNameKind(l, name) {
  const terms = waterTerms[l];
  for (const k in terms) if (terms[k].test(name)) return k;
}

// For a finite group generated together, reserve names in the group's stable
// order. A station and the neighbourhood it creates can share one name.
export function distinctName(l, s, used) {
  let name = placeName(l, s);
  for (let i = 1; i <= 72 && used.has(name); i++) name = placeName(l, hashInt(s + 2654435769 * i));
  used.add(name);
  return name;
}
// A grid street can continue into another ward. Allocate names in an order
// fixed by its line number, even if the player first arrives halfway along it.
// Memoise only the prefix needed by a live district. A band covers 48 lines
// on each axis, keeping work bounded at the far edge of a metropolis.
const gridNames = new WeakMap();
export function gridStreetName(language, lattice, key) {
  const { anchor, seed } = lattice;
  const i = Number(key.slice(1)),
    rank = (i < 0 ? -2 * i - 1 : 2 * i) * 2 + Number(key[0] === 'v'),
    base = rank - (rank % 96);
  let groups = gridNames.get(anchor);
  if (!groups) gridNames.set(anchor, (groups = new Map()));
  const k = language + '/' + seed + '/' + base;
  let group = groups.get(k);
  if (!group) groups.set(k, (group = { names: [], used: new Set() }));
  const { names, used } = group;
  while (base + names.length <= rank) {
    const r = base + names.length,
      index = Math.floor(r / 2),
      line = (r % 2 ? 'v' : 'h') + (index % 2 ? -(index + 1) / 2 : index / 2);
    const s = hash(line, seed);
    let name = streetName(language, s);
    for (let n = 1; n <= 32 && used.has(name); n++) name = streetName(language, hashInt(s + 2654435769 * n));
    used.add(name);
    names.push(name);
  }
  return names[rank - base];
}

// Main cuts are also planned for the overview, which skips smaller streets.
// Their names must be unaffected by any streets that only exist in detail.
export function streetRegister(boundary) {
  const names = new Set();
  for (const road of boundary) if (road.tags.name) names.add(road.tags.name);
  return { main: names, all: new Set(names) };
}

export function streetName(k, s, major = false, dest = '', distinctive = false) {
  if (k >= 6) return localStreet(k, s, major, dest, distinctive);
  const profile = profiles[k],
    base = pick(profile.streets, s, 29),
    n = hashInt(s + 7);
  const useDest = !!dest && roll(s, 36) < 0.69,
    alt = distinctive || roll(s, 5) < 0.42;
  const stem = alt ? placeName(k, n) : base;
  switch (k) {
    case 0:
      return useDest
        ? placePhrase(k, 'Route de @', dest)
        : pick(
            major
              ? ['Avenue ', 'Boulevard ', 'Avenue ']
              : ['Rue ', 'Rue ', 'Rue ', 'Rue ', 'Allée ', 'Rue ', 'Chemin '],
            s,
            1
          ) + (alt ? placePhrase(k, 'de @', stem) : base);
    case 1:
      return useDest
        ? dest + 'er Straße'
        : stem +
            (alt && major
              ? 'er Straße'
              : pick(
                  major
                    ? ['straße', 'allee', 'straße']
                    : ['straße', 'straße', 'weg', 'straße', 'gasse', 'ring', 'weg'],
                  s,
                  1
                ));
    case 3:
      return useDest ? 'Carretera de ' + dest : (major ? 'Avenida ' : 'Calle ') + (alt ? 'de ' + stem : base);
    case 4:
      return (
        (useDest ? dest : stem.replace('Storg', 'Stor')) +
        pick(['vägen', 'gatan', 'gatan', 'vägen', 'gränd'], s, 2)
      );
    default:
      return useDest
        ? dest + ' Road'
        : (stem === 'The' ? 'Old' : stem) +
            ' ' +
            pick(
              major
                ? ['Avenue', 'Road', 'Road', k === 5 ? 'Boulevard' : 'Way']
                : [
                    'Street',
                    'Road',
                    'Drive',
                    'Lane',
                    'Street',
                    'Road',
                    'Avenue',
                    'Place',
                    k === 5 ? 'Court' : 'Close',
                    'Way',
                    'Street'
                  ],
              s,
              1
            );
  }
}
// Proprietors, local place names and occasional short trade names give
// independent venues more variety than a single short list of brands.
const familyNames = [
  'Martin Dubois Fournier Caron Lefèvre Lambert Mercier Legrand Brunet Petit Dumas Renard Morel Perrin Duval Aubert Rousseau Faure Vidal Simon Giraud Laurent Hubert Roux',
  'Schmidt Maier Schulz Schneider Hoffmann Fischer Müller Braun Werner Richter Krüger Kramer Klein Huber Hartmann Becker Lorenz Weiss Jung Wagner Zimmermann Koch Bauer König',
  'Evans Walker Morgan Harris Edwards Wilson Foster Carter Bennett Shaw Dawson Hill Cooper Wood Reed Clarke Ward Hughes Parker Davies Bell Dixon Baker Ellis',
  'Torres Soto Navarro Ramírez Morales Ortiz Ramos Medina García Durán Romero Serrano Vega Díaz Reyes Rojas León Cruz Herrera Castro Márquez Cabrera Gil Suárez',
  'Andersson Bergström Lindgren Lund Bergqvist Sjöberg Johansson Blom Nilsson Nordin Sandberg Lindberg Holm Dahl Sjögren Ekström Olsson Nyström Lindén Ekberg Norberg Öberg Viklund Engström'
].map(s => s.split(' '));
const trades = {
  bakery: ['Boulangerie @', 'Bäckerei @', '@ Bakery', 'Panadería @', '@ Bageri'],
  doctors: ['Cabinet médical @', 'Arztpraxis @', '@ Medical Centre', 'Centro Médico @', '@ Vårdcentral'],
  dentist: ['Cabinet dentaire @', 'Zahnarztpraxis @', '@ Dental Practice', 'Clínica Dental @', '@ Tandvård'],
  optician: ['Optique @', 'Optik @', '@ Opticians', 'Óptica @', '@ Optik'],
  pharmacy: ['Pharmacie @', '@ Apotheke', '@ Pharmacy', 'Farmacia @', 'Apotek @'],
  books: ['Librairie @', 'Buchhandlung @', '@ Books', 'Librería @', '@ Bokhandel'],
  restaurant: ['Restaurant @', 'Gasthaus @', '@ Kitchen', 'Restaurante @', 'Restaurang @'],
  bar: ['Bar @', '@ Bar', '@ Bar', 'Bar @', 'Bar @'],
  bank: ['Banque @', '@ Bank', '@ Bank', 'Banco @', '@ Bank']
};
const branches = [
  'Bureau de poste de @',
  'Postfiliale @',
  '@ Post Office',
  'Oficina de Correos de @',
  'Postombud @',
  '@ Post Office',
  '@郵便局',
  '@邮局',
  '@ डाकघर',
  'مكتب بريد @',
  '@ ডাকঘর',
  'Correios @',
  'Kantor Pos @',
  '@ ڈاک خانہ',
  'Почтовое отделение «@»',
  '@ Postanesi',
  'Ufficio postale @'
];
// Short trade names have a preferred part of each neighbourhood. Rank them
// from the venue coordinate, so a shop across a block or tile boundary has
// the same priority when it is the only visible shop. Distinct branches
// with an explicit brand bypass this choice.
function localTradePriority(name, p) {
  const s = hash(name);
  const dx = p[0] / 820 - roll(s, 44),
    dy = p[1] / 820 - roll(s, 45);
  return (dx - Math.round(dx)) ** 2 + (dy - Math.round(dy)) ** 2 < 0.033;
}
const diningSigns = {
  0: [
    'Restaurant ',
    'Pizzeria ',
    'Osteria ',
    'Restaurant asiatique ',
    'Cuisine indienne ',
    'Bistrot ',
    'Auberge '
  ],
  1: ['Gasthaus ', 'Pizzeria ', 'Trattoria ', 'Asia Haus ', 'Indisches Restaurant ', 'Landgasthof ', 'Wirtshaus '],
  2: [' Kitchen', ' Pizza', ' Trattoria', ' Asian Kitchen', ' Curry House', ' Table', ' Grill'],
  3: ['Restaurante ', 'Pizzería ', 'Trattoria ', 'Cocina Asiática ', 'Restaurante Indio ', 'Mesón ', 'Casa '],
  4: ['Restaurang ', 'Pizzeria ', 'Trattoria ', 'Asiatisk restaurang ', 'Indisk restaurang ', 'Värdshus ', 'Kök '],
  6: ['食堂', 'ピザ', 'イタリア料理店', 'アジア料理店', 'インド料理店', '郷土料理店', 'ごはん処'],
  7: ['餐厅', '披萨', '意式餐厅', '餐厅', '印度餐厅', '地方菜馆', '家常菜馆'],
  8: [' भोजनालय', ' पिज़्ज़ा', ' इटालियन किचन', ' एशियन किचन', ' भोजनालय', ' ढाबा', ' रसोई'],
  9: ['مطعم ', 'بيتزا ', 'مطعم إيطالي ', 'مطعم آسيوي ', 'مطعم هندي ', 'مطبخ ', 'دار '],
  10: [
    ' রেস্তোরাঁ',
    ' পিৎজা',
    ' ইতালীয় রেস্তোরাঁ',
    ' এশীয় রেস্তোরাঁ',
    ' ভারতীয় রেস্তোরাঁ',
    ' খাবার ঘর',
    ' রান্নাঘর'
  ],
  11: [
    'Restaurante ',
    'Pizzaria ',
    'Trattoria ',
    'Cozinha Asiática ',
    'Restaurante Indiano ',
    'Cozinha ',
    'Cantina '
  ],
  12: ['Warung ', 'Pizza ', 'Trattoria ', 'Dapur Asia ', 'Restoran India ', 'Rumah Makan ', 'Dapur '],
  13: [
    ' ریستوران',
    ' پیزا',
    ' اطالوی ریستوران',
    ' ایشیائی ریستوران',
    ' بھارتی ریستوران',
    ' ڈھابا',
    ' باورچی خانہ'
  ],
  14: ['Ресторан ', 'Пиццерия ', 'Траттория ', 'Азиатское кафе ', 'Индийский ресторан ', 'Трактир ', 'Столовая '],
  15: [' Lokantası', ' Pizza', ' İtalyan Mutfağı', ' Asya Mutfağı', ' Hint Mutfağı', ' Sofrası', ' Mutfağı'],
  16: [
    'Trattoria ',
    'Pizzeria ',
    'Ristorante ',
    'Ristorante asiatico ',
    'Ristorante indiano ',
    'Osteria ',
    'Locanda '
  ]
};
const cuisines = ['restaurant', 'pizza', 'italian', 'asian', 'indian', 'regional', 'local'];
const coffeeSigns = ['咖啡馆', '咖啡', '咖啡屋', '咖啡社'];
export function venueName(town, seed, occupant, p, used, street) {
  const { type, cuisine, brand } = occupant;
  if (brand) return brand;
  const l = town.l;
  let name;
  for (let n = 0; n <= 12; n++) {
    const s = n ? hashInt(seed + n * 2654435769) : seed;
    name = facilityName(l, s, type, town.name);
    let houseCuisine = false;
    if (type === 'restaurant' && cuisine) {
      const patterns = diningSigns[l === 5 ? 2 : l],
        i = cuisines.indexOf(cuisine);
      if (i > 0) {
        houseCuisine = patterns[0] === patterns[i];
        name = name.replace(patterns[0], patterns[i]);
      }
    } else if (l === 7 && type === 'cafe') {
      name = name.replace(coffeeSigns[0], pick(coffeeSigns, street ? hash(street) : s, 47));
    }
    if (used.has(name)) continue;
    // Keep the small stock of short brand names local. Other premises draw
    // on the wider place vocabulary and independent proprietors.
    const common =
      l < 6
        ? roll(s, 18) < 0.17 || (['bar', 'pub', 'restaurant', 'fast_food'].includes(type) && roll(s, 3) < 0.1)
        : roll(s, 8) < ([11, 16].includes(l) ? 0.3 : 0.11);
    if (!common || houseCuisine || localTradePriority(name, p) || n === 12) break;
  }
  return name;
}
// Allocate dedications on the complete plan, before a query selects
// individual plots. An unrelated town can still have the same church.
export function nameWorshipSites(town, blocks) {
  const named = [];
  for (const b of blocks.filter(b => b.kind === 'church').sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) {
    const neighbours = named.filter(g => dist2(g.c, b.c) < 2400 ** 2);
    let name;
    for (let i = 0; i <= 48; i++) {
      const s = i ? hashInt(b.s + 2654435769 * i) : b.s;
      name = facilityName(town.l, s, 'church', town.name);
      if (!neighbours.some(g => g.worshipName === name)) break;
      if (i === 48) {
        const road = b.roads.find(f => f.tags.name);
        if (road) name += ' · ' + road.tags.name;
      }
    }
    b.worshipName = name;
    named.push(b);
  }
}

export function facilityName(k, s, type, town) {
  if (type === 'post_office') return placePhrase(k, branches[k], placeName(k, hashInt(s)));
  if (k >= 6) return localFacility(k, s, type, town);
  const p = profiles[k],
    name = placeName(k, hashInt(s)),
    english = k === 2 || k === 5;
  if (type === 'station') return english ? town + ' Station' : placePhrase(k, p.station + '@', town);
  if (type === 'park') return english ? name + ' Park' : placePhrase(k, p.park + '@', name);
  if (type === 'school') return english ? name + ' School' : p.school + name;
  if (type === 'hospital') return english ? name + ' Hospital' : p.hospital + name;
  if (type === 'church')
    return (
      p.church +
      pick(
        [
          ['Paul', 'Pierre', 'Jacques', 'Martin', 'Jean', 'Michel'],
          ['Jakob', 'Peter', 'Martin', 'Johann', 'Georg'],
          ['Mary’s', 'Paul’s', 'Thomas’', 'Anne’s'],
          ['Pedro', 'Juan', 'Lucas', 'Miguel'],
          ['Erik', 'Petri', 'Olof'],
          ['Thomas', 'Mary', 'Paul', 'George']
        ][k],
        s,
        5
      )
    );
  const locale = english ? 2 : k;
  const base = roll(s, 18) < 0.17 ? pick(familyNames[locale], s, 11) : name;
  if (type === 'hotel') return english ? base + ' Hotel' : p.hotel + base;
  if (type === 'cafe') return english ? base + ' Coffee' : p.cafe + base;
  if (['bar', 'pub', 'restaurant', 'fast_food'].includes(type) && roll(s, 3) < 0.1) return pick(p.brand, s, 1);
  if (type === 'pub' && english) return 'The ' + base + ' Arms';
  if (type === 'pub' || type === 'fast_food') return base;
  if (trades[type]) return trades[type][locale].replace('@', base);
  const retail = {
    0: ['& Fils', 'Marché', '& Cie', 'Services', 'Plus', 'Rive', 'Centre', 'Boutique'],
    1: ['& Söhne', 'Markt', '& Partner', 'Handel', 'Hof', 'Haus', 'Zentrum'],
    2: ['& Co', 'House', '& Sons', 'Express', 'Stores', 'Market', 'Corner', 'Trading'],
    3: ['y Hermanos', 'Centro', 'Mercado', 'y Cía', 'Plaza', 'Comercio', 'Sol'],
    4: ['& Söner', 'Handel', 'Butik', 'Hallen', 'Torget', 'Centrum', 'Huset']
  };
  return base + ' ' + pick(retail[locale], s, 77);
}
