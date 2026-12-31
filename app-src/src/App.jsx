import { NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { Casa, Gente, Pino, Sacola, Mais as MaisIcone } from './icones.jsx';
import Inicio from './telas/Inicio.jsx';
import { Catalogo, Perfil, Cadastro } from './telas/Catalogo.jsx';
import { Lugares, Lugar, SugerirLugar } from './telas/Lugares.jsx';
import Achadinhos from './telas/Achadinhos.jsx';
import Mais from './telas/Mais.jsx';
import { registrarVisita } from './dados.js';

const ABAS = [['/', 'Início', Casa], ['/maes', 'Quem faz', Gente], ['/lugares', 'Lugares', Pino], ['/achadinhos', 'Achadinhos', Sacola], ['/mais', 'Mais', MaisIcone]];

export default function App() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); registrarVisita('app' + (pathname.split('/')[1] ? '_' + pathname.split('/')[1] : '_inicio')); }, [pathname]);
  return (
    <>
      <main>
        <Routes>
          <Route path="/" element={<Inicio />} />
          <Route path="/maes" element={<Catalogo />} />
          <Route path="/maes/cadastrar" element={<Cadastro />} />
          <Route path="/maes/:id" element={<Perfil />} />
          <Route path="/lugares" element={<Lugares />} />
          <Route path="/lugares/sugerir" element={<SugerirLugar />} />
          <Route path="/lugares/:id" element={<Lugar />} />
          <Route path="/achadinhos" element={<Achadinhos />} />
          <Route path="/mais" element={<Mais />} />
          <Route path="*" element={<Inicio />} />
        </Routes>
      </main>
      <footer className="abas">
        <nav aria-label="Seções do app">
          {ABAS.map(([to, nome, Icone]) => <NavLink key={to} to={to} end={to === '/'}><Icone />{nome}</NavLink>)}
        </nav>
      </footer>
    </>
  );
}
