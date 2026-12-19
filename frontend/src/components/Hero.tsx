export function Hero() {
  return <section className="hero">
    <img className="hero-art" src="/images/hero-banner.jpg" alt="" width={2688} height={1512} fetchPriority="high"/>
    <div className="hero-copy">
      <p className="eyebrow"><span className="hero-dot"/>Снаряжение для походов и кемпинга</p>
      <h1>Тропа.<br/>Навстречу природе</h1>
      <p className="hero-description">От первого привала до высоких перевалов — всё, что пригодится в пути.</p>
      <a className="button hero-button" href="#catalog">Смотреть каталог <span aria-hidden="true">→</span></a>
    </div>
  </section>
}
