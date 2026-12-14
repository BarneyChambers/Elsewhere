import { gridHash, hashInt } from './math.js';

const countryParts = {
  en: [
    'Alder Bran Calder Ever Hart Linden Nor West Elden Orven Bracken Arven Estren Avon Halden Thorn Marsh Dun Glen Ravens North Whit Ember Grey Black East Ash Red Silver Wren Fair South',
    'land ia mark vale mere wick shire haven'
  ],
  de: [
    'Falken Linden Arns Winter Eichen Stein Hohen Lichten Wald Graven Greifen Schön Eisen Bären Drachen Harten Rosen Auen Sonnen Kronen Birken Raben Elben Amsel Tannen Wiesen Mark Fichten Blauen Adler Stern Salz',
    'land mark reich burg wald au fels berg'
  ],
  fr: [
    'Montel Avel Clar Valm Orsel Calv Ros Bell Arv Laur Nouvel Verv Cast Brév Orm Aurel Brum Montv Ansel Corm Flor Cér Bord Marin Ambrel Galv Loud Auber Sabl Nér Estiv Dorl',
    'ie aine ois érie arie onne ande élie'
  ],
  es: [
    'Vald Aren Castel Alvar Lumer Belm Arand Montel Torv Palmar Altad Rivend Bris Mirad Dorad Serr Alb Ledor Oliv Almend Levan Cost Brav Salm Vilard Cald Morand Estel Pared Fuend Flord Cerr',
    'ia ora ana onia era alia enia ada'
  ],
  pt: [
    'Arv Alv Castel Belm Port Brag Nov Lent Vel Andr Mirand Salv Alcant Amad Cart Lus Dour Clar Almeid Serr Vald Formos Madeir Sant Pinheir Mour Vist Font Pedr Castan Per Bel',
    'ânia ália eira ória anda ênia ona ária'
  ],
  it: [
    'Verd Aur Belv Alt Riv Trin Rom Vall Cost Astel Seren Ard Bell Luc Mant Lor Adel Fior Montes Brav Vald Oliv Marel Malv Lun Sav Valt Rav Fels Alpin Casel Dors',
    'ania enza aria ona ella oria ina enia'
  ],
  sv: [
    'Björk Väst Norr Dal Öster Silver Gran Sten Sör Lind Eke Grön Kungs Sjö Sand Älv Vinter Höjd Berg Åker Ö Gräs Järn Vind Sol Hav Tall Kron Klipp Asp Ljus Skär',
    'land mark rike vik berg dal skog borg'
  ],
  tr: [
    'Ak Altın Boz Demir Gök Kara Taş Yeşil Deniz Işık Ay Çam Kuzey Arı Büyük Akça Yıldız Al Elma Duru Çınar Pınar Bulut Sarı Kızıl Koru Güneş Dağ Irmak Yel Gümüş Yüksek',
    'ova eli yurt dağ kaya deniz dere hisar'
  ],
  ru: [
    'Вел Сев Дар Свет Бел Рав Лит Орл Руд Добр Ветр Выш Лад Мир Рос Даль Злат Мор Урал Бер Син Вол Реч Слав Солн Зар Тих Бор Яс Воль Раст Клен',
    'ания ория иния оград ения ия авия оземье'
  ],
  ar: [
    'نور دار وادي بلاد سهل أرض ساحل جبل جزر نهر شمس فجر روضة هضبة مروج واحة بندر خليج قصر حدائق مملكة ضفاف منبع سهول تلال صحراء مرتفعات جزيرة وديان نجمة ضفة بحيرة',
    'الفجر الشمس النجوم الريح الورد النور الذهب السلام',
    ' '
  ],
  hi: [
    'अमर चंद्र हरित अरुण नील राज सूर्य देव स्वर्ण विजय नव मधु आनंद गंगा दीप पुष्प हिम वरुण रत्न धार कल्प कुसुम मेघ वसु शशि मलय समीर वन इंद्र उषा सागर नंद',
    'देश प्रदेश भूमि पुरावली नगर गढ़ मंडल लोक'
  ],
  bn: [
    'সোনার নীল পূর্ব চন্দ্র অরুণ উত্তর রূপা দক্ষিণ নদী সূর্য তীর কুসুম মধু গিরি আলো পদ্ম বসন্ত রবি মেঘ প্রভাত অমর শান্তি রতন সবুজ বন ময়ূর মুক্তা অরণ্য আনন্দ চন্দন সাগর আলোক',
    'দেশ ভূমি প্রদেশ নগর মাটি পুর মণ্ডল গড়'
  ],
  ur: [
    'نور گل بہار آذر کہسار شاہ سرو مہران نجم فیروز روش فردوس آفتاب میر روشن کوہ زر سبز نیل ماہ غزل دریا سروان تاج رحمت لعل کامران شفق سحر آب گلشن بہشت',
    'ستان آباد نگر پور گڑھ زار باد کوٹ'
  ],
  zh: [
    '天 景 青 白 安 金 永 云 春 新 南 明 福 碧 光 庆 海 北 西 东 平 川 河 山 华 林 松 龙 星 远 晨 瑞',
    '华 宁 安 川 和 南 阳 岚'
  ],
  ja: [
    '朝 白 青 瑞 天 高 風 雲 日 森 大 富 月 明 桜 光 山 水 空 松 雪 春 和 緑 金 本 清 鳥 豊 新 旭 紅',
    '野 川 原 津 島 波 山 里'
  ],
  id: [
    'Nusa Tanjung Bumi Cakra Panca Surya Daya Kerta Alam Indra Sari Timur Aruna Tirta Wana Senja Bayu Puspa Lingga Candra Nila Dewata Wira Sagara Cipta Intan Duta Agung Samudra Jati Bahari Bintang',
    'Raya Jaya Merdeka Wangi Lestari Mulia Sakti Indah',
    ' '
  ]
};
// A source cell can hold four countries. Give each of the eight cells
// in a two-column, four-row neighbourhood a different set of roots.
// The next pair of columns favours the less-used roots first. Shuffle
// which country gets each root without consulting the current viewport.
for (const pack of Object.values(countryParts)) {
  pack[0] = pack[0].split(' ');
  pack[1] = pack[1].split(' ');
}
export function countryName(code, seed, i, j, part) {
  const [roots, endings, space = ''] = countryParts[code];
  const order = (i & 2) ^ (hashInt(seed ^ j) & 2) ^ (gridHash(seed, i, j) & 1);
  const slot = ((j & 3) << 3) | ((i & 1) << 2) | (part ^ order);
  // Multiply by an odd number to permute all 32 roots. Each root gets
  // its own ending sequence, covering every ending once in 32 rows.
  const index = (Math.imul(slot, (seed >>> 8) | 1) + seed) & 31;
  const root = index ^ (index >>> 3);
  const sequence = hashInt(seed + root);
  const phase = (i & 6) | (gridHash(seed, i, root) & 1);
  const ending = (Math.imul(j >> 2, (sequence >>> 8) | 1) + phase + sequence) & 7;
  return roots[root] + space + endings[ending];
}
