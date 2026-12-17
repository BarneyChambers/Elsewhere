import {
  gridHash,
  hashInt,
  roll,
  pick,
  dist2,
  noise,
  add,
  sub,
  lerp,
  dot,
  pad,
  bounds,
  hits,
  eachCell,
  polygon
} from './math.js';

// Language is a continuous regional field independent of the geometry profile.
// The two English styles share one language code. A settlement inherits the
// language at its founding centre, including its streets and businesses.
export const languages = [
  ['fr', 'French', 'Français'],
  ['de', 'German', 'Deutsch'],
  ['en', 'English', 'English'],
  ['es', 'Spanish', 'Español'],
  ['sv', 'Swedish', 'Svenska'],
  ['en', 'English', 'English'],
  ['ja', 'Japanese', '日本語'],
  ['zh', 'Mandarin Chinese', '中文'],
  ['hi', 'Hindi', 'हिन्दी'],
  ['ar', 'Arabic', 'العربية'],
  ['bn', 'Bengali', 'বাংলা'],
  ['pt', 'Portuguese', 'Português'],
  ['id', 'Indonesian', 'Bahasa Indonesia'],
  ['ur', 'Urdu', 'اردو'],
  ['ru', 'Russian', 'Русский'],
  ['tr', 'Turkish', 'Türkçe'],
  ['it', 'Italian', 'Italiano']
].map(([code, name, native], index) => ({ code, name, native, index }));
export const languageList = languages.filter(l => l.index !== 5);
// This is a neighbourhood graph for a fictional world with a limited set of
// languages. Adjacent entries are geographic analogues, not language families.
// Multiple adjacent cells grow together. Reflecting the graph beyond its edges
// keeps distant packs from colliding at an arbitrary world seam.
export const LANGUAGE_SCALE = 1040000;
const languageGeography = [
  'en en en sv sv sv ru ru ru ru ru ru ru ru',
  'en en en sv sv ru ru ru ru ru ru ru ru ja',
  'en en fr de de ru ru ru ru zh zh zh ja ja',
  'en fr fr de de tr tr tr zh zh zh zh ja ja',
  'pt es fr it it tr tr ur ur hi zh zh zh ja',
  'pt es es it it ar ar ur ur hi bn zh zh id',
  'pt pt es it it ar ar ar ur hi bn bn id id',
  'pt pt es es it ar ar ar ur hi hi id id id'
].map(row => row.split(' ').map(code => languages.find(t => t.code === code).index));
const origins = [
  [2, 3],
  [4, 2],
  [1, 1],
  [1, 5],
  [4, 1],
  null,
  [13, 3],
  [10, 3],
  [9, 6],
  [6, 6],
  [10, 5],
  [0, 5],
  [12, 7],
  [8, 5],
  [6, 1],
  [6, 3],
  [3, 4]
];
function fold(i, n) {
  const k = ((i % (n * 2)) + n * 2) % (n * 2);
  return k < n ? k : 2 * n - 1 - k;
}
export function languageFrame(w) {
  if (w._languageFrame) return w._languageFrame;
  const s = w.s,
    home = languageList[Math.floor(roll(gridHash(s + 47, 0, 0), 2) * languageList.length)].index;
  const angle = (roll(s, 524) - 0.5) * 2.68,
    cs = Math.cos(angle),
    sn = Math.sin(angle);
  const sx = roll(s, 517) < 0.5 ? -1 : 1,
    sy = roll(s, 520) < 0.5 ? -1 : 1;
  // Two reversible shears bend borders at several scales. The inverse is also
  // used when drawing the overlay, so household names and map colours agree.
  function bend(h, t) {
    return (
      214000 * noise(h, t / 1530000, 3) +
      92700 * noise(h + 1, t / 462000, 1) +
      26000 * noise(h + 2, t / 125000, 5) +
      7100 * noise(h + 3, t / 33600, 7) +
      1460 * noise(h + 4, t / 7370, 4)
    );
  }
  const ox = bend(s + 960, 0),
    oy = bend(s + 970, 0);
  function rotate([x, y]) {
    return [(x * cs + y * sn) * sx, (y * cs - x * sn) * sy];
  }
  function warp(p) {
    let [x, y] = rotate(p);
    x += bend(s + 960, y) - ox;
    return [x, y + bend(s + 970, x) - oy];
  }
  function unwarp([x, y]) {
    y -= bend(s + 970, x) - oy;
    x -= bend(s + 960, y) - ox;
    return [cs * x * sx - sn * y * sy, sn * x * sx + cs * y * sy];
  }
  return (w._languageFrame = { origin: origins[home], rotate, warp, unwarp });
}
function province(w, i, j) {
  const [ix, iy] = languageFrame(w).origin;
  const row = languageGeography[fold(j + iy, languageGeography.length)];
  return row[fold(i + ix, row.length)];
}
function provinceCentre(s, i, j) {
  if (!i && !j) return [0, 0];
  const h = gridHash(s + 47, i, j);
  return [(i + 0.633 * (roll(h, 3) - 0.5)) * LANGUAGE_SCALE, (j + 0.633 * (roll(h, 4) - 0.5)) * LANGUAGE_SCALE];
}
export function languageCell(w, i, j) {
  const p = provinceCentre(w.s, i, j);
  return { id: i + '/' + j, i, j, l: province(w, i, j), p, anchor: languageFrame(w).unwarp(p) };
}
// Cell identity is useful for politics even where two neighbours have
// the same language. Language-only calls need no allocated shape.
export function languageAt(w, p, asCell = false) {
  const a = languageFrame(w).warp(p),
    ix = Math.round(a[0] / LANGUAGE_SCALE),
    iy = Math.round(a[1] / LANGUAGE_SCALE);
  let d = Infinity,
    x = ix,
    y = iy;
  // A site two indices away is outside the nearest candidate's maximum reach.
  for (let i = ix - 1; i <= ix + 1; i++)
    for (let j = iy - 1; j <= iy + 1; j++) {
      const score = dist2(a, provinceCentre(w.s, i, j));
      if (score < d) {
        d = score;
        x = i;
        y = j;
      }
    }
  return asCell ? languageShape(w, x, y) : province(w, x, y);
}
export function namingStyle(w, p, k) {
  const l = languageAt(w, p);
  return l === 2 && k === 5 ? 5 : l;
}
const palettes = [
  '#7b5ca2',
  '#cf7f2b',
  '#1f977d',
  '#ac5650',
  '#2688b7',
  '#1f977d',
  '#c45882',
  '#bb4c31',
  '#986748',
  '#296d82',
  '#62984b',
  '#b49726',
  '#5578b7',
  '#596c39',
  '#796fc7',
  '#ae7443',
  '#73914c'
];
// Clip a convex cell to the half-plane closer to p. All callers work in
// one warped frame, so an administrative border can end on a language edge.
export function bisectRegion(ring, p, other) {
  const axis = sub(other, p),
    mid = lerp(other, p, 0.5),
    cut = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      q = ring[(i + 1) % ring.length],
      x = dot(sub(a, mid), axis),
      y = dot(sub(q, mid), axis);
    if (x <= 0) cut.push(a);
    if ((x < 0 && y > 0) || (x > 0 && y < 0)) cut.push(lerp(a, q, x / (x - y)));
  }
  return cut;
}
export function languageShape(w, i, j) {
  return w.cultures.get(i + '/' + j, () => {
    const owner = languageCell(w, i, j),
      p = owner.p;
    let ring = [
      [-2, -2],
      [2, -2],
      [2, 2],
      [-2, 2]
    ].map(t => add(p, t, LANGUAGE_SCALE));
    const neighbours = [];
    // An opposite jitter of .633 cells cannot put a neighbour three steps
    // away within twice the maximum nearest-site radius.
    for (let u = -2; u <= 2; u++)
      for (let v = -2; v <= 2; v++)
        if (u || v) {
          const x = i + u,
            y = j + v,
            q = provinceCentre(w.s, x, y);
          neighbours.push({ i: x, j: y, id: x + '/' + y, p: q, l: province(w, x, y) });
          ring = bisectRegion(ring, p, q);
        }
    const opposite = ring.map((a, k) => {
      const mid = lerp(a, ring[(k + 1) % ring.length], 0.5);
      let d = Infinity,
        other;
      for (const t of neighbours) {
        const r = dist2(mid, t.p);
        if (r < d) {
          other = t;
          d = r;
        }
      }
      return other;
    });
    return { ...owner, ring, opposite, box: bounds(ring) };
  });
}

export function eachLanguageShape(w, b, visit) {
  const { rotate } = languageFrame(w),
    L = LANGUAGE_SCALE;
  const frame = bounds(
    [
      [b[0], b[1]],
      [b[2], b[1]],
      [b[0], b[3]],
      [b[2], b[3]]
    ].map(rotate)
  );
  const close = pad(frame, 690000);
  eachCell(pad(close, L * 1.52), L, (i, j) => {
    const cell = languageShape(w, i, j);
    if (hits(cell.box, close)) visit(cell, close);
  });
}
// The optional thematic overlay omits internal borders between cultures
// with the same language.
export function languageRegions(w, b, z = 7) {
  const out = [],
    { unwarp } = languageFrame(w);
  eachLanguageShape(w, b, (owner, close) => {
    const { ring, l } = owner;
    const ps = [],
      edges = [];
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k],
        q = ring[(k + 1) % ring.length],
        other = owner.opposite[k];
      const boundary = other.l !== l,
        edge = [];
      const visible = hits(bounds([a, q]), close);
      const step = z < 5 ? 9600 : z < 7 ? 5400 : z < 9 ? 2800 : z < 12 ? 1600 : 640;
      const n = Math.max(1, Math.ceil(Math.sqrt(dist2(a, q)) / (visible ? step : 80000)));
      for (let m = 0; m < n; m++) {
        const vertex = unwarp(lerp(a, q, m / n));
        ps.push(vertex);
        if (boundary) edge.push(vertex);
      }
      if (boundary) {
        edge.push(unwarp(q));
        edges.push({ p: edge, other: languages[other.l].code });
      }
    }
    if (!hits(bounds(ps), b)) return;
    out.push(
      polygon(
        'language/' + owner.id,
        ps,
        {},
        { surface: 'language', lang: languages[l], color: palettes[l], anchor: owner.anchor, edges }
      )
    );
  });
  return out;
}

// Each pattern puts the local stem at @. The packs use original combinations
// of common geographical stems. A generated combination may also exist on Earth.
const lexicons = {};
function words(s) {
  return s.split('|');
}
function makeLexicon(l, heads, tails, streets, minor, major, nouns, brands, shops, road, motor) {
  const places = {};
  const categories =
    'station park school hospital church hotel cafe railway beach light marina harbour pier airport'.split(' ');
  const a = words(nouns);
  if (a.length !== categories.length) throw Error('Incomplete language ' + l);
  categories.forEach((k, i) => (places[k] = a[i]));
  const business = {};
  const types = 'restaurant bakery pharmacy supermarket bank books florist bar clothes shop doctors dentist optician'.split(' ');
  const b = words(shops);
  if (b.length !== types.length) throw Error('Incomplete business names ' + l);
  types.forEach((k, i) => (business[k] = b[i]));
  lexicons[l] = {
    heads: words(heads),
    tails: words(tails),
    streets: words(streets),
    major: words(major),
    minor: words(minor),
    places,
    brands: words(brands),
    business,
    road,
    motor
  };
}
makeLexicon(
  6,
  '青|若|花|井|山|水|桜|小|大|緑|川|長|石|本|松|西|北|南|高|森|白|雪|新|赤|豊|中|宮|神|東|岩|春|朝|平|杉|吉|浅|清|富|明|黒|竹|海|藤|月|美|星|秋|光|谷|柳|池',
  '山|川|岡|野|田|原|坂|崎|沢|浜|丘|町|里|谷|森|島|橋|宮|村|沼|浦|台|井|瀬|見|津|平|口|城|根|尾|木|岸|園|部|山田|ヶ丘',
  '中央|駅前|旭|平和|昭和|桜|公園|海岸|緑|大橋|本町|南|川端|銀座|天神|小松|富士見|宮前|大手|市場|中町|西口|青葉|弥生|松原|花園|並木|東山|北浜|春日|若松',
  '@通り|@小路|@通り|@坂',
  '@大通り|@街道|@通り',
  '@駅|@公園|@小学校|@病院|@神社|ホテル@|喫茶@|@線|@海岸|@灯台|@マリーナ|@港|@桟橋|@空港',
  'ひかり|桜庭|青空|すみれ|大和|あかり|夕凪|みどり|あおい|つばき|白鳥|小春|ひなた|若葉|つばめ|なぎさ|桃花',
  '@食堂|@ベーカリー|@薬局|@スーパー|@銀行|@書店|@花店|酒場@|@洋服店|@商店|@医院|@歯科医院|@眼鏡店',
  '',
  'E'
);
makeLexicon(
  7,
  '青|白|南|东|龙|长|山|石|大|明|临|阳|金|永|安|云|海|北|西|新|广|江|松|平|泉|花|明月|春|河|双|高|中|景|常|宁|上|桂|柳|兴|顺|福|红|华|天|绿|丰|清|凤|鹿|太|锦',
  '安|河|口|州|湾|山|水|泉|溪|湖|海|桥|林|宁|江|阳|南|港|平|原|城|关|川|岭|台|兴|陵|村|源|田|岗|峰|谷|门|沙|塘|洲|浦|亭',
  '人民|中山|新民|和平|胜利|解放|滨江|东风|新华|花园|建设|文化|青年|向阳|南湖|中心|学院|新城|朝阳|沿河|北门|中兴|龙湖|友谊|春华|长江|老街|幸福|松林|东湖',
  '@路|@街|@巷|@路|@里',
  '@大道|@大街|@北路|@南路',
  '@站|@公园|@小学|@医院|@寺|@宾馆|@咖啡馆|@线|@海滩|@灯塔|@游艇港|@港|@码头|@机场',
  '春风|明珠|悦来|如意|金龙|兴隆|四季|百合|长春|同心|阳光|春晓|天和|金叶|向阳|和丰|吉祥',
  '@餐厅|@面包店|@药房|@超市|@银行|@书店|@花店|@酒吧|@服饰|@商店|@诊所|@口腔诊所|@眼镜店',
  'G',
  'S'
);
makeLexicon(
  8,
  'आनंद|अमर|उदय|कृष्ण|राम|देव|नव|गंगा|रतन|सरस|शिव|विजय|सूरज|राज|वसंत|लक्ष्मी|कमल|गोविंद|प्रेम|जय|शांति|मोहन|हरि|माधव|कैलाश|सागर|श्याम|चंद्र|गुलाब|सुंदर|मंगल|अर्जुन|काशी|नंद|सूर्य|अशोक|पीपल|नदी|कुसुम|लाल',
  'पुर|नगर|गढ़|गंज|बाग|धाम|पुरा|विहार|खेड़ा|कोट|ग्राम|गाँव|बस्ती|तीर्थ|पुरी|घाट|पट्टी|खेत|पथ|सर|पुरम',
  'गांधी|बाज़ार|नेहरू|रेलवे|शिवाजी|कमला|आज़ाद|विकास|सदर|मालवीय|मंदिर|बसंत|गोपाल|राजेंद्र|दयानंद|स्टेशन|नदी|पुराना किला|सुभाष|सरोजिनी|स्कूल|जनता|नया बाज़ार|तिलक|पोखर|कचहरी',
  '@ मार्ग|@ गली|@ रोड',
  '@ मार्ग|@ मुख्य मार्ग|@ रोड',
  '@ स्टेशन|@ उद्यान|@ विद्यालय|@ अस्पताल|@ मंदिर|होटल @|@ कैफ़े|@ रेल मार्ग|@ तट|@ प्रकाशस्तंभ|@ नौका घाट|@ बंदरगाह|@ घाट|@ हवाई अड्डा',
  'सूरज|उत्सव|मिलन|कृष्णा|आशा|संगम|दीपक|शांति|चाँदनी|गुलमोहर|गंगा|गणेश|अपना|कमल|तारा|सुबह|उज्ज्वल',
  '@ भोजनालय|@ बेकरी|@ मेडिकल|@ बाज़ार|@ बैंक|@ पुस्तक भंडार|@ पुष्पालय|@ बार|@ वस्त्रालय|@ स्टोर|@ क्लिनिक|@ दंत चिकित्सालय|@ चश्मा घर',
  'NH ',
  'NE '
);
makeLexicon(
  9,
  'وادي|برج|كفر|عين|قلعة|تلة|قرية|دار|بئر|حصن|رأس|مرج|مدينة|جبل|واحة|باب|سهل|روضة|تل|بستان|نبع|ضاحية|مروج|حقول|سوق|ديار',
  'النور|الزيتون|السلام|الذهب|الجبل|النخيل|القمر|الأرز|الشمس|الصباح|الخير|البحر|الوادي|الصفصاف|الكرم|الورد|السرو|الضياء|الواحة|الريحان|الروضة|الندى|النجوم|الأمل|الربيع|الرمل|الصخر|الياسمين|الرمان|الأمان|القصور|النسيم|الصفا|السدرة|البيادر',
  'الملك|السوق|المدرسة|الميناء|الحديقة|الفجر|الاستقلال|النخيل|النهر|الجامعة|المحطة|الحرية|النصر|الجسر|المطار|القصر|الميدان|الورود|السلام|الزيتون|الصناعة|الفنون|الشاطئ|النور',
  'شارع @|زقاق @|شارع @|درب @',
  'طريق @|شارع @ الرئيسي',
  'محطة @|حديقة @|مدرسة @|مستشفى @|مسجد @|فندق @|مقهى @|خط @|شاطئ @|منارة @|مرسى @|ميناء @|رصيف @|مطار @',
  'الواحة|الوردة|النجمة|البحر|الأمل|الشام|الشروق|الياسمين|النور|الريف|دار القمر|الشرق|المدينة|الأصيل|السنابل|الغزال',
  'مطعم @|مخبز @|صيدلية @|أسواق @|بنك @|مكتبة @|زهور @|استراحة @|أزياء @|متجر @|عيادة @|عيادة أسنان @|نظارات @',
  'R',
  'A'
);
makeLexicon(
  10,
  'শান্তি|আনন্দ|সোনার|রাম|কৃষ্ণ|মাধব|নব|গোপাল|জয়|বসন্ত|চাঁদ|বড়|দেব|লক্ষ্মী|গঙ্গা|সুর্য|মোহন|শ্রী|কাজী|রূপ|আলম|ফুল|চন্দ্র|নদী|পদ্মা|হরি|কাঞ্চন|রাজ|কালী|জামাল|সুবর্ণ|উত্তর|মধু|সাগর|সোনাই|শাহ|নীল|আশা|প্রেম',
  'পুর|গঞ্জ|নগর|বাড়ি|তলা|ডাঙা|হাট|খালী|পাড়া|নগরী|বাগ|ঘাট|দিয়া|কান্দি|দীঘি|বাটি|গ্রাম|চর|গড়|তলী|বাজার|বন',
  'স্টেশন|বাজার|নদী|কলেজ|হাসপাতাল|রেলওয়ে|বাগান|স্বাধীনতা|পূর্ব|উত্তর|পশ্চিম|স্কুল|জলাশয়|শহীদ|পুকুর|গোলাপ|শান্তি|কাজী|বিজয়|মসজিদ|মন্দির|নবীন|চাঁদ|বন্দর',
  '@ রোড|@ সড়ক|@ লেন|@ গলি',
  '@ সড়ক|@ মহাসড়ক|@ সরণি',
  '@ স্টেশন|@ উদ্যান|@ বিদ্যালয়|@ হাসপাতাল|@ মন্দির|হোটেল @|@ ক্যাফে|@ রেলপথ|@ সৈকত|@ বাতিঘর|@ নৌঘাট|@ বন্দর|@ ঘাট|@ বিমানবন্দর',
  'রূপালী|আশা|পদ্মা|সাগর|তারকা|মিলন|সূর্য|বন্ধু|জোনাকি|মধুমতি|নতুন|তারা|শাপলা|বসন্ত|ঝিলিক|আনন্দ',
  '@ রেস্তোরাঁ|@ বেকারি|@ ফার্মেসি|@ সুপারমার্কেট|@ ব্যাংক|@ বইঘর|@ ফুলঘর|@ বার|@ বস্ত্রালয়|@ স্টোর|@ ক্লিনিক|@ ডেন্টাল ক্লিনিক|@ চশমা ঘর',
  'N',
  'E'
);
makeLexicon(
  11,
  'Água|Porto|Vale|Vila|Santa Luzia|Morro|Campo|Serra|Pedra|Rio|Lagoa|Praia|Portela|Ribeira|São Miguel|Belmonte|São Bento|Monte|Ilha|Várzea|Alto|Jardim|Santa Cruz|Foz|Ponte|Ponta|Riacho|Boa Vista|São João|Canto|Paraíso|Pátio|Rosa|Portão|Arco|São Tomé',
  'da Serra|do Sol|do Norte|das Águas|das Flores|da Praia|do Sul|do Vale|de Baixo|dos Montes|do Rio|do Monte|das Pedras|da Mata|do Mar|da Ponte|da Fonte|do Campo|do Castelo|da Rocha|da Esperança|da Lagoa|das Oliveiras|do Jardim|do Pinhal|da Cruz|das Palmeiras',
  'das Flores|do Mercado|da Liberdade|da Estação|do Comércio|do Sol|do Porto|das Palmeiras|da Escola|do Carmo|do Castelo|da Igreja|de São João|da Ponte|da Fonte|das Oliveiras|do Mar|Central|da Paz|da República|do Parque|do Ouro|da Saudade|da Praia|da Vitória',
  'Rua @|Rua @|Travessa @|Alameda @',
  'Avenida @|Estrada @',
  'Estação de @|Parque de @|Escola de @|Hospital de @|Igreja de @|Hotel @|Café @|Linha de @|Praia de @|Farol de @|Marina de @|Porto de @|Cais de @|Aeroporto de @',
  'Horizonte|Esquina|Aurora|Primavera|Estrela|Central|Boa Vista|Sol Nascente|Jardim|Praça|Atlântico|Pôr do Sol|Sabor|Brisa|Alvorada|Mirante',
  'Restaurante @|Padaria @|Farmácia @|Supermercado @|Banco @|Livraria @|Florista @|Bar @|Moda @|Casa @|Clínica @|Clínica Dentária @|Ótica @',
  'N',
  'A'
);
makeLexicon(
  12,
  'Tanjung|Bukit|Kota|Taman|Gunung|Teluk|Pulau|Bandar|Rawa|Batu|Cipta|Sungai|Muara|Pasir|Karang|Suka|Mekar|Wana|Sumber|Pondok|Pulo|Kampung|Tirta|Bumi|Banyu|Kebon|Puncak|Cahaya|Pagar|Tegal|Sawah|Marga|Pekon|Tanah|Kuala|Padang|Nusa',
  'Baru|Indah|Lama|Sari|Besar|Jaya|Makmur|Harapan|Kecil|Agung|Utara|Selatan|Barat|Timur|Mulya|Mas|Raya|Asri|Sejahtera|Hijau|Tinggi|Maju|Biru|Abadi|Putih|Damai|Wangi|Permai|Kencana|Raharja|Tengah',
  'Merdeka|Sudirman|Melati|Mawar|Diponegoro|Sawo|Kenanga|Cempaka|Anggrek|Pemuda|Srikaya|Nusa Indah|Siliwangi|Pahlawan|Cendana|Teratai|Pasar|Stasiun|Pendidikan|Kebun|Rajawali|Merpati|Mangga|Semangka|Garuda',
  'Jalan @|Jalan @|Gang @',
  'Jalan Raya @|Jalan @',
  'Stasiun @|Taman @|Sekolah @|Rumah Sakit @|Masjid @|Hotel @|Kedai Kopi @|Jalur @|Pantai @|Mercusuar @|Marina @|Pelabuhan @|Dermaga @|Bandara @',
  'Melati|Bintang|Purnama|Pelangi|Maju Jaya|Makmur|Nusantara|Sejahtera|Sinar Baru|Sahabat|Murni|Bahagia|Harapan|Sentosa|Permata|Dewi',
  'Warung @|Toko Roti @|Apotek @|Pasar @|Bank @|Toko Buku @|Toko Bunga @|Kedai @|Busana @|Toko @|Klinik @|Klinik Gigi @|Optik @',
  'N',
  'T'
);
makeLexicon(
  13,
  'نور|فیصل|شاہ|گل|کریم|رحمت|نیا|حسن|علی|اقبال|حیدر|ظفر|سعید|بہار|چاند|فخر|امین|سلیم|اسلام|رشید|محمد|احمد|سردار|ناصر|شمس|ایمان|نصیر|آصف|کمال|مراد|حبیب|پیر|عزیز|لطیف|خیر|قاسم|بدر|منصور',
  'آباد|نگر|پور|گڑھ|کوٹ|شہر|والا|باغ|گنج|پورہ|درہ|کلاں|ٹاؤن|منڈی|گاؤں|خیل|کالونی|چک|بستی|محلہ',
  'قائد اعظم|اقبال|بازار|اسٹیشن|شاہی|مسجد|مدرسہ|چاندنی|پھول|کالج|گلاب|نہر|ریلوے|جناح|آزادی|باغ|صدر|ہسپتال|کچہری|راوی|میدان|پل|نیا بازار',
  '@ روڈ|گلی @|سڑک @',
  'شاہراہ @|@ روڈ',
  '@ اسٹیشن|@ پارک|@ اسکول|@ ہسپتال|مسجد @|ہوٹل @|کیفے @|@ ریلوے لائن|ساحل @|@ روشنی مینار|@ مرینا|بندرگاہ @|@ گھاٹ|@ ہوائی اڈہ',
  'سحر|چاند|ستارہ|فردوس|گلاب|روشنی|خوشبو|دوست|بہار|شبنم|صدف|پھول|نیا سویرا|جنت|عروج|آبشار',
  '@ ریستوران|@ بیکری|@ فارمیسی|@ مارکیٹ|@ بینک|@ کتب خانہ|@ پھول گھر|@ کیفے|@ کپڑے|@ اسٹور|@ کلینک|@ ڈینٹل کلینک|@ عینک گھر',
  'N-',
  'M-'
);
makeLexicon(
  14,
  'Берёз|Соснов|Михайл|Гор|Бел|Зелён|Орл|Вишнёв|Светл|Камен|Нов|Красн|Лесн|Речн|Вят|Зареч|Родник|Озер|Север|Дуб|Малин|Лугов|Верхн|Урал|Тих|Клин|Боров|Гром|Мир|Волков|Сокол|Злат|Полян|Мост|Василь|Медвеж|Лип|Никол|Иван|Петр|Степан|Яр|Яблон|Павл',
  'овск|овка|оград|оречье|инск|ино|огорск|ов|ово|ское|огорье|ополь|ец|ка|ово|ин|овский|ск|евск|оградск|ицы|орск|ово|ино',
  'Центральная|Лесная|Береговая|Садовая|Октябрьская|Советская|Новая|Зелёная|Северная|Парковая|Школьная|Речная|Южная|Железнодорожная|Молодёжная|Полевая|Рабочая|Почтовая|Заводская|Кленовая|Набережная|Солнечная|Луговая|Сосновая|Спортивная|Тихая',
  '@ улица|улица Мира|@ улица|@ улица',
  '@ улица|@ магистраль',
  'Станция @|Парк «@»|Школа «@»|Больница «@»|Храм «@»|Гостиница «@»|Кофейня «@»|Линия «@»|Пляж «@»|Маяк «@»|Яхт-клуб «@»|Порт @|Причал @|Аэропорт @',
  'Заря|Лето|Уют|Звезда|Север|Весна|Берёзка|Надежда|Солнце|Теремок|Огонёк|Мир|Восход|Сказка|Успех|Лилия|Радуга',
  'Ресторан «@»|Пекарня «@»|Аптека «@»|Супермаркет «@»|Банк «@»|Книжный магазин «@»|Цветы «@»|Бар «@»|Одежда «@»|Магазин «@»|Клиника «@»|Стоматология «@»|Оптика «@»',
  'Р-',
  'М-'
);
makeLexicon(
  15,
  'Ak|Kara|Yeşil|Kızıl|Altın|Gök|Gül|Boz|Yukarı|Yeni|Yıldız|Orta|Taş|Çam|Çınar|Aşağı|Güneş|Bahçe|Güzel|Kavak|Kaya|Küçük|Büyük|Eski|Deniz|Şahin|Sarı|Kır|Öz|Kemer|Aydın|Göl|Ulu|Bey|Çiçek|Işık|Kurt|Kiraz|Çay|Ardıç|Pınar|Doğan|Yayla|Demir',
  'dere|ova|köy|tepe|pınar|hisar|kent|kale|yaka|yurt|dağ|göl|çeşme|bayır|çay|taş|ören|su|bahçe|orman|bel|kaya|ova|saray|alan|ada|köprü',
  'Atatürk|Cumhuriyet|İstasyon|Çınar|Okul|İnönü|Fatih|Bahçe|Kale|Sahil|Deniz|Gazi|Zafer|Çiçek|Millet|Güneş|Mimar Sinan|Lale|Barış|Yıldız|Hürriyet|Pazar|Çam|Kiraz|İstiklal|Çeşme',
  '@ Sokak|@ Sokağı|@ Caddesi',
  '@ Caddesi|@ Bulvarı',
  '@ İstasyonu|@ Parkı|@ İlkokulu|@ Hastanesi|@ Camii|@ Oteli|@ Kafe|@ Hattı|@ Plajı|@ Feneri|@ Marina|@ Limanı|@ İskelesi|@ Havalimanı',
  'Yıldız|Lale|Çınar|Güneş|Deniz|Mavi|İnci|Bereket|Dostlar|Bahar|Gül|Umut|Derya|Köşe|Doğa|Yakamoz|Pınar',
  '@ Lokantası|@ Fırını|@ Eczanesi|@ Market|@ Bankası|@ Kitabevi|@ Çiçekçisi|@ Bar|@ Giyim|@ Mağazası|@ Kliniği|@ Diş Kliniği|@ Optik',
  'D',
  'O-'
);
makeLexicon(
  16,
  'Monte|Castel|Ponte|Villanova|San Pietro|San Luca|San Giorgio|Santa Maria|San Vito|Borgo|Rocca|Piano|Poggio|Castello|Fonte|Valle|Marina|Torre|Porto|Collina|Villa|Riva|Pieve|Bosco|Sasso|Campi|Prato|Colle|Serra|Isola|Lago|Costa|San Martino|Fontana|Campo|Bagnolo|Pietra|Sant’Andrea|Forte|Massa',
  'del Sole|sul Mare|del Monte|del Lago|dei Fiori|della Valle|del Pozzo|al Ponte|della Torre|della Marina|del Borgo|di Mezzo|delle Rose|di Sotto|di Sopra|delle Vigne|dei Colli|del Piano|dei Pini|della Fonte|del Castello|delle Palme|del Bosco|di Levante|di Ponente|della Pace|dei Monti',
  'Roma|Garibaldi|della Stazione|della Chiesa|Marconi|Verdi|del Porto|della Pace|Dante|del Corso|del Castello|del Sole|della Repubblica|delle Rose|del Ponte|dei Mille|Vittorio Veneto|Cavour|del Mercato|San Giovanni|del Parco|degli Ulivi|del Mare|della Libertà|dei Tigli',
  'Via @|Via @|Vicolo @|Via @',
  'Viale @|Corso @|Via @',
  'Stazione di @|Parco di @|Scuola di @|Ospedale di @|Chiesa di @|Albergo @|Caffè @|Linea di @|Spiaggia di @|Faro di @|Marina di @|Porto di @|Molo di @|Aeroporto di @',
  'Aurora|Centrale|La Rosa|Da Marco|Stella|Sole|Bella Vista|La Terrazza|Il Girasole|La Piazza|Il Ponte|Il Giardino|Le Palme|Luna|Il Gabbiano|Le Rose',
  'Trattoria @|Panificio @|Farmacia @|Supermercato @|Banca @|Libreria @|Fiori @|Bar @|Moda @|Emporio @|Studio medico @|Studio dentistico @|Ottica @',
  'SS',
  'A'
);
const coastalNouns = {
  0: 'Ligne de @|Plage de @|Phare de @|Port de plaisance de @|Port de @|Jetée de @|Aéroport de @',
  1: '@-Linie|Strand @|Leuchtturm @|Yachthafen @|Hafen @|Seebrücke @|Flughafen @',
  2: '@ Line|@ Sands|@ Light|@ Marina|@ Harbour|@ Pier|@ Airport',
  3: 'Línea de @|Playa de @|Faro de @|Puerto deportivo de @|Puerto de @|Muelle de @|Aeropuerto de @',
  4: '@banan|@ strand|@ fyr|@ småbåtshamn|@ hamn|@ brygga|@ flygplats',
  5: '@ Line|@ Beach|@ Lighthouse|@ Marina|@ Harbor|@ Pier|@ Airport'
};
for (const [k, v] of Object.entries(coastalNouns)) {
  const names = words(v);
  coastalNouns[k] = Object.fromEntries(
    ['railway', 'beach', 'light', 'marina', 'harbour', 'pier', 'airport'].map((type, i) => [type, names[i]])
  );
}
// Elide the French preposition before a vowel-initial name. The only
// French root starting with H in this word list is Haut (aspirated h).
export function placePhrase(l, pattern, name) {
  if (l === 0 && /^[aàâäeéèêëiîïoôöuùûüyÿœæ]/iu.test(name)) pattern = pattern.replace(/\bde @$/, 'd’@');
  return pattern.replace('@', name);
}
export function labelled(l, type, name) {
  return placePhrase(l, lexicons[l]?.places[type] || coastalNouns[l]?.[type] || '@', name);
}
export function languageRoads(l, legacy) {
  return lexicons[l] || legacy[l];
}
export function localPlace(l, s) {
  const pack = lexicons[l],
    a = pick(pack.heads, s, 4);
  let b = pick(pack.tails, s, 7);
  if (a === b || a.endsWith(b)) b = pack.tails[(pack.tails.indexOf(b) + 3) % pack.tails.length];
  if ([9, 11, 12, 13, 16].includes(l)) return a + ' ' + b;
  if (l === 14 && a.endsWith('ов') && b.startsWith('ов')) b = b.slice(2);
  if (l === 15 && a.at(-1) === b[0]) b = b.slice(1);
  return a + b;
}
export function localStreet(l, s, major, dest, distinctive = false) {
  const a = lexicons[l],
    prefer = !!dest && roll(s, 3) < 0.59;
  let value = prefer
    ? dest
    : distinctive || roll(s, 4) < 0.33
      ? localPlace(l, hashInt(s + 7))
      : pick(a.streets, s, 1);
  if (l === 14) {
    if (prefer || !value.endsWith('ая')) return (major ? 'проспект ' : 'улица ') + value;
  } else if ([11, 16].includes(l) && (prefer || !a.streets.includes(value)))
    value = (l === 11 ? 'de ' : 'di ') + value;
  return pick(major ? a.major : a.minor, s, 11).replace('@', value);
}
// Keep a proprietor's stem and distinguish nearby trades on the sign.
Object.assign(lexicons[7].business, {
  beauty: '@美容院',
  optician: '@眼镜店',
  bicycle: '@自行车行',
  butcher: '@鲜肉店',
  shoes: '@鞋店',
  hairdresser: '@理发店',
  jewelry: '@珠宝店',
  deli: '@熟食店',
  laundry: '@洗衣店',
  greengrocer: '@果蔬店',
  electronics: '@数码店',
  ice_cream: '@冰淇淋店',
  gift: '@礼品店',
  convenience: '@便利店',
  pub: '@小酒馆',
  fast_food: '@快餐店',
  dentist: '@口腔诊所'
});
Object.assign(lexicons[11].business, {
  beauty: 'Estética @',
  optician: 'Óptica @',
  bicycle: 'Bicicletas @',
  butcher: 'Talho @',
  shoes: 'Calçados @',
  hairdresser: 'Salão @',
  jewelry: 'Joalharia @',
  deli: 'Mercearia @',
  laundry: 'Lavandaria @',
  greengrocer: 'Frutaria @',
  electronics: 'Eletrónica @',
  ice_cream: 'Gelataria @',
  gift: 'Presentes @'
});
Object.assign(lexicons[16].business, {
  beauty: 'Estetica @',
  optician: 'Ottica @',
  bicycle: 'Cicli @',
  butcher: 'Macelleria @',
  shoes: 'Calzature @',
  hairdresser: 'Parrucchieri @',
  jewelry: 'Gioielleria @',
  deli: 'Salumeria @',
  laundry: 'Lavanderia @',
  greengrocer: 'Ortofrutta @',
  electronics: 'Elettronica @',
  ice_cream: 'Gelateria @',
  gift: 'Regali @'
});
const proprietors = {
  11: 'Santos Silva Sousa Pereira Oliveira Costa Rodrigues Almeida Correia Neves Dias Marques Carvalho Fernandes Alves Lopes Soares Martins Araújo Cunha Rocha Gomes Nunes Ribeiro'.split(
    ' '
  ),
  16: 'Rossi Bianchi Romano Marino Ferri Lombardi Mancini Costa Gallo Colombo Rinaldi Martini Serra Conti Marchetti Rizzo Villa Caruso Bellini Greco Moretti Ricci Barbieri Fiore'.split(
    ' '
  )
};
export function localFacility(l, s, type, town) {
  const a = lexicons[l];
  if (type in a.places && type !== 'cafe' && type !== 'hotel')
    return labelled(l, type, type === 'station' ? town : localPlace(l, hashInt(s)));
  const variant = roll(s, 8);
  const brand =
    variant < 0.11
      ? pick(a.brands, s, 55)
      : variant < 0.3 && proprietors[l]
        ? pick(proprietors[l], s, 72)
        : localPlace(l, hashInt(s));
  if (type === 'cafe' || type === 'hotel') return labelled(l, type, brand);
  const alt = {
    pub: 'bar',
    fast_food: 'restaurant',
    convenience: 'supermarket'
  };
  const pattern = a.business[type] || a.business[alt[type]] || a.business.shop;
  return pattern.replace('@', brand);
}
export function worship(l) {
  if (l === 6) return ['shrine', 'shinto'];
  if ([8, 10].includes(l)) return ['temple', 'hindu'];
  if ([9, 12, 13, 15].includes(l)) return ['mosque', 'muslim'];
  if (l === 7) return ['temple', 'buddhist'];
  return ['church', 'christian'];
}
