import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { Casa, Gente, Pino, Estrela, Coracao } from './icones.jsx';
import Inicio from './telas/Inicio.jsx';
import { Catalogo, Perfil, Cadastro } from './telas/Catalogo.jsx';
import { Lugar, SugerirLugar } from './telas/Lugares.jsx';
import Role from './telas/Role.jsx';
import Achadinhos from './telas/Achadinhos.jsx';
import Perguntas from './telas/Perguntas.jsx';
import Kids from './telas/Kids.jsx';
import Familia from './telas/Familia.jsx';
import Entrar from './telas/Entrar.jsx';
import Mais from './telas/Mais.jsx';
import Ideias from './telas/Ideias.jsx';
import Assistente from './telas/Assistente.jsx';
import { registrarVisita } from './dados.js';
import { SessaoProvider } from './sessao.jsx';

const ABAS = [['/', 'Início', Casa], ['/maes', 'Quem faz', Gente], ['/role', 'Rolê', Pino], ['/kids', 'Kids', Estrela], ['/familia', 'Família', Coracao]];

export default function App() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); registrarVisita('app_' + (pathname.split('/')[1] || 'inicio')); }, [pathname]);
  return (
    <SessaoProvider>
      <main>
        <Routes>
          <Route path="/" element={<Inicio />} />
          <Route path="/maes" element={<Catalogo />} />
          <Route path="/maes/cadastrar" element={<Cadastro />} />
          <Route path="/maes/:id" element={<Perfil />} />
          <Route path="/role" element={<Role />} />
          <Route path="/lugares" element={<Navigate to="/role" replace />} />
          <Route path="/lugares/sugerir" element={<SugerirLugar />} />
          <Route path="/lugares/:id" element={<Lugar />} />
          <Route path="/achadinhos" element={<Achadinhos />} />
          <Route path="/perguntas" element={<Perguntas />} />
          <Route path="/kids" element={<Kids />} />
          <Route path="/familia" element={<Familia />} />
          <Route path="/entrar" element={<Entrar />} />
          <Route path="/mais" element={<Mais />} />
          <Route path="/ideias" element={<Ideias />} />
          <Route path="/assistente" element={<Assistente />} />
          <Route path="*" element={<Inicio />} />
        </Routes>
      </main>
      <footer className="abas">
        <nav aria-label="Seções do app">
          {ABAS.map(([to, nome, Icone]) => <NavLink key={to} to={to} end={to === '/'}><Icone />{nome}</NavLink>)}
        </nav>
      </footer>
    </SessaoProvider>
  );
}
