-- Ajustes de entrada e textos das mães. Só cria ou atualiza funções; não apaga nada.

-- Entrar: quem já foi aprovada não gasta outro convite à toa e nunca cai de nível.
create or replace function public.entrar_na_liga(p_nome text, p_codigo text default null) returns json
language plpgsql security definer set search_path = public as $$
declare c convites; u uuid := auth.uid(); atual membras; ordem text[] := array['membra','fundadora','plus'];
begin
  if u is null then raise exception 'Entre com o Google primeiro'; end if;
  select * into atual from membras where user_id = u for update;
  if atual.status = 'bloqueada' then raise exception 'Acesso bloqueado. Fale com a Jaque.'; end if;
  if length(trim(coalesce(p_codigo, ''))) > 0 then
    select * into c from convites where upper(codigo) = upper(trim(p_codigo)) and ativo for update;
    if atual.status = 'aprovada' and (c.codigo is null or array_position(ordem, c.nivel) <= array_position(ordem, atual.nivel)) then
      c := null;
    elsif c.codigo is null or c.usos >= c.usos_max then
      raise exception 'Convite inválido ou esgotado';
    else
      update convites set usos = usos + 1 where codigo = c.codigo;
    end if;
  end if;
  insert into membras (user_id, nome, email, foto_url, nivel, status, convite)
  values (u, left(trim(p_nome), 80), auth.jwt()->>'email', auth.jwt()->'user_metadata'->>'avatar_url',
          coalesce(c.nivel, 'membra'), case when c.codigo is null then 'pendente' else 'aprovada' end, c.codigo)
  on conflict (user_id) do update set nome = excluded.nome,
    nivel = case when c.codigo is null then membras.nivel else excluded.nivel end,
    status = case when c.codigo is null then membras.status else 'aprovada' end,
    convite = coalesce(excluded.convite, membras.convite);
  return (select json_build_object('nivel', nivel, 'status', status) from membras where user_id = u);
end $$;
revoke all on function public.entrar_na_liga(text, text) from public, anon;
grant execute on function public.entrar_na_liga(text, text) to authenticated;

-- Cada mãe pode apagar a própria pergunta ou resposta.
create or replace function public.apagar_meu_texto(p_tipo text, p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  if p_tipo = 'pergunta' then delete from perguntas where id = p_id and autor_id = auth.uid();
  elsif p_tipo = 'resposta' then delete from respostas where id = p_id and autor_id = auth.uid();
  else return false; end if;
  return found;
end $$;
revoke all on function public.apagar_meu_texto(text, uuid) from public, anon;
grant execute on function public.apagar_meu_texto(text, uuid) to authenticated;
