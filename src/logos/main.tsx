import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Logo, { LOGOS, LOGO_KEY, OFFICIAL_LOGO, savedLogo } from '../brand/Logo';
import Credit from '../components/Credit';
import '../styles.css';
import './lab.css';

function LogoLab() {
  const [chosen, setChosen] = useState(savedLogo);
  const use = (id: number) => {
    setChosen(id);
    try { localStorage.setItem(LOGO_KEY, String(id)); } catch { /* storage unavailable */ }
  };
  return (
    <main className="lab">
      <header className="lab-head">
        <div>
          <h1>Logo Lab</h1>
          <p>Twelve directions for RACKED. Number 10, Comic Burst, is the official logo. Press <b>Use in game</b> to preview another one in the app.</p>
        </div>
        <a className="btn pri" href="/">Back to game</a>
      </header>
      <section className="lab-grid">
        {LOGOS.map((l) => (
          <article key={l.id} className={`lab-card${chosen === l.id ? ' on' : ''}`}>
            <div className="lab-stage"><Logo id={l.id} animate /></div>
            <div className="lab-meta">
              <div>
                <h2><span className="num">{l.id}</span>{l.name}{l.id === OFFICIAL_LOGO && <span className="official">Official</span>}</h2>
                <p>{l.mood}</p>
                <p className="font">{l.font}</p>
              </div>
              <button className={`btn ${chosen === l.id ? 'pri' : ''}`} onClick={() => use(l.id)} aria-pressed={chosen === l.id}>
                {chosen === l.id ? 'In game' : 'Use in game'}
              </button>
            </div>
          </article>
        ))}
      </section>
      <Credit footer />
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><LogoLab /></StrictMode>);
