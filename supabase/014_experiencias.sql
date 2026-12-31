-- App da Liga: "Como foi" (experiência das mães em cada lugar do Guia).
-- Rodar no SQL Editor depois do 012_app_membras.sql. Pode rodar mais de uma vez.
-- Quem escreve: mãe aprovada. Nada aparece antes da Jaque aprovar no painel.

create table if not exists public.experiencias (
  id uuid primary key default gen_random_uuid(),
  lugar_id uuid not null references public.lugares(id) on delete cascade,
  autor_id uuid not null references public.membras(user_id) on delete cascade,
  voltaria boolean not null,
  texto text not null check (char_length(texto) between 10 and 500),
  status text not null default 'pendente' check (status in ('pendente','aprovada','arquivada')),
  criado_em timestamptz not null default now(),
  unique (lugar_id, autor_id)
);
alter table public.experiencias enable row level security;
drop policy if exists experiencias_minhas on public.experiencias;
create policy experiencias_minhas on public.experiencias for select to authenticated using (autor_id = auth.uid() or public.is_admin());
drop policy if exists experiencias_apagar on public.experiencias;
create policy experiencias_apagar on public.experiencias for delete to authenticated using (autor_id = auth.uid() or public.is_admin());
drop policy if exists experiencias_admin on public.experiencias;
create policy experiencias_admin on public.experiencias for update to authenticated using (public.is_admin()) with check (public.is_admin());
create index if not exists experiencias_status_idx on public.experiencias (status, lugar_id);
revoke all on public.experiencias from anon, authenticated;
grant select, update, delete on public.experiencias to authenticated;

-- Uma por mãe em cada lugar. Mudou o texto, volta para a aprovação.
create or replace function public.contar_experiencia(p_lugar uuid, p_voltaria boolean, p_texto text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.meu_nivel() <> 'visitante') or not exists (select 1 from membras where user_id = auth.uid()) then
    raise exception 'Só mães aprovadas podem contar como foi';
  end if;
  if not exists (select 1 from lugares where id = p_lugar and status = 'aprovado') then raise exception 'Lugar fora do Guia'; end if;
  insert into experiencias (lugar_id, autor_id, voltaria, texto) values (p_lugar, auth.uid(), p_voltaria, trim(p_texto))
  on conflict (lugar_id, autor_id) do update set voltaria = excluded.voltaria, texto = excluded.texto, status = 'pendente', criado_em = now();
end $$;
revoke all on function public.contar_experiencia(uuid, boolean, text) from public, anon;
grant execute on function public.contar_experiencia(uuid, boolean, text) to authenticated;

-- Aprovadas para todo mundo (visitante não vê o nome) e a da própria mãe, mesmo esperando aprovação.
create or replace function public.listar_experiencias(p_lugar uuid) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x order by x.criado_em desc), '[]') from (
    select e.id, e.voltaria, e.texto, e.criado_em, e.status = 'aprovada' publicada,
      coalesce(e.autor_id = auth.uid(), false) minha,
      case when public.is_admin() or public.meu_nivel() <> 'visitante' then split_part(m.nome, ' ', 1) end autora
    from experiencias e join membras m on m.user_id = e.autor_id join lugares l on l.id = e.lugar_id and l.status = 'aprovado'
    where e.lugar_id = p_lugar and (e.status = 'aprovada' or (e.autor_id = auth.uid() and e.status = 'pendente'))
    order by e.criado_em desc limit 100
  ) x;
$$;
revoke all on function public.listar_experiencias(uuid) from public;
grant execute on function public.listar_experiencias(uuid) to anon, authenticated;

select 'Pronto! Comentários ligados.' as resultado;
