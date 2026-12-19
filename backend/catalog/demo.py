from io import BytesIO
from pathlib import Path

from django.core.files.base import ContentFile
from PIL import Image, ImageDraw, ImageOps

from catalog.models import Product

SEED_ASSETS_DIR = Path(__file__).resolve().parent / "seed_assets"
PHOTO_EXTENSIONS = (".jpg", ".jpeg", ".png", ".webp")
PHOTO_SIZE = (960, 720)

CATEGORIES = (
    ("tents", "Палатки", None),
    ("trekking-tents", "Треккинговые палатки", "tents"),
    ("camping-tents", "Кемпинговые палатки", "tents"),
    ("sleeping-bags", "Спальники", None),
    ("backpacks", "Рюкзаки", None),
    ("stoves-fuel", "Горелки и топливо", None),
    ("cookware", "Посуда", None),
    ("clothing", "Одежда", None),
)

S = Product.Season
# SKU, категория, название, цена, вес (кг), сезон, остаток, опасный груз, описание
PRODUCTS = (
    (
        "TR-001",
        "trekking-tents",
        "Палатка Альпина 2",
        "8990",
        "2.40",
        S.SUMMER,
        18,
        False,
        "Двухместная палатка с двумя входами и тамбуром для рюкзаков.",
    ),
    (
        "TR-002",
        "trekking-tents",
        "Палатка Север 2",
        "16490",
        "3.60",
        S.WINTER,
        7,
        False,
        "Штормовые оттяжки и снежная юбка для зимних стоянок.",
    ),
    (
        "TR-003",
        "camping-tents",
        "Палатка Озеро 4",
        "18990",
        "8.20",
        S.SUMMER,
        6,
        False,
        "Семейная палатка с высоким тамбуром и москитной сеткой.",
    ),
    (
        "TR-004",
        "camping-tents",
        "Палатка Тайга 6",
        "25990",
        "12.80",
        S.ALL_SEASON,
        4,
        False,
        "Две спальни и общий тамбур для семейного кемпинга.",
    ),
    (
        "TR-005",
        "sleeping-bags",
        "Спальник Кедр +5",
        "3490",
        "1.05",
        S.SUMMER,
        24,
        False,
        "Лёгкий кокон с синтетическим утеплителем и компрессионным мешком.",
    ),
    (
        "TR-006",
        "sleeping-bags",
        "Спальник Иней −15",
        "8990",
        "1.95",
        S.WINTER,
        12,
        False,
        "Зимний спальник с утеплённым воротником и защитой молнии.",
    ),
    (
        "TR-007",
        "sleeping-bags",
        "Спальник Перевал −5",
        "6290",
        "1.45",
        S.ALL_SEASON,
        9,
        False,
        "Кокон для межсезонья с анатомическим капюшоном.",
    ),
    (
        "TR-008",
        "sleeping-bags",
        "Спальник Поляна +10",
        "2890",
        "0.92",
        S.SUMMER,
        15,
        False,
        "Расстёгивается в одеяло и подходит для тёплых ночей.",
    ),
    (
        "TR-009",
        "backpacks",
        "Рюкзак Ручей 22",
        "3690",
        "0.71",
        S.SUMMER,
        20,
        False,
        "Городской и походный рюкзак с карманами для бутылок.",
    ),
    (
        "TR-010",
        "backpacks",
        "Рюкзак Хребет 55",
        "8490",
        "1.64",
        S.ALL_SEASON,
        8,
        False,
        "Рюкзак с регулируемой спиной и поясом для многодневных походов.",
    ),
    (
        "TR-011",
        "backpacks",
        "Рюкзак Караван 75",
        "11990",
        "2.35",
        S.ALL_SEASON,
        5,
        False,
        "Усиленная рама, фронтальный доступ и съёмный верхний клапан.",
    ),
    (
        "TR-012",
        "backpacks",
        "Рюкзак След 32",
        "5790",
        "1.12",
        S.WINTER,
        11,
        False,
        "Крепления для снегоступов и изолированный выход питьевой системы.",
    ),
    (
        "TR-013",
        "stoves-fuel",
        "Горелка Искра",
        "2790",
        "0.09",
        S.ALL_SEASON,
        16,
        False,
        "Складная горелка с пьезоподжигом, поставляется без топлива.",
    ),
    (
        "TR-014",
        "stoves-fuel",
        "Горелка Ветер",
        "4390",
        "0.25",
        S.ALL_SEASON,
        10,
        False,
        "Выносной шланг и широкие опоры для походного котелка.",
    ),
    (
        "TR-015",
        "stoves-fuel",
        "Газовый баллон 110 г",
        "490",
        "0.21",
        S.SUMMER,
        40,
        True,
        "Резьбовой баллон с газовой смесью для компактных горелок.",
    ),
    (
        "TR-016",
        "stoves-fuel",
        "Газовый баллон 230 г",
        "690",
        "0.37",
        S.ALL_SEASON,
        32,
        True,
        "Резьбовой туристический баллон для поездок на несколько дней.",
    ),
    (
        "TR-017",
        "stoves-fuel",
        "Газовый баллон 450 г",
        "990",
        "0.66",
        S.ALL_SEASON,
        21,
        True,
        "Большой резьбовой баллон для группового кемпинга.",
    ),
    (
        "TR-018",
        "cookware",
        "Котелок Вершина 1,5 л",
        "2390",
        "0.34",
        S.ALL_SEASON,
        13,
        False,
        "Анодированный алюминий, складные ручки и крышка.",
    ),
    (
        "TR-019",
        "cookware",
        "Термос Утёс 0,75 л",
        "2690",
        "0.51",
        S.WINTER,
        15,
        False,
        "Вакуумная колба из стали и крышка-чашка.",
    ),
    (
        "TR-020",
        "cookware",
        "Кружка Титан 450 мл",
        "1990",
        "0.08",
        S.ALL_SEASON,
        26,
        False,
        "Титановая кружка со складной ручкой для лёгких походов.",
    ),
    (
        "TR-021",
        "clothing",
        "Ветровка Норд",
        "6490",
        "0.38",
        S.SUMMER,
        10,
        False,
        "Компактная непродуваемая куртка с регулируемым капюшоном.",
    ),
    (
        "TR-022",
        "clothing",
        "Флисовая кофта Берег",
        "3890",
        "0.43",
        S.ALL_SEASON,
        18,
        False,
        "Средний утепляющий слой с двумя карманами на молниях.",
    ),
    (
        "TR-023",
        "clothing",
        "Перчатки Снег",
        "1890",
        "0.19",
        S.WINTER,
        14,
        False,
        "Утеплённые перчатки с нескользящими накладками на ладонях.",
    ),
    (
        "TR-024",
        "clothing",
        "Дождевик Ливень",
        "2490",
        "0.31",
        S.SUMMER,
        0,
        False,
        "Пончо для дождливых маршрутов с запасом объёма под рюкзак.",
    ),
)

APPROVED_TEXTS = (
    "Ставится быстро даже в сумерках. Два входа оказались очень удобными.",
    "После ночного дождя внутри сухо, тамбур вместил оба рюкзака.",
    "В сложенном виде помещается поперёк рюкзака. Колышки хотелось бы легче.",
    "В тёплую ночь вентиляция справилась, конденсата почти не было.",
    "На двоих места хватает, но высокий человек касается стенки спальником.",
    "На ветру держалась уверенно после натяжения боковых оттяжек.",
    "Москитная сетка выручила у воды, удобно регулировать вентиляцию.",
)
PENDING_TEXTS = (
    "Проверили на стоянке выходного дня. Ткань и швы выглядят аккуратно.",
    "После первой поездки всё цело, инструкцию можно было бы сделать крупнее.",
    "Снаряжение легко упаковать обратно в комплектный чехол.",
    "Размеры соответствуют описанию, подходит для наших коротких выездов.",
)


def product_photo(sku):
    basename = sku.lower()
    for extension in PHOTO_EXTENSIONS:
        path = SEED_ASSETS_DIR / f"{basename}{extension}"
        if path.is_file():
            with Image.open(path) as original:
                photo = ImageOps.fit(
                    ImageOps.exif_transpose(original).convert("RGB"),
                    PHOTO_SIZE,
                    method=Image.Resampling.LANCZOS,
                )
                output = BytesIO()
                profile = original.info.get("icc_profile") if original.mode == "RGB" else None
                if profile:
                    photo.save(output, "JPEG", quality=88, optimize=True, icc_profile=profile)
                else:
                    photo.save(output, "JPEG", quality=88, optimize=True)
            return ContentFile(output.getvalue(), name=f"{basename}.jpg")
    return None


def product_png(sku):
    index = int(sku.split("-")[-1])
    colors = ("#44664e", "#747b49", "#96704d", "#526b76", "#7c5963", "#495e6a")
    image = Image.new("RGB", (480, 320), "#ecede6")
    draw = ImageDraw.Draw(image)
    color = colors[(index - 1) % len(colors)]
    draw.rectangle((0, 230, 480, 320), fill="#c4cbb6")
    draw.polygon(((0, 235), (110, 110), (232, 235)), fill="#a5b2a0")
    draw.polygon(((250, 236), (370, 145), (480, 236)), fill="#aab6aa")
    if index <= 4:
        draw.polygon(((96, 255), (231, 114), (394, 255)), fill=color)
        draw.polygon(((190, 255), (231, 163), (274, 255)), fill="#2d3732")
    else:
        width = 45 + (index % 6) * 10
        draw.rounded_rectangle((240 - width, 104, 240 + width, 253), radius=24, fill=color)
        draw.rounded_rectangle((210, 131, 270, 183), radius=10, outline="#ecede6", width=3)
    draw.text((22, 22), sku, fill="#34483a")
    output = BytesIO()
    image.save(output, "PNG")
    return ContentFile(output.getvalue(), name=f"{sku.lower()}.png")
