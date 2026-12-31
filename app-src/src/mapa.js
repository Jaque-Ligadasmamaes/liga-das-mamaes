import { useCallback, useEffect, useState } from 'react';
import { sb } from './dados.js';
import { useSessao } from './sessao.jsx';

export function useMapa() {
  const s = useSessao();
  const [contagens, setContagens] = useState({});
  const atualizar = useCallback(async () => {
    if (!s.pode('mapa')) return setContagens({});
    const { data } = await sb.rpc('mapa_agora');
    setContagens(Object.fromEntries((data || []).map((x) => [x.lugar_id, x.maes])));
  }, [s.nivel, s.admin, s.modulos]);
  useEffect(() => { atualizar(); const t = setInterval(atualizar, 60000); return () => clearInterval(t); }, [atualizar]);
  return { contagens, atualizar };
}

