import { Icon } from "../components/Ui"
import { storeCategories } from "./storeCategories"

const benefits = [
  { icon: "mountain", text: "Проверено в горах" },
  { icon: "weight", text: "Умный подбор по весу и сезону" },
  { icon: "pin", text: "Самовывоз для газового снаряжения" },
  { icon: "wallet", text: "Оплата при получении" },
] as const

export function StoreBenefits() {
  return <ul className="store-benefits" aria-label="Преимущества магазина">
    {benefits.map(({ icon, text }) => <li className="surface benefit" key={text}>
      <span className="benefit-icon"><Icon name={icon} size={24}/></span><span>{text}</span>
    </li>)}
  </ul>
}

export function QuickCategories({ active, onSelect }: { active?: string; onSelect: (slug: string) => void }) {
  return <section className="quick-categories" aria-labelledby="quick-categories-heading">
    <h2 id="quick-categories-heading">Выберите снаряжение</h2>
    <div className="category-grid">
      {storeCategories.map((category) => <button type="button" className="surface category-tile"
        key={category.slug} aria-label={`Категория: ${category.name}`} aria-pressed={active === category.slug}
        onClick={() => onSelect(active === category.slug ? "" : category.slug)}>
        <div className="category-photo"><img src={category.image} alt="" loading="lazy" width={480} height={360}/></div>
        <span className="category-tile-label">{category.name}<Icon name="arrow" size={17}/></span>
      </button>)}
    </div>
  </section>
}

export function AboutBrand() {
  return <section className="about-brand surface" aria-labelledby="about-brand-heading">
    <div className="about-photo"><img src="/images/about-camp.jpg" alt="Палатка у лесного ручья" loading="lazy"
      width={2688} height={1512}/></div>
    <div className="about-copy">
      <p className="section-kicker">О бренде</p>
      <h2 id="about-brand-heading">Философия маршрута</h2>
      <p>Хорошее путешествие начинается с продуманной подготовки. Собирайте снаряжение под свой сезон, маршрут и вес рюкзака — от коротких вылазок до многодневных походов.</p>
      <dl className="brand-facts">
        <div><dt>24</dt><dd>товара в демо-подборке</dd></div>
        <div><dt>3</dt><dd>варианта сезонности</dd></div>
        <div><dt>20 кг</dt><dd>максимум для курьера</dd></div>
      </dl>
    </div>
  </section>
}
