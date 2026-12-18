export function Hero() {
  return <section className="hero">
    <div className="hero-copy">
      <p className="eyebrow"><span className="hero-dot"/> Снаряжение для походов и кемпинга</p>
      <h1>Тропа.<br/><span>Навстречу природе.</span></h1>
      <p className="hero-description">От первого привала до высоких перевалов — всё, что пригодится в пути.</p>
      <a className="button hero-button" href="#catalog">Смотреть каталог <span aria-hidden="true">→</span></a>
    </div>
    <svg className="hero-art" viewBox="0 0 630 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x2="0" y2="1"><stop stopColor="#102a48"/><stop offset="1" stopColor="#32607a"/></linearGradient>
        <linearGradient id="slope" x2="0" y2="1"><stop stopColor="#537e8b"/><stop offset="1" stopColor="#21475e"/></linearGradient>
      </defs>
      <rect width="630" height="300" fill="url(#sky)"/>
      <g fill="#d6edee" opacity=".78">
        <circle cx="82" cy="33" r="1.5"/><circle cx="159" cy="66" r="1.5"/><circle cx="257" cy="25" r="2"/>
        <circle cx="339" cy="55" r="1"/><circle cx="542" cy="35" r="1.5"/><circle cx="591" cy="85" r="1.6"/>
        <circle cx="427" cy="28" r="1.8"/><circle cx="488" cy="78" r="1.1"/>
      </g>
      <circle cx="470" cy="72" r="42" fill="#f0c96a" opacity=".15"/>
      <circle cx="470" cy="72" r="30" fill="#f0c96a"/>
      <path d="M0 179 99 92l70 62L267 45l47 59 54-49 96 95 54-42 112 90v102H0Z" fill="#39677e"/>
      <path d="m207 114 60-69 47 59-34-19-15 20-16-17Z" fill="#b3d0d0"/>
      <path d="m326 100 42-45 62 61-34-20-22 12-13-19Z" fill="#a2c4c9"/>
      <path d="M0 211 124 104l69 89 84-57 72 57 100-89 181 137v59H0Z" fill="url(#slope)"/>
      <path d="m92 132 32-28 44 57-36-17-11 9-15-16Z" fill="#8eb0bc"/>
      <path d="M0 234q100-46 201-9t177 4q151-45 252 18v53H0Z" fill="#173f50"/>
      <path d="M0 262q119-43 240-20t390-13v71H0Z" fill="#0d293b"/>
      <g fill="#0b2132">
        {[48, 82, 534, 574, 609].map((x, i) => <path key={x} transform={`translate(${x} ${i % 2 ? 195 : 178})`}
          d="M0 0-15 32h8l-20 26h15l-13 19h50L12 58h15L7 32h8Z"/>)}
      </g>
      <path d="M285 259 359 173l76 86Z" fill="#d5a74b"/>
      <path d="m359 173 33 86h43Z" fill="#b77e3a"/>
      <path d="m359 197-34 62h66Z" fill="#152e40"/>
      <path d="M283 259h154M359 173v-8" stroke="#f5d58b" strokeWidth="2.5" strokeLinecap="round"/>
      <path d="M221 279q78-18 146-6t181-1" fill="none" stroke="#517783" strokeWidth="1.5" strokeDasharray="4 7" />
    </svg>
  </section>
}
