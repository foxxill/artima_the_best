/**
 * Демо-данные для фронтенда: покупатель, шесть мастерских и 58 товаров с вариантами.
 * Требуется запущенное API и `npm run seed:categories`.
 * Идемпотентен: повторный запуск не создаёт дубликаты, а публикует недостающее.
 *
 * Запуск: `npm run seed:demo`
 * Через прокси Vite (проверка cookie/same-origin): `SMOKE_BASE_URL=http://localhost:5173`.
 */
import 'dotenv/config';
import pg from 'pg';

const BASE_URL = process.env.SMOKE_BASE_URL ?? 'http://localhost:3000';
/** Пароль всех демо-аккаунтов; в docs/DEMO.md указан именно он. */
const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? 'demo-password-123';
/**
 * Откуда браузер грузит демо-фото товаров: фронтенд раздаёт их из `apps/web/public/design`.
 * `imageUrls` в API обязан быть абсолютным `http(s)`-URL, поэтому базу задаём явно.
 */
const WEB_PUBLIC_URL = (process.env.WEB_PUBLIC_URL ?? 'http://localhost:5173').replace(/\/+$/, '');

/**
 * Тематические фото демо-товаров: файлы лежат в `apps/web/public/design/products/`.
 * Названия — по темам подкатегорий; товары одной категории получают разные обложки по кругу.
 */
const PRODUCT_IMAGES = {
  keramika: ['keramika-1.jpg', 'keramika-2.jpg', 'keramika-3.jpg', 'keramika-4.jpg'],
  svechi: ['candles-1.jpg', 'candles-2.jpg', 'candles-3.jpg'],
  'futbolki-i-hudi': ['clothes-tshirt-1.jpg', 'clothes-hoodie-1.jpg'],
  svitshoty: ['clothes-sweatshirt-1.jpg', 'clothes-hoodie-1.jpg'],
  'golovnye-ubory': ['clothes-hat-1.jpg', 'clothes-hat-2.jpg'],
  'nosti-i-perchatki': ['clothes-socks-1.jpg'],
  sumki: ['clothes-bag-1.jpg', 'clothes-bag-2.jpg'],
  tekstil: ['textile-scarf-1.jpg', 'textile-pillow-1.jpg'],
  pledy: ['textile-blanket-1.jpg', 'textile-pillow-1.jpg'],
  podushki: ['textile-pillow-1.jpg', 'textile-blanket-1.jpg'],
  postery: ['poster-1.jpg'],
  bloknoty: ['stationery-notebook-1.jpg', 'stationery-notebook-2.jpg'],
  'ruchki-i-zakladki': ['stationery-pens-1.jpg'],
  stikery: ['stationery-stickers-1.jpg'],
  stikerpaki: ['stationery-stickers-1.jpg', 'stationery-notebook-1.jpg'],
  'kruzhki-i-butylki': ['keramika-1.jpg', 'keramika-2.jpg'],
  'podarochnye-nabory': ['gift-set-1.jpg', 'gift-set-2.jpg'],
  parfyumeriya: ['perfume-1.jpg', 'perfume-2.jpg'],
  chehly: ['phone-case-1.jpg'],
  lampy: ['lamp-1.jpg', 'lamp-2.jpg'],
  'eko-tovary': ['eco-bag-1.jpg'],
  'rabochee-prostranstvo': ['desk-1.jpg'],
  'aksessuary-dlya-gadzhetov': ['phone-case-1.jpg', 'desk-1.jpg'],
  sergi: ['jewelry-earrings-1.jpg', 'jewelry-earrings-2.jpg'],
  kolca: ['jewelry-ring-1.jpg', 'jewelry-ring-2.jpg'],
  'chokery-i-cepochki': ['jewelry-choker-1.jpg', 'jewelry-choker-2.jpg'],
  'znachki-i-nashivki': ['stationery-stickers-1.jpg'],
  'limited-dropy': ['collectible-vinyl-1.jpg', 'collectible-figure-1.jpg'],
  figurki: ['collectible-figure-1.jpg'],
  ziny: ['collectible-zine-1.jpg'],
  vinil: ['collectible-vinyl-1.jpg', 'collectible-vinyl-2.jpg'],
};
const DEFAULT_PRODUCT_IMAGES = ['desk-1.jpg', 'gift-set-1.jpg'];

/**
 * Картинки товара: обложка и, если в пуле есть другие файлы, «второй кадр» по кругу.
 * Одиночный пул даёт галерею из одного фото — дубли в `imageUrls` не нужны.
 */
function demoImageUrls(categorySlug, index) {
  const pool = PRODUCT_IMAGES[categorySlug] ?? DEFAULT_PRODUCT_IMAGES;
  const first = pool[index % pool.length];
  const files = pool.length === 1 ? [first] : [first, pool[(index + 1) % pool.length]];
  return files.map((file) => `${WEB_PUBLIC_URL}/design/products/${file}`);
}

const SHOPS = [
  {
    email: 'demo.keramika@example.com',
    profile: {
      name: 'Керамика у моря',
      slug: 'keramika-u-morya',
      city: 'Санкт-Петербург',
      description: 'Посуда и вазы ручной лепки, глазурь морских оттенков, обжиг на дровах.',
      shippingPriceMinor: 39_000,
      pickupAvailable: true,
    },
    products: [
      {
        slug: 'chashka-s-oblachkom',
        title: 'Чашка с облачком',
        categorySlug: 'keramika',
        description: 'Тонкая керамическая чашка с рельефным облаком. Подходит для чая и какао.',
        materials: ['керамика', 'глазурь'],
        tags: ['посуда', 'море'],
        variants: [
          { title: '200 мл', priceMinor: 190_000, stockQty: 5 },
          { title: '350 мл', priceMinor: 240_000, stockQty: 2 },
        ],
      },
      {
        slug: 'vaza-volna',
        title: 'Ваза «Волна»',
        categorySlug: 'keramika',
        description: 'Ваза высотой 24 см с плавным силуэтом, рисунок глазури уникален.',
        materials: ['керамика'],
        tags: ['декор', 'ваза'],
        leadTimeDays: 7,
        variants: [{ title: '24 см', priceMinor: 420_000, stockQty: null }],
      },
      {
        slug: 'tarelka-morskaya',
        title: 'Тарелка «Морская»',
        categorySlug: 'keramika',
        description: 'Декоративная тарелка 21 см, расписана вручную. Тираж закончился.',
        materials: ['керамика'],
        tags: ['посуда'],
        variants: [{ title: '21 см', priceMinor: 280_000, stockQty: 0 }],
      },
      {
        slug: 'chashka-s-more',
        title: 'Чашка «Море»',
        categorySlug: 'keramika',
        description: 'Чашка 300 мл с волнистым краем и синей глазурью, как утреннее море.',
        materials: ['керамика', 'глазурь'],
        tags: ['посуда', 'море'],
        variants: [{ title: '300 мл', priceMinor: 210_000, stockQty: 6 }],
      },
      {
        slug: 'kuvshin-sinij',
        title: 'Кувшин «Синий»',
        categorySlug: 'keramika',
        description: 'Кувшин для воды и лимонада, 1,2 л. Ручная лепка, пищевая глазурь.',
        materials: ['керамика', 'глазурь'],
        tags: ['посуда', 'кухня'],
        variants: [{ title: '1,2 л', priceMinor: 360_000, stockQty: 3 }],
      },
      {
        slug: 'solonka-grebeshok',
        title: 'Солонка «Гребешок»',
        categorySlug: 'keramika',
        description: 'Маленькая солонка с рельефным гребешком. Крышка — пробковое дерево.',
        materials: ['керамика', 'пробка'],
        tags: ['кухня', 'декор'],
        variants: [{ title: '80 мл', priceMinor: 95_000, stockQty: 8 }],
      },
      {
        slug: 'gorshok-dlya-rastenij',
        title: 'Горшок для растений',
        categorySlug: 'keramika',
        description: 'Горшок 16 см с дренажным отверстием и поддоном, матовая глазурь.',
        materials: ['керамика'],
        tags: ['растения', 'декор'],
        variants: [{ title: '16 см', priceMinor: 320_000, stockQty: 4 }],
      },
      {
        slug: 'nabor-tarelok',
        title: 'Набор тарелок «Прибой»',
        categorySlug: 'keramika',
        description: 'Четыре тарелки 19 см с разным рисунком глазури. Каждая уникальна.',
        materials: ['керамика', 'глазурь'],
        tags: ['набор', 'посуда'],
        variants: [{ title: '4 × 19 см', priceMinor: 780_000, stockQty: 2 }],
      },
      {
        slug: 'butylka-dlya-vody',
        title: 'Бутылка для воды',
        categorySlug: 'keramika',
        description: 'Керамическая бутылка 600 мл с пробковой крышкой. Держит прохладу.',
        materials: ['керамика', 'пробка'],
        tags: ['посуда', 'прогулка'],
        variants: [{ title: '600 мл', priceMinor: 340_000, stockQty: 0 }],
      },
      {
        slug: 'chaynaya-para',
        title: 'Чайная пара «Облако»',
        categorySlug: 'keramika',
        description: 'Чашка 250 мл и блюдце с облачным рельефом. Для медленных вечеров.',
        materials: ['керамика', 'глазурь'],
        tags: ['посуда', 'чай'],
        variants: [{ title: 'Чашка + блюдце', priceMinor: 410_000, stockQty: 5 }],
      },
    ],
  },
  {
    email: 'demo.tkachestvo@example.com',
    profile: {
      name: 'Ткачество Севера',
      slug: 'tkachestvo-severa',
      city: 'Вологда',
      description: 'Пледы и подушки из шерсти и льна, тканые на старинном станке. Доставка бесплатно.',
      shippingPriceMinor: 0,
      pickupAvailable: false,
    },
    products: [
      {
        slug: 'pled-krupnoy-vyazki',
        title: 'Плед крупной вязки',
        categorySlug: 'pledy',
        description: 'Плед 130×170 см из шерсти мериноса, плотная вязка, не скатывается.',
        materials: ['шерсть мериноса'],
        tags: ['уют', 'зима'],
        variants: [
          { title: 'Серый 130×170', priceMinor: 590_000, stockQty: 3 },
          { title: 'Бежевый 130×170', priceMinor: 640_000, stockQty: 2 },
        ],
      },
      {
        slug: 'podushka-iz-lna',
        title: 'Подушка из льна',
        categorySlug: 'podushki',
        description: 'Наволочка из плотного льна с ручной вышивкой, наполнитель — холлофайбер.',
        materials: ['лён', 'холлофайбер'],
        tags: ['текстиль'],
        variants: [{ title: '45×45', priceMinor: 240_000, stockQty: 4 }],
      },
      {
        slug: 'sharf-iz-shersti',
        title: 'Шарф из шерсти',
        categorySlug: 'tekstil',
        description: 'Тёплый шарф ручного ткачества, длина 180 см. Мягкий и не колется.',
        materials: ['шерсть'],
        tags: ['аксессуар'],
        variants: [{ title: '180×30', priceMinor: 320_000, stockQty: 6 }],
      },
      {
        slug: 'pled-v-kletku',
        title: 'Плед в клетку',
        categorySlug: 'pledy',
        description: 'Плед 150×200 см из шерсти с льном, классическая клетка. Тёплый и дышащий.',
        materials: ['шерсть', 'лён'],
        tags: ['уют', 'клетка'],
        variants: [{ title: '150×200', priceMinor: 680_000, stockQty: 2 }],
      },
      {
        slug: 'pled-detskij',
        title: 'Детский плед',
        categorySlug: 'pledy',
        description: 'Маленький плед 90×120 см из мягкой овечьей шерсти, без колючих волокон.',
        materials: ['шерсть'],
        tags: ['детям', 'уют'],
        variants: [{ title: '90×120', priceMinor: 360_000, stockQty: 4 }],
      },
      {
        slug: 'podushka-velvet',
        title: 'Подушка «Велюр»',
        categorySlug: 'podushki',
        description: 'Декоративная подушка 40×40 см с бархатной наволочкой и льняной основой.',
        materials: ['хлопок', 'лён'],
        tags: ['текстиль', 'декор'],
        variants: [{ title: '40×40', priceMinor: 210_000, stockQty: 7 }],
      },
      {
        slug: 'navolochka-len',
        title: 'Наволочка из льна',
        categorySlug: 'podushki',
        description: 'Наволочка 50×50 см из плотного льна с деревянными пуговицами.',
        materials: ['лён'],
        tags: ['текстиль'],
        variants: [{ title: '50×50', priceMinor: 180_000, stockQty: 9 }],
      },
      {
        slug: 'shal-pautinka',
        title: 'Шаль «Паутинка»',
        categorySlug: 'tekstil',
        description: 'Тонкая пуховая шаль 200×70 см, почти невесомая, но очень тёплая.',
        materials: ['пух', 'шерсть'],
        tags: ['аксессуар', 'зима'],
        variants: [{ title: '200×70', priceMinor: 540_000, stockQty: 3 }],
      },
      {
        slug: 'salfetki-lnyanye',
        title: 'Салфетки льняные',
        categorySlug: 'tekstil',
        description: 'Набор из четырёх льняных салфеток 40×40 см с ручной вышивкой.',
        materials: ['лён'],
        tags: ['набор', 'кухня'],
        variants: [{ title: '4 × 40×40', priceMinor: 160_000, stockQty: 10 }],
      },
      {
        slug: 'sumka-lnyanaya',
        title: 'Льняная сумка',
        categorySlug: 'sumki',
        description: 'Сумка-шоппер из плотного льна с внутренним карманом. Помещается всё нужное.',
        materials: ['лён'],
        tags: ['аксессуар', 'экология'],
        variants: [{ title: '38×42', priceMinor: 230_000, stockQty: 6 }],
      },
    ],
  },
  {
    email: 'demo.svechi@example.com',
    profile: {
      name: 'Свечная мастерская',
      slug: 'svechnaya-masterskaya',
      city: 'Казань',
      description: 'Соевые свечи с деревянным фитилём: хвоя, кедр и дым костра.',
      shippingPriceMinor: 25_000,
      pickupAvailable: true,
    },
    products: [
      {
        slug: 'svecha-sosna',
        title: 'Свеча «Сосна»',
        categorySlug: 'svechi',
        description: 'Соевая свеча в керамическом стакане, аромат хвои. Горит около 35 часов.',
        materials: ['соевый воск', 'керамика'],
        tags: ['аромат', 'хвоя'],
        variants: [{ title: '180 мл', priceMinor: 90_000, stockQty: 20 }],
      },
      {
        slug: 'nabor-svechey',
        title: 'Набор из трёх свечей',
        categorySlug: 'svechi',
        description: 'Три мини-свечи: кедр, хвоя и дым костра. Подарочная упаковка.',
        materials: ['соевый воск'],
        tags: ['набор', 'подарок'],
        variants: [{ title: '3 × 60 мл', priceMinor: 250_000, stockQty: 8 }],
      },
      {
        slug: 'svecha-pod-zakaz',
        title: 'Свеча под заказ',
        categorySlug: 'svechi',
        description: 'Свеча с вашим ароматом: обсудим композицию и отливаем за три дня.',
        materials: ['соевый воск'],
        tags: ['персонализация'],
        leadTimeDays: 3,
        variants: [{ title: '180 мл', priceMinor: 120_000, stockQty: null }],
      },
      {
        slug: 'svecha-kedr',
        title: 'Свеча «Кедр»',
        categorySlug: 'svechi',
        description: 'Соевая свеча с тёплым древесным ароматом кедра и сандала. 40 часов горения.',
        materials: ['соевый воск', 'керамика'],
        tags: ['аромат', 'дерево'],
        variants: [{ title: '200 мл', priceMinor: 110_000, stockQty: 12 }],
      },
      {
        slug: 'svecha-dym-kostra',
        title: 'Свеча «Дым костра»',
        categorySlug: 'svechi',
        description: 'Аромат дымного костра с нотами можжевельника. Деревянный фитиль потрескивает.',
        materials: ['соевый воск', 'стекло'],
        tags: ['аромат', 'костёр'],
        variants: [{ title: '250 мл', priceMinor: 140_000, stockQty: 9 }],
      },
      {
        slug: 'svecha-lavanda',
        title: 'Свеча «Лаванда»',
        categorySlug: 'svechi',
        description: 'Мягкий лавандовый аромат для вечернего ритуала. Соевый воск, хлопковый фитиль.',
        materials: ['соевый воск', 'стекло'],
        tags: ['аромат', 'релакс'],
        variants: [{ title: '180 мл', priceMinor: 95_000, stockQty: 15 }],
      },
      {
        slug: 'svecha-v-stakane',
        title: 'Свеча в керамическом стакане',
        categorySlug: 'svechi',
        description: 'Свеча в стакане ручной лепки: после горения его можно использовать как чашку.',
        materials: ['соевый воск', 'керамика'],
        tags: ['подарок', 'керамика'],
        variants: [{ title: '220 мл', priceMinor: 170_000, stockQty: 6 }],
      },
      {
        slug: 'podsvechnik-krug',
        title: 'Подсвечник «Круг»',
        categorySlug: 'keramika',
        description: 'Керамический подсвечник под чайную свечу, глазурь цвета топлёного молока.',
        materials: ['керамика', 'глазурь'],
        tags: ['декор', 'свечи'],
        variants: [{ title: '10 см', priceMinor: 130_000, stockQty: 8 }],
      },
      {
        slug: 'svecha-tabak-vanil',
        title: 'Свеча «Табак и ваниль»',
        categorySlug: 'svechi',
        description: 'Тёплый вечерний аромат табачного листа с ванилью. Горит около 45 часов.',
        materials: ['соевый воск', 'стекло'],
        tags: ['аромат', 'вечер'],
        variants: [{ title: '250 мл', priceMinor: 150_000, stockQty: 5 }],
      },
      {
        slug: 'nabor-aromatov',
        title: 'Набор ароматов «Север»',
        categorySlug: 'svechi',
        description: 'Четыре мини-свечи: хвоя, кедр, дым костра и лаванда. В подарочной коробке.',
        materials: ['соевый воск', 'стекло'],
        tags: ['набор', 'подарок'],
        variants: [{ title: '4 × 60 мл', priceMinor: 280_000, stockQty: 4 }],
      },
    ],
  },
  {
    email: 'demo.shum@example.com',
    profile: {
      name: 'Шум и буквы',
      slug: 'shum-i-bukvy',
      city: 'Москва',
      description: 'Одежда с авторскими принтами: коллажи, леттеринг и немного дерзости.',
      shippingPriceMinor: 49_000,
      pickupAvailable: true,
    },
    products: [
      {
        slug: 'hudi-tishe',
        title: 'Худи «Тише»',
        categorySlug: 'futbolki-i-hudi',
        description: 'Плотное худи из футера с принтом «тише» на спине. Малый тираж, 20 штук.',
        materials: ['хлопок', 'футер'],
        tags: ['лимит', 'ручная работа', 'принт'],
        leadTimeDays: 10,
        variants: [
          { title: 'S', priceMinor: 690_000, stockQty: 3 },
          { title: 'M', priceMinor: 690_000, stockQty: 2 },
        ],
      },
      {
        slug: 'futbolka-kollazh',
        title: 'Футболка «Коллаж»',
        categorySlug: 'futbolki-i-hudi',
        description: 'Футболка с коллажем из старых журналов. Можно заменить надпись на свою.',
        materials: ['хлопок'],
        tags: ['кастом', 'ручная работа', 'принт'],
        variants: [
          { title: 'S', priceMinor: 320_000, stockQty: 4 },
          { title: 'M', priceMinor: 320_000, stockQty: 3 },
        ],
      },
      {
        slug: 'svitshot-setka',
        title: 'Свитшот «Сетка»',
        categorySlug: 'svitshoty',
        description: 'Свитшот оверсайз с ручной трафаретной печатью. Каждая сетка уникальна.',
        materials: ['хлопок', 'полиэстер'],
        tags: ['лимит', 'принт'],
        variants: [{ title: 'M', priceMinor: 540_000, stockQty: 2 }],
      },
      {
        slug: 'nosti-glitch',
        title: 'Носки «Глитч»',
        categorySlug: 'nosti-i-perchatki',
        description: 'Высокие носки с цифровым принтом. Недорогой способ сказать «не как все».',
        materials: ['хлопок', 'эластан'],
        tags: ['принт'],
        variants: [{ title: '36–41', priceMinor: 90_000, stockQty: 20 }],
      },
      {
        slug: 'kepka-bez-slova',
        title: 'Кепка «Без слова»',
        categorySlug: 'golovnye-ubory',
        description: 'Кепка с вышитым астериском и пустым полем для своей надписи.',
        materials: ['хлопок'],
        tags: ['ручная работа', 'кастом'],
        variants: [{ title: 'one size', priceMinor: 240_000, stockQty: 5 }],
      },
      {
        slug: 'futbolka-istoriya',
        title: 'Футболка «История»',
        categorySlug: 'futbolki-i-hudi',
        description: 'Печатаем ваш текст или рисунок: история, шутка, имя. Согласуем макет.',
        materials: ['хлопок'],
        tags: ['кастом', 'ручная работа'],
        leadTimeDays: 14,
        variants: [{ title: 'M', priceMinor: 360_000, stockQty: null }],
      },
      {
        slug: 'hudi-20-20',
        title: 'Худи «20/20»',
        categorySlug: 'futbolki-i-hudi',
        description: 'Лимитированная серия к выставке: двадцать вещей, двадцать авторов.',
        materials: ['хлопок', 'футер'],
        tags: ['лимит', 'кастом', 'ручная работа'],
        leadTimeDays: 7,
        variants: [{ title: 'L', priceMinor: 790_000, stockQty: 1 }],
      },
      {
        slug: 'drop-hudi-artima',
        title: 'Худи «artima drop»',
        categorySlug: 'limited-dropy',
        description: 'Дроп с художником: пятнадцать худи, принт вручную, каждый номер подписан.',
        materials: ['хлопок', 'футер'],
        tags: ['лимит', 'кастом', 'ручная работа'],
        leadTimeDays: 7,
        variants: [{ title: 'L', priceMinor: 890_000, stockQty: 1 }],
      },
    ],
  },
  {
    email: 'demo.vtoraya@example.com',
    profile: {
      name: 'Вторая жизнь',
      slug: 'vtoraya-zhizn',
      city: 'Санкт-Петербург',
      description: 'Аксессуары и коллекционное из остатков, находок и малых серий.',
      shippingPriceMinor: 0,
      pickupAvailable: true,
    },
    products: [
      {
        slug: 'choker-cep',
        title: 'Чокер «Цепь»',
        categorySlug: 'chokery-i-cepochki',
        description: 'Чокер из остатков цепочки с регулируемой застёжкой. Собран вручную.',
        materials: ['сталь', 'стекло'],
        tags: ['ручная работа', 'лимит'],
        variants: [{ title: 'one size', priceMinor: 190_000, stockQty: 6 }],
      },
      {
        slug: 'sergi-kaplya',
        title: 'Серьги «Капля»',
        categorySlug: 'sergi',
        description: 'Серьги из полимерной глины с эффектом капли. Пара не повторяется.',
        materials: ['полимерная глина', 'фурнитура'],
        tags: ['ручная работа'],
        variants: [{ title: 'пара', priceMinor: 280_000, stockQty: 4 }],
      },
      {
        slug: 'znachok-artima',
        title: 'Значок «artima»',
        categorySlug: 'znachki-i-nashivki',
        description: 'Металлический значок с лаймовым астериском. Маленький знак «своих».',
        materials: ['металл', 'эмаль'],
        tags: ['лимит'],
        variants: [{ title: '25 мм', priceMinor: 40_000, stockQty: 30 }],
      },
      {
        slug: 'stikerpak-noch',
        title: 'Стикерпак «Ночь»',
        categorySlug: 'stikerpaki',
        description: 'Двенадцать стикеров с авторскими иллюстрациями. Плотная матовая плёнка.',
        materials: ['винил'],
        tags: ['лимит', 'ручная работа'],
        variants: [{ title: '12 шт.', priceMinor: 70_000, stockQty: 15 }],
      },
      {
        slug: 'zin-pervyj',
        title: 'Зин «Первый»',
        categorySlug: 'ziny',
        description: 'Самиздат на 24 страницы: фотографии, тексты и коллажи. Нумерованный тираж.',
        materials: ['бумага'],
        tags: ['лимит', 'ручная работа'],
        leadTimeDays: 5,
        variants: [{ title: 'А5', priceMinor: 120_000, stockQty: 10 }],
      },
      {
        slug: 'figurka-kot',
        title: 'Фигурка «Кот»',
        categorySlug: 'figurki',
        description: 'Керамическая фигурка кота с характером. Раскрасим в ваш цвет.',
        materials: ['керамика', 'акрил'],
        tags: ['ручная работа', 'кастом'],
        leadTimeDays: 12,
        variants: [{ title: '12 см', priceMinor: 350_000, stockQty: null }],
      },
      {
        slug: 'poster-tishina',
        title: 'Постер «Тишина»',
        categorySlug: 'postery',
        description: 'Шелкография на плотной бумаге. Тираж 30 экземпляров, каждый подписан.',
        materials: ['бумага', 'краска'],
        tags: ['лимит', 'ручная работа'],
        variants: [{ title: 'A2', priceMinor: 220_000, stockQty: 8 }],
      },
      {
        slug: 'bloknot-chernyj',
        title: 'Блокнот «Чёрный»',
        categorySlug: 'bloknoty',
        description: 'Блокнот с чёрными страницами и лаймовой закладкой. Для идей и списков.',
        materials: ['бумага', 'картон'],
        tags: ['ручная работа'],
        variants: [{ title: 'А5', priceMinor: 110_000, stockQty: 10 }],
      },
    ],
  },
  {
    email: 'demo.tihie@example.com',
    profile: {
      name: 'Тихие вещи',
      slug: 'tihie-veshchi',
      city: 'Казань',
      description: 'Чехлы, кружки, канцелярия и ароматы — вещи на каждый день, которые можно сделать своими.',
      shippingPriceMinor: 39_000,
      pickupAvailable: true,
    },
    products: [
      {
        slug: 'chehol-svoj-dizajn',
        title: 'Чехол со своим дизайном',
        categorySlug: 'chehly',
        description: 'Печатаем ваш рисунок или коллаж на чехле. Согласуем макет перед производством.',
        materials: ['поликарбонат', 'печать'],
        tags: ['кастом', 'ручная работа'],
        leadTimeDays: 5,
        variants: [
          { title: 'iPhone 15', priceMinor: 190_000, stockQty: 6 },
          { title: 'Samsung S24', priceMinor: 190_000, stockQty: 4 },
        ],
      },
      {
        slug: 'kruzhka-s-gravirovkoj',
        title: 'Кружка с гравировкой',
        categorySlug: 'kruzhki-i-butylki',
        description: 'Керамическая кружка с лазерной гравировкой: имя, дата или короткая фраза.',
        materials: ['керамика'],
        tags: ['кастом', 'ручная работа'],
        variants: [{ title: '350 мл', priceMinor: 140_000, stockQty: 12 }],
      },
      {
        slug: 'ezhednevnik-s-inicialami',
        title: 'Ежедневник с инициалами',
        categorySlug: 'bloknoty',
        description: 'Ежедневник с тиснением инициалов. Внутри — чёрные страницы и лаймовая закладка.',
        materials: ['бумага', 'картон'],
        tags: ['кастом', 'ручная работа'],
        variants: [{ title: 'А5', priceMinor: 180_000, stockQty: 8 }],
      },
      {
        slug: 'podarochnyj-nabor-utro',
        title: 'Подарочный набор «Утро»',
        categorySlug: 'podarochnye-nabory',
        description: 'Кружка, блокнот и свеча в коробке с вашей открыткой. Собираем под человека.',
        materials: ['керамика', 'бумага', 'воск'],
        tags: ['кастом', 'лимит'],
        leadTimeDays: 3,
        variants: [{ title: 'набор', priceMinor: 360_000, stockQty: 5 }],
      },
      {
        slug: 'ruchka-lajm',
        title: 'Ручка «Лайм»',
        categorySlug: 'ruchki-i-zakladki',
        description: 'Металлическая ручка с лаймовым акцентом. Пишет мягко, выглядит дерзко.',
        materials: ['металл'],
        tags: ['ручная работа'],
        variants: [{ title: 'one size', priceMinor: 60_000, stockQty: 20 }],
      },
      {
        slug: 'zakladki-nabor',
        title: 'Закладки «Набор»',
        categorySlug: 'ruchki-i-zakladki',
        description: 'Пять плотных закладок с авторскими фразами. Не мнутся и не теряются.',
        materials: ['картон'],
        tags: ['ручная работа'],
        variants: [{ title: '5 шт.', priceMinor: 50_000, stockQty: 25 }],
      },
      {
        slug: 'stikery-dlya-plansheta',
        title: 'Стикеры для планера',
        categorySlug: 'stikery',
        description: 'Лист стикеров для планера: стрелки, рамки и короткие слова. Матовая бумага.',
        materials: ['бумага'],
        tags: ['ручная работа'],
        variants: [{ title: 'А6', priceMinor: 45_000, stockQty: 30 }],
      },
      {
        slug: 'remeshok-dlya-chasov',
        title: 'Ремешок для часов',
        categorySlug: 'aksessuary-dlya-gadzhetov',
        description: 'Ремешок из остатков кожи под часы 20 мм. Застёжка — сталь.',
        materials: ['кожа', 'сталь'],
        tags: ['ручная работа'],
        variants: [{ title: '20 мм', priceMinor: 220_000, stockQty: 7 }],
      },
      {
        slug: 'butylka-eko',
        title: 'Бутылка «Эко»',
        categorySlug: 'eko-tovary',
        description: 'Многоразовая бутылка с принтом «меньше мусора». Держит холод 12 часов.',
        materials: ['сталь'],
        tags: ['эко', 'ручная работа'],
        variants: [{ title: '600 мл', priceMinor: 160_000, stockQty: 14 }],
      },
      {
        slug: 'parfyum-noch',
        title: 'Парфюм «Ночь»',
        categorySlug: 'parfyumeriya',
        description: 'Нишевый аромат: дым, кедр и немного пыли. Малый тираж, 30 флаконов.',
        materials: ['спирт', 'эфирные масла'],
        tags: ['лимит', 'ручная работа'],
        leadTimeDays: 14,
        variants: [{ title: '30 мл', priceMinor: 420_000, stockQty: null }],
      },
      {
        slug: 'organajzer-stola',
        title: 'Органайзер для стола',
        categorySlug: 'rabochee-prostranstvo',
        description: 'Органайзер для рабочего стола из фанеры: под ручки, карточки и мелочи.',
        materials: ['фанера'],
        tags: ['ручная работа'],
        variants: [{ title: '3 секции', priceMinor: 280_000, stockQty: 6 }],
      },
      {
        slug: 'lampa-luna',
        title: 'Лампа «Луна»',
        categorySlug: 'lampy',
        description: 'Настольная лампа с матовым плафоном и тёплым светом. Собрана вручную.',
        materials: ['металл', 'стекло'],
        tags: ['ручная работа', 'лимит'],
        leadTimeDays: 10,
        variants: [{ title: '25 см', priceMinor: 540_000, stockQty: 3 }],
      },
    ],
  },
];

function createClient() {
  let cookie = '';
  let csrf = '';

  function remember(response) {
    for (const item of response.headers.getSetCookie?.() ?? []) {
      const pair = item.split(';')[0] ?? '';
      if (pair.startsWith('access_token=')) {
        cookie = pair;
      }
      if (pair.startsWith('csrf_token=')) {
        csrf = pair.slice('csrf_token='.length);
      }
    }
  }

  /**
   * CSRF-защита API — double-submit: cookie `csrf_token` + заголовок `x-csrf-token`.
   * Cookie выдаётся только на безопасный GET, поэтому перед первым POST/PATCH делаем его.
   */
  async function ensureCsrf() {
    if (csrf) return;
    const response = await fetch(`${BASE_URL}/api/categories`);
    remember(response);
  }

  return async function call(path, { method = 'GET', body } = {}) {
    if (method !== 'GET' && method !== 'HEAD') {
      await ensureCsrf();
    }
    const requestCookie = [cookie, csrf ? `csrf_token=${csrf}` : ''].filter(Boolean).join('; ');
    const response = await fetch(`${BASE_URL}/api${path}`, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(requestCookie ? { cookie: requestCookie } : {}),
        ...(csrf ? { 'x-csrf-token': csrf } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    remember(response);

    const text = await response.text();
    let payload = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = text;
      }
    }
    return { status: response.status, body: payload };
  };
}

function flattenCategories(nodes) {
  return nodes.flatMap((node) => [
    { slug: node.slug, id: node.id },
    ...flattenCategories(node.children ?? []),
  ]);
}

/** Вход существующего демо-аккаунта; новый регистрируется тем же паролем. */
async function loginOrRegister(call, email) {
  const login = await call('/auth/login', {
    method: 'POST',
    body: { email, password: DEMO_PASSWORD },
  });
  if (login.status === 200) {
    return login;
  }
  if (login.status !== 401 || login.body?.code !== 'INVALID_CREDENTIALS') {
    throw new Error(`вход ${email}: ${login.status} ${JSON.stringify(login.body)}`);
  }

  const registered = await call('/auth/register', {
    method: 'POST',
    body: { email, password: DEMO_PASSWORD },
  });
  if (registered.status === 201) {
    return registered;
  }
  if (registered.status === 409) {
    throw new Error(
      `вход ${email}: аккаунт уже есть, но пароль не подошёл. ` +
        'Если аккаунт создан до Gate 0, удалите его и повторите seed.',
    );
  }
  throw new Error(`регистрация ${email}: ${registered.status} ${JSON.stringify(registered.body)}`);
}

async function accountExists(email) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const result = await client.query('SELECT 1 FROM identity."Account" WHERE email = $1', [email]);
    return (result.rowCount ?? 0) > 0;
  } finally {
    await client.end();
  }
}

/**
 * Создаёт демо-аккаунт, только если его ещё нет: повторный запуск не тратит
 * лимит `/auth/register` (20 в час) и остаётся идемпотентным.
 */
async function ensureAccount(email) {
  if (await accountExists(email)) {
    return;
  }
  const accountCall = createClient();
  const registered = await accountCall('/auth/register', {
    method: 'POST',
    body: { email, password: DEMO_PASSWORD },
  });
  if (registered.status !== 201 && registered.status !== 409) {
    throw new Error(`регистрация ${email}: ${registered.status} ${JSON.stringify(registered.body)}`);
  }
}

async function ensureShop(call, shop) {
  await loginOrRegister(call, shop.email);

  const existing = await call('/shops/me');
  if (existing.status === 200) {
    console.log(`  ok   мастерская ${shop.profile.slug} уже есть`);
    return existing.body;
  }
  // После этапа 1 «мастерской нет» — это 404 для любого вошедшего. Любой другой статус
  // (500, 403 от старой сборки) нельзя путать с отсутствием мастерской.
  if (existing.status !== 404) {
    throw new Error(
      `чтение ${shop.profile.slug}: ${existing.status} ${JSON.stringify(existing.body)}`,
    );
  }

  const created = await call('/shops', { method: 'POST', body: shop.profile });
  if (created.status !== 201) {
    throw new Error(
      `создание ${shop.profile.slug}: ${created.status} ${JSON.stringify(created.body)}`,
    );
  }
  console.log(`  ok   мастерская ${shop.profile.slug} создана`);
  return created.body.shop;
}

async function ensureProducts(call, shop, products, categories) {
  const list = await call('/seller/products');
  const bySlug = new Map((list.body ?? []).map((product) => [product.slug, product]));

  const counters = new Map();
  for (const product of products) {
    const categoryId = categories.get(product.categorySlug);
    if (!categoryId) {
      throw new Error(`нет категории ${product.categorySlug} — сначала seed:categories`);
    }

    const index = counters.get(product.categorySlug) ?? 0;
    counters.set(product.categorySlug, index + 1);
    const imageUrls = demoImageUrls(product.categorySlug, index);

    let current = bySlug.get(product.slug);
    if (!current) {
      const created = await call('/seller/products', {
        method: 'POST',
        body: {
          categoryId,
          slug: product.slug,
          title: product.title,
          description: product.description,
          materials: product.materials,
          tags: product.tags,
          imageUrls,
          leadTimeDays: product.leadTimeDays ?? null,
          variants: product.variants,
        },
      });
      if (created.status !== 201) {
        throw new Error(
          `товар ${product.slug}: ${created.status} ${JSON.stringify(created.body)}`,
        );
      }
      current = created.body;
    } else if (JSON.stringify(current.imageUrls ?? []) !== JSON.stringify(imageUrls)) {
      // Галерея меняется целиком; остальные поля не трогаем, чтобы не сбросить правки демо.
      const patched = await call(`/seller/products/${current.id}`, {
        method: 'PATCH',
        body: { imageUrls },
      });
      if (patched.status !== 200) {
        throw new Error(
          `галерея ${product.slug}: ${patched.status} ${JSON.stringify(patched.body)}`,
        );
      }
      console.log(`  ok   галерея ${shop.profile.slug} / ${product.slug}`);
    }

    if (current.status !== 'PUBLISHED') {
      const published = await call(`/seller/products/${current.id}/publish`, { method: 'POST' });
      if (published.status !== 201) {
        throw new Error(
          `публикация ${product.slug}: ${published.status} ${JSON.stringify(published.body)}`,
        );
      }
    }

    console.log(`  ok   ${shop.profile.slug} / ${product.slug}`);
  }
}

const DEMO_RETURN_POLICY =
  'Возврат в течение 14 дней после получения, если товар не использовался и сохранена оригинальная упаковка.';

/**
 * Пространство бренда для витрины `/shops/...`: поля подставляются только если они
 * ещё пустые, чтобы повторный запуск не затирал правки демо-брендов.
 */
const DEMO_SPACES = {
  'keramika-u-morya': {
    specialization: 'Керамика ручной работы',
    story:
      'Мастерская выросла из маленькой печи у моря: сначала чашки для друзей, потом — посуда для всех, кто любит вещи с историей.',
    productionInfo:
      'Формуем вручную на гончарном круге, глазурь замешиваем сами, обжигаем на дровах в два этапа.',
    productionTerms:
      'Изделия под заказ изготавливаем 7–14 дней; индивидуальный размер и цвет обсуждаем в переписке.',
    websiteUrl: 'https://keramika-u-morya.example.com',
    socialLinks: ['https://t.me/keramika_u_morya'],
  },
  'tkachestvo-severa': {
    specialization: 'Тканые пледы и домашний текстиль',
    story:
      'Ткём на старинном станке в Вологде: узоры собираем по семейным записям и северным орнаментам.',
    productionInfo:
      'Пряжа из шерсти мериноса и льна, ручная заправка станка, каждый плед ткётся несколько дней.',
    productionTerms:
      'Пледы на заказ — 10–14 дней; готовые позиции отправляем в течение двух рабочих дней.',
    websiteUrl: 'https://tkachestvo-severa.example.com',
    socialLinks: ['https://vk.com/tkachestvo_severa'],
  },
  'svechnaya-masterskaya': {
    specialization: 'Соевые свечи ручной работы',
    story:
      'Начали с одного рецепта хвойной свечи и деревянного фитиля — теперь это небольшая мастерская в Казани.',
    productionInfo:
      'Соевый воск, хлопковые и деревянные фитили, ароматические композиции собираем сами.',
    productionTerms: 'Свечи отливаем партиями по 20–30 штук; под заказ — 3–5 дней.',
    websiteUrl: 'https://svechnaya-masterskaya.example.com',
    socialLinks: ['https://t.me/svechnaya_masterskaya'],
  },
  'shum-i-bukvy': {
    specialization: 'Одежда с авторскими принтами',
    story:
      'Коллажи, леттеринг и немного дерзости: принты придумываем сами и печатаем малыми тиражами в Москве.',
    productionInfo:
      'Плотный хлопок и футер, шелкография и DTF-печать, каждый тираж проверяем вручную.',
    productionTerms: 'Готовые тиражи отправляем сразу, печать под заказ — 5–7 дней.',
    websiteUrl: 'https://shum-i-bukvy.example.com',
    socialLinks: ['https://t.me/shum_i_bukvy'],
  },
  'vtoraya-zhizn': {
    specialization: 'Аксессуары из находок и остатков',
    story:
      'Собираем вещи из остатков цепочек, стекла и находок с блошиных рынков — у каждой вещи уже есть прошлое.',
    productionInfo:
      'Ручная сборка в Санкт-Петербурге: сталь, стекло, дерево, немного фурнитуры с винтажных рынков.',
    productionTerms: 'Каждая вещь в единственном экземпляре; повтор возможен только похожим.',
    websiteUrl: 'https://vtoraya-zhizn.example.com',
    socialLinks: ['https://t.me/vtoraya_zhizn'],
  },
  'tihie-veshchi': {
    specialization: 'Кастом и вещи на каждый день',
    story:
      'Делаем чехлы, кружки и канцелярию, которые можно персонализировать: тихие вещи с вашим смыслом.',
    productionInfo:
      'Печать по вашему макету, согласование до производства, аккуратная упаковка для подарка.',
    productionTerms: 'Кастомные заказы — 3–5 дней после согласования макета.',
    websiteUrl: 'https://tihie-veshchi.example.com',
    socialLinks: ['https://vk.com/tihie_veshchi'],
  },
};

const DEMO_STAFF = [
  { email: 'demo.admin@example.com', role: 'ADMIN' },
  { email: 'demo.moderator@example.com', role: 'MODERATOR' },
  { email: 'demo.editor@example.com', role: 'EDITOR' },
];

/** Роли команды выдаются через БД, как в `grant-role.mjs`: cookie перевыпускать не нужно. */
async function grantStaffRole(email, role) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(
      `INSERT INTO identity."AccountRole" ("accountId", "role", "grantedAt")
       SELECT "id", $2::identity."Role", now()
         FROM identity."Account"
        WHERE "email" = $1
       ON CONFLICT ("accountId", "role") DO NOTHING`,
      [email, role],
    );
  } finally {
    await client.end();
  }
}

async function ensureDemoStaff() {
  for (const staff of DEMO_STAFF) {
    await ensureAccount(staff.email);
    await grantStaffRole(staff.email, staff.role);
    console.log(`  ok   сотрудник ${staff.email} (${staff.role})`);
  }
}

/**
 * Демо-бренд должен быть одобрен: новый магазин стартует в `DRAFT`.
 * Повторный запуск безопасен: `ACTIVE` не трогаем, заявку не переподаём.
 */
async function ensureBrandApproved(adminCall, call, shop) {
  const mine = await call('/shops/me');
  if (mine.status !== 200) {
    throw new Error(`чтение ${shop.profile.slug}: ${mine.status} ${JSON.stringify(mine.body)}`);
  }
  const current = mine.body;

  if (current.returnPolicy === null) {
    const patched = await call('/shops/me', {
      method: 'PATCH',
      body: { returnPolicy: DEMO_RETURN_POLICY },
    });
    if (patched.status !== 200) {
      throw new Error(
        `условия возврата ${shop.profile.slug}: ${patched.status} ${JSON.stringify(patched.body)}`,
      );
    }
    console.log(`  ok   условия возврата ${shop.profile.slug}`);
  }

  if (current.status === 'ACTIVE') {
    return;
  }

  if (['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'].includes(current.status)) {
    const application = await call('/shops/me/application');
    if (application.status !== 200) {
      throw new Error(
        `заявка ${shop.profile.slug}: ${application.status} ${JSON.stringify(application.body)}`,
      );
    }
    if (application.body?.application === null) {
      const submitted = await call('/shops/me/application', {
        method: 'POST',
        body: {
          legalName: `ИП «${shop.profile.name}»`,
          inn: '7700000000',
          contactPerson: 'Демо-менеджер бренда',
          contactEmail: `demo-${shop.profile.slug}@example.com`,
          portfolioUrls: ['https://example.com/portfolio'],
          productionDescription: `Демонстрационный бренд «${shop.profile.name}»: изделия ручной работы небольшими партиями.`,
          returnPolicy: DEMO_RETURN_POLICY,
          rightsConfirmed: true,
        },
      });
      if (submitted.status !== 201) {
        throw new Error(
          `подача заявки ${shop.profile.slug}: ${submitted.status} ${JSON.stringify(submitted.body)}`,
        );
      }
      console.log(`  ok   заявка бренда ${shop.profile.slug} отправлена`);
    }
  }

  const decision = await adminCall(`/admin/shops/${current.id}/decision`, {
    method: 'POST',
    body: { action: 'APPROVE' },
  });
  if (decision.status !== 201) {
    throw new Error(
      `одобрение ${shop.profile.slug}: ${decision.status} ${JSON.stringify(decision.body)}`,
    );
  }
  console.log(`  ok   бренд ${shop.profile.slug} одобрен`);
}

/** Пространство бренда: демо-тексты подставляются только в пустые поля. */
async function ensureBrandSpace(call, shop) {
  const space = DEMO_SPACES[shop.profile.slug];
  if (!space) {
    return;
  }
  const mine = await call('/shops/me');
  if (mine.status !== 200) {
    throw new Error(`чтение ${shop.profile.slug}: ${mine.status} ${JSON.stringify(mine.body)}`);
  }
  const current = mine.body;

  const patch = {};
  for (const key of ['story', 'specialization', 'productionInfo', 'productionTerms', 'websiteUrl']) {
    if (current[key] === null && space[key]) {
      patch[key] = space[key];
    }
  }
  if ((current.socialLinks ?? []).length === 0 && space.socialLinks?.length) {
    patch.socialLinks = space.socialLinks;
  }
  if (Object.keys(patch).length === 0) {
    return;
  }

  const patched = await call('/shops/me', { method: 'PATCH', body: patch });
  if (patched.status !== 200) {
    throw new Error(
      `пространство бренда ${shop.profile.slug}: ${patched.status} ${JSON.stringify(patched.body)}`,
    );
  }
  console.log(`  ok   пространство бренда ${shop.profile.slug}`);
}

/**
 * Подборки ARTIMA SELECTS (этап 7 «Демо v1»): наполняются по тегам опубликованных
 * товаров. Порядок массива задаёт `position` в публичном списке.
 */
const DEMO_COLLECTIONS = [
  {
    slug: 'limit',
    title: 'Лимит',
    description: 'Лимитированные серии и последние экземпляры — то, что не повторится.',
    tag: 'лимит',
    limit: 24,
  },
  {
    slug: 'custom',
    title: 'Кастом',
    description: 'Вещи, которые бренды делают под заказ: цвет, размер, гравировка.',
    tag: 'кастом',
    limit: 24,
  },
  {
    slug: 'handmade',
    title: 'Ручная работа',
    description: 'Изделия, сделанные руками мастеров небольшими партиями.',
    tag: 'ручная работа',
    limit: 24,
  },
];

/** Все опубликованные видимые товары витрины: подборки наполняются по тегам. */
async function fetchPublishedProducts(call) {
  const items = [];
  let cursor = null;
  do {
    const query = `sort=new&limit=48${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const page = await call(`/products?${query}`);
    if (page.status !== 200) {
      throw new Error(`листинг товаров: ${page.status} ${JSON.stringify(page.body)}`);
    }
    items.push(...(page.body.items ?? []));
    cursor = page.body.nextCursor ?? null;
  } while (cursor);
  return items;
}

/**
 * Демо-подборки идемпотентны по slug: существующие не трогаем (ручные правки
 * редактора сохраняются), недостающие создаём от имени `demo.editor` и публикуем.
 */
async function ensureCollections() {
  const editorialCall = createClient();
  await loginOrRegister(editorialCall, 'demo.editor@example.com');

  const existing = await editorialCall('/admin/collections');
  if (existing.status !== 200) {
    throw new Error(`подборки: ${existing.status} ${JSON.stringify(existing.body)}`);
  }
  const existingSlugs = new Set((existing.body ?? []).map((collection) => collection.slug));
  if (DEMO_COLLECTIONS.every((collection) => existingSlugs.has(collection.slug))) {
    console.log('  ok   подборки ARTIMA SELECTS уже есть');
    return;
  }

  const products = await fetchPublishedProducts(editorialCall);
  for (const [position, collection] of DEMO_COLLECTIONS.entries()) {
    if (existingSlugs.has(collection.slug)) {
      continue;
    }
    const tag = collection.tag.toLowerCase();
    const productIds = products
      .filter((product) => (product.tags ?? []).some((value) => value.toLowerCase() === tag))
      .slice(0, collection.limit)
      .map((product) => product.id);

    const created = await editorialCall('/admin/collections', {
      method: 'POST',
      body: {
        slug: collection.slug,
        title: collection.title,
        description: collection.description,
        position,
      },
    });
    if (created.status !== 201) {
      throw new Error(
        `подборка ${collection.slug}: ${created.status} ${JSON.stringify(created.body)}`,
      );
    }
    const id = created.body.id;

    if (productIds.length > 0) {
      const items = await editorialCall(`/admin/collections/${id}/items`, {
        method: 'PUT',
        body: { productIds },
      });
      if (items.status !== 200) {
        throw new Error(
          `товары подборки ${collection.slug}: ${items.status} ${JSON.stringify(items.body)}`,
        );
      }
    }

    const published = await editorialCall(`/admin/collections/${id}/publish`, { method: 'POST' });
    if (published.status !== 201) {
      throw new Error(
        `публикация ${collection.slug}: ${published.status} ${JSON.stringify(published.body)}`,
      );
    }
    console.log(`  ok   подборка ${collection.slug}: ${productIds.length} товаров`);
  }
}

/** Сколько товаров разных брендов попадает в демо-избранное покупателя. */
const DEMO_FAVORITES_LIMIT = 6;
/** Бренды, на которые подписан `demo.buyer`. */
const DEMO_FOLLOWS = ['shum-i-bukvy', 'keramika-u-morya'];

/**
 * Демо-избранное и подписки покупателя (этап 8 «Демо v1»): по одному товару
 * каждого бренда из свежей витрины (до 6) и две подписки. Повторный запуск
 * досоздаёт недостающее и ничего не дублирует.
 */
async function ensureCommunity() {
  const buyerCall = createClient();
  await loginOrRegister(buyerCall, 'demo.buyer@example.com');

  const products = await fetchPublishedProducts(buyerCall);
  // Только демо-бренды: посторонние товары из ручных проверок в избранное не попадают.
  const knownShops = new Set(SHOPS.map((shop) => shop.profile.slug));
  const favorites = [];
  const seenShops = new Set();
  for (const product of products) {
    if (!knownShops.has(product.shopSlug) || seenShops.has(product.shopId)) {
      continue;
    }
    seenShops.add(product.shopId);
    favorites.push(product);
    if (favorites.length >= DEMO_FAVORITES_LIMIT) {
      break;
    }
  }
  if (favorites.length === 0) {
    throw new Error('избранное: на витрине нет опубликованных товаров');
  }

  const existingFavorites = await buyerCall('/me/favorites');
  if (existingFavorites.status !== 200) {
    throw new Error(
      `избранное: ${existingFavorites.status} ${JSON.stringify(existingFavorites.body)}`,
    );
  }
  const favoriteIds = new Set((existingFavorites.body ?? []).map((item) => item.id));
  let addedFavorites = 0;
  for (const product of favorites) {
    if (favoriteIds.has(product.id)) {
      continue;
    }
    const added = await buyerCall(`/me/favorites/${product.id}`, { method: 'PUT' });
    if (added.status !== 204) {
      throw new Error(`избранное ${product.slug}: ${added.status} ${JSON.stringify(added.body)}`);
    }
    addedFavorites += 1;
  }

  const shopsResponse = await buyerCall('/shops');
  if (shopsResponse.status !== 200) {
    throw new Error(`бренды: ${shopsResponse.status} ${JSON.stringify(shopsResponse.body)}`);
  }
  const shopsBySlug = new Map((shopsResponse.body ?? []).map((shop) => [shop.slug, shop]));
  const followedShops = DEMO_FOLLOWS.map((slug) => shopsBySlug.get(slug)).filter(Boolean);
  if (followedShops.length !== DEMO_FOLLOWS.length) {
    throw new Error(`подписки: не найдены бренды ${DEMO_FOLLOWS.join(', ')}`);
  }

  const existingFollows = await buyerCall('/me/follows');
  if (existingFollows.status !== 200) {
    throw new Error(`подписки: ${existingFollows.status} ${JSON.stringify(existingFollows.body)}`);
  }
  const followedIds = new Set((existingFollows.body?.shops ?? []).map((shop) => shop.id));
  let addedFollows = 0;
  for (const shop of followedShops) {
    if (followedIds.has(shop.id)) {
      continue;
    }
    const added = await buyerCall(`/me/follows/${shop.id}`, { method: 'PUT' });
    if (added.status !== 204) {
      throw new Error(`подписка ${shop.slug}: ${added.status} ${JSON.stringify(added.body)}`);
    }
    addedFollows += 1;
  }

  if (addedFavorites === 0 && addedFollows === 0) {
    console.log('  ok   избранное и подписки demo.buyer уже есть');
    return;
  }
  console.log(
    `  ok   demo.buyer: ${favorites.length} товаров в избранном, ` +
      `подписки: ${followedShops.map((shop) => shop.slug).join(', ')}`,
  );
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Демо-данные нельзя заливать в production');
  }

  const health = await fetch(`${BASE_URL}/api/health`).catch(() => null);
  if (!health || health.status !== 200) {
    throw new Error(`API недоступен по ${BASE_URL}: сначала npm run api:dev`);
  }

  const call = createClient();
  const categoriesResponse = await call('/categories');
  if (categoriesResponse.status !== 200) {
    throw new Error(`категории: ${categoriesResponse.status}`);
  }
  const categories = new Map(
    flattenCategories(categoriesResponse.body ?? []).map((category) => [
      category.slug,
      category.id,
    ]),
  );

  await ensureAccount('demo.buyer@example.com');
  console.log('  ok   демо-покупатель demo.buyer@example.com');

  await ensureDemoStaff();

  const adminCall = createClient();
  await loginOrRegister(adminCall, 'demo.admin@example.com');

  for (const shop of SHOPS) {
    await ensureShop(call, shop);
    await ensureBrandApproved(adminCall, call, shop);
    await ensureBrandSpace(call, shop);
    await ensureProducts(call, shop, shop.products, categories);
  }

  await ensureCollections();
  await ensureCommunity();

  const productsCount = SHOPS.reduce((total, shop) => total + shop.products.length, 0);
  console.log(
    `\nДемо-данные готовы: ${SHOPS.length} мастерских, ${productsCount} товаров, ` +
      `${DEMO_COLLECTIONS.length} подборок, ` +
      `${DEMO_FAVORITES_LIMIT} товаров в избранном и ${DEMO_FOLLOWS.length} подписки ` +
      'у demo.buyer.',
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
