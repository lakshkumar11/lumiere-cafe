import { useEffect, useRef, useState } from "react";
import { Link, NavLink } from "react-router-dom";

const moreLinks = [
  ["/bookings", "My bookings"],
  ["/menu", "Menu"],
  ["/assistant", "Document assistant"],
  ["/testimonials", "Testimonials"],
  ["/contact-us", "Contact"],
  ["/profile", "Profile"],
  ["/login", "Log in"],
  ["/register", "Register"],
];

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const menu = useRef(null);
  useEffect(() => {
    const close = (event) => {
      if (event.type === "keydown" && event.key === "Escape") setOpen(false);
      if (event.type === "pointerdown" && !menu.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <header className="lumi-header">
      <nav className="lumi-nav" aria-label="Main navigation">
        <Link className="lumi-brand" to="/home" aria-label="Lumière Café home">
          <span className="brand-mark" aria-hidden="true">✳</span>
          <span>Lumière <small>CAFÉ</small></span>
        </Link>
        <div className="nav-main">
          <NavLink to="/home">Home</NavLink>
          <NavLink to="/bookings">Bookings</NavLink>
          <div className="nav-menu" ref={menu}>
            <button type="button" className="menu-trigger" aria-expanded={open} aria-controls="lumi-more" onClick={() => setOpen(!open)}>
              Explore <span aria-hidden="true">⌄</span>
            </button>
            {open && (
              <div className="nav-popover" id="lumi-more">
                {moreLinks.map(([path, label]) => <NavLink key={path} to={path} onClick={() => setOpen(false)}>{label}</NavLink>)}
              </div>
            )}
          </div>
        </div>
        <NavLink className="nav-reserve" to="/reserve">Reserve a table <span aria-hidden="true">↗</span></NavLink>
      </nav>
    </header>
  );
}
