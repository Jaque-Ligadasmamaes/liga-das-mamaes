import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { sb } from './dados.js';

const Ctx = createContext(null);
export const MODULOS = {
  bora: 'Bora junto', mapa: 'Mapa da Liga', perguntas: 'Perguntas da Liga', kids: 'Cantinho Kids', familia: 'Minha Família', ideias: 'Ideias da Liga',
};
const CONVITE = 'liga:convite';
export const guardarConvite = (c) => { try { c ? localStorage.setItem(CONVITE, c) : localStorage.removeItem(CONVITE); } catch {} };
export const conviteGuardado = () => { try { return localStorage.getItem(CONVITE) || ''; } catch { return ''; } };

export function SessaoProvider({ children }) {
  const [s, setS] = useState({ carregando: true, usuario: null, membra: null, nivel: 'visitante', modulos: [], admin: false });

  const carregar = useCallback(async () => {
    const { data: { session } } = await sb.auth.getSession().catch(() => ({ data: { session: null } }));
    const usuario = session?.user || null;
    const [mods, eu, nivel] = await Promise.all([
      sb.from('modulos_nivel').select('modulo,nivel,liberado').then((r) => r.data || [], () => []),
      usuario ? sb.from('membras').select('*').eq('user_id', usuario.id).maybeSingle().then((r) => r.data, () => null) : null,
      usuario ? sb.rpc('meu_nivel').then((r) => r.data || 'visitante', () => 'visitante') : 'visitante',
    ]);
    const admin = usuario ? await sb.rpc('is_admin').then((r) => !!r.data, () => false) : false;
    setS({ carregando: false, usuario, membra: eu, nivel, modulos: mods, admin });
  }, []);

  useEffect(() => {
    carregar();
    const { data } = sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') carregar(); });
    return () => data.subscription.unsubscribe();
  }, [carregar]);

  const pode = (mod) => s.admin || s.modulos.some((m) => m.modulo === mod && m.nivel === s.nivel && m.liberado);
  const entrarGoogle = () => sb.auth.signInWithOAuth({
    provider: 'google', options: { redirectTo: window.location.origin + window.location.pathname, queryParams: { prompt: 'select_account' } },
  });
  const sair = async () => { await sb.auth.signOut(); carregar(); };
  return <Ctx.Provider value={{ ...s, pode, entrarGoogle, sair, recarregar: carregar }}>{children}</Ctx.Provider>;
}

export const useSessao = () => useContext(Ctx);
