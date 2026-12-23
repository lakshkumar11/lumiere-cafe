import { Link } from "react-router-dom";

function CoffeeArtwork() {
  return (
    <svg className="coffee-art" viewBox="0 0 540 480" role="img" aria-label="Illustrated cup of coffee with swirling latte art">
      <defs>
        <radialGradient id="saucer" cx="35%" cy="28%">
          <stop stopColor="#f5d7b5" /><stop offset=".62" stopColor="#bf846e" /><stop offset="1" stopColor="#774755" />
        </radialGradient>
        <radialGradient id="coffee" cx="37%" cy="30%">
          <stop stopColor="#d99b58" /><stop offset=".7" stopColor="#a65a32" /><stop offset="1" stopColor="#693324" />
        </radialGradient>
        <linearGradient id="cup" x2=".8" y2="1">
          <stop stopColor="#fff4df" /><stop offset=".55" stopColor="#e9bfa2" /><stop offset="1" stopColor="#b47768" />
        </linearGradient>
        <filter id="shadow"><feGaussianBlur stdDeviation="13" /></filter>
      </defs>
      <g className="art-orbits" fill="none" stroke="#f5c4a5" opacity=".23">
        <ellipse cx="270" cy="245" rx="240" ry="162" transform="rotate(-24 270 245)" />
        <ellipse cx="270" cy="245" rx="222" ry="185" transform="rotate(25 270 245)" />
        <circle cx="270" cy="245" r="198" strokeDasharray="2 7" />
      </g>
      <ellipse cx="282" cy="357" rx="166" ry="39" fill="#190d22" opacity=".65" filter="url(#shadow)" />
      <g className="art-cup" transform="rotate(-12 270 245)">
        <ellipse cx="270" cy="270" rx="166" ry="133" fill="#754355" />
        <ellipse cx="270" cy="260" rx="166" ry="133" fill="url(#saucer)" stroke="#f1c3a7" strokeWidth="2" />
        <ellipse cx="270" cy="260" rx="148" ry="116" fill="none" stroke="#f6d4b8" opacity=".55" />
        <path d="M370 210 C447 195 450 258 383 270 L374 247 C416 243 416 218 374 231Z" fill="url(#cup)" stroke="#e8baa0" strokeWidth="3" />
        <path d="M155 209 Q166 325 269 332 Q372 325 385 209Z" fill="url(#cup)" />
        <ellipse cx="270" cy="207" rx="115" ry="93" fill="#fae4c8" stroke="#fff0d7" strokeWidth="4" />
        <ellipse cx="270" cy="207" rx="103" ry="81" fill="url(#coffee)" />
        <ellipse cx="270" cy="207" rx="96" ry="74" fill="none" stroke="#eeb780" strokeWidth="2" opacity=".7" />
        <g fill="#f9dfae">
          <path d="M268 259 C240 238 207 223 211 200 C216 180 246 184 269 207 C291 181 323 179 329 199 C337 223 297 244 268 259Z" />
          <path d="M270 221 C246 200 224 187 230 172 C239 156 260 172 271 185 C284 167 306 157 314 172 C324 189 292 208 270 221Z" />
          <path d="M271 187 C255 172 248 159 256 151 C265 143 271 155 272 161 C278 149 288 144 294 153 C301 166 282 179 271 187Z" />
        </g>
        <g fill="none" stroke="#bd7544" strokeWidth="3.4" strokeLinecap="round">
          <path d="M218 204 Q239 225 267 238 Q296 224 320 204" />
          <path d="M227 193 Q245 213 268 225 Q295 210 313 191" />
          <path d="M236 179 Q250 195 270 207 Q291 193 307 178" />
          <path d="M270 260 Q268 213 273 157" />
        </g>
      </g>
      <g className="art-steam" fill="none" stroke="#f8d7b9" strokeLinecap="round">
        <path d="M229 111 C208 88 253 78 235 49" strokeWidth="3" />
        <path d="M269 98 C248 70 292 57 277 26" strokeWidth="4" />
        <path d="M310 111 C291 89 330 77 319 55" strokeWidth="3" />
      </g>
      <g fill="#f8c69e">
        <path d="M85 119 l3 10 10 3 -10 3 -3 10 -3 -10 -10 -3 10 -3Z" />
        <path d="M454 308 l2 7 7 2 -7 2 -2 7 -2 -7 -7 -2 7 -2Z" />
        <circle cx="440" cy="119" r="3" /><circle cx="102" cy="322" r="3" />
      </g>
    </svg>
  );
}

export default function Home() {
  return (
    <main className="lumi-home">
      <section className="home-hero">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-line" /> THE LUMIÈRE EXPERIENCE</p>
          <h1>A seat at <em>Lumière.</em></h1>
          <p className="hero-description">A little coffee, a lovely table, and time well spent. Discover your café and reserve your place in moments.</p>
          <div className="hero-actions">
            <Link className="lumi-primary" to="/reserve">Reserve a table <span aria-hidden="true">↗</span></Link>
            <Link className="lumi-text-link" to="/bookings">My reservations <span aria-hidden="true">→</span></Link>
          </div>
          <div className="hero-caption"><span className="caption-dot" /> YOUR CAFÉ, YOUR TABLE</div>
        </div>
        <div className="hero-art-panel">
          <div className="art-label"><span>✳</span> CAFÉ STUDIES <span className="art-number">NO. 01</span></div>
          <CoffeeArtwork />
          <div className="art-footer"><span>House blend</span><span>● &nbsp; Lumière</span></div>
        </div>
      </section>
      <section className="home-discover" aria-labelledby="discover-title">
        <div className="section-intro">
          <p className="eyebrow"><span className="eyebrow-line" /> EXPLORE LUMIÈRE</p>
          <h2 id="discover-title">Your visit, beautifully simple.</h2>
        </div>
        <div className="discover-grid">
          {[
            ["01", "Choose a table", "Explore the café floor and pick a spot that suits your group.", "/reserve", "Explore booking"],
            ["02", "Your reservations", "Find your upcoming visits and manage your bookings.", "/bookings", "View bookings"],
            ["03", "Document assistant", "Ask questions about the documents you have added.", "/assistant", "Open assistant"],
          ].map(([number, title, description, path, action]) => (
            <Link className="discover-card" to={path} key={number}>
              <span className="card-number">{number}</span>
              <h3>{title}</h3><p>{description}</p>
              <span className="card-action">{action} <span aria-hidden="true">↗</span></span>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
