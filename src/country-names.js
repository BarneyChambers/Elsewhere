// Fictional roots and endings. Give each cultural neighbourhood a shuffled
// set of distinct slots, including the four possible countries in one cell.
const countryParts = {
  en: [
    'Alder Bran Calder Ever Hart Linden Nor West Elden Orven Bracken Arven Estren Avon Halden Thorn',
    'land ia mark vale mere wick shire haven'
  ],
  de: [
    'Falken Linden Arns Winter Eichen Stein Hohen Lichten Wald Graven Greifen Schön Eisen Bären Drachen Harten',
    'land mark reich burg wald au fels berg'
  ],
  fr: [
    'Montel Avel Clar Valm Orsel Calv Ros Bell Arv Laur Nouvel Verv Cast Brév Orm Aurel',
    'ie aine ois érie arie onne ande élie'
  ],
  es: [
    'Vald Aren Castel Alvar Lumer Belm Arand Montel Torv Palmar Altad Rivend Bris Mirad Dorad Serr',
    'ia ora ana onia era alia enia ada'
  ],
  pt: [
    'Arv Alv Castel Belm Port Brag Nov Lent Vel Andr Mirand Salv Alcant Amad Cart Lus',
    'ânia ália eira ória anda ênia ona ária'
  ],
  it: [
    'Verd Aur Belv Alt Riv Trin Rom Vall Cost Astel Seren Ard Bell Luc Mant Lor',
    'ania enza aria ona ella oria ina enia'
  ],
  sv: [
    'Björk Väst Norr Dal Öster Silver Gran Sten Sör Lind Eke Grön Kungs Sjö Sand Älv',
    'land mark rike vik berg dal skog borg'
  ],
  tr: [
    'Ak Altın Boz Demir Gök Kara Taş Yeşil Deniz Işık Ay Çam Kuzey Arı Büyük Akça',
    'ova eli yurt dağ kaya deniz dere hisar'
  ],
  ru: [
    'Вел Сев Дар Свет Бел Рав Лит Орл Руд Добр Ветр Выш Лад Мир Рос Даль',
    'ания ория иния оград ения ия авия оземье'
  ],
  ar: [
    'نور دار وادي بلاد سهل أرض ساحل جبل جزر نهر شمس فجر روضة هضبة مروج واحة',
    'الفجر الشمس النجوم الريح الورد النور الذهب السلام',
    ' '
  ],
  hi: [
    'अमर चंद्र हरित अरुण नील राज सूर्य देव स्वर्ण विजय नव मधु आनंद गंगा दीप पुष्प',
    'देश प्रदेश भूमि पुरावली नगर गढ़ मंडल लोक'
  ],
  bn: [
    'সোনার নীল পূর্ব চন্দ্র অরুণ উত্তর রূপা দক্ষিণ নদী সূর্য তীর কুসুম মধু গিরি আলো পদ্ম',
    'দেশ ভূমি প্রদেশ নগর মাটি পুর মণ্ডল গড়'
  ],
  ur: [
    'نور گل بہار آذر کہسار شاہ سرو مہران نجم فیروز روش فردوس آفتاب میر روشن کوہ',
    'ستان آباد نگر پور گڑھ زار باد کوٹ'
  ],
  zh: ['天 景 青 白 安 金 永 云 春 新 南 明 福 碧 光 庆', '华 宁 安 川 和 南 阳 岚'],
  ja: ['朝 白 青 瑞 天 高 風 雲 日 森 大 富 月 明 桜 光', '野 川 原 津 島 波 山 里'],
  id: [
    'Nusa Tanjung Bumi Cakra Panca Surya Daya Kerta Alam Indra Sari Timur Aruna Tirta Wana Senja',
    'Raya Jaya Merdeka Wangi Lestari Mulia Sakti Indah',
    ' '
  ]
};
export function countryName(code, seed, i, j, part) {
  const [start, end, space = ''] = countryParts[code];
  // The shortest repeating direction is five source cells away. Mix the
  // high bits back into the low bits to vary names across both map axes.
  const slot = (5 * i + j) * 4 + part;
  const n = (slot * 47 + seed) & 127,
    value = n ^ (n >> 3);
  return start.split(' ')[value & 15] + space + end.split(' ')[value >> 4];
}
