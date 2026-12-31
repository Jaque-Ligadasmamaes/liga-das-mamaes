-- App da Liga: membras, convites, níveis, Bora junto, Mapa, Perguntas e Cantinho Kids.
-- Rodar no SQL Editor do projeto liga-das-mamaes (org "Liga das Mamães"), depois do 011_lugares.sql.

-- ---------- Membras e níveis ----------
create table if not exists public.membras (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nome text not null check (char_length(nome) between 2 and 80),
  email text,
  foto_url text,
  nivel text not null default 'membra' check (nivel in ('membra','fundadora','plus')),
  status text not null default 'pendente' check (status in ('pendente','aprovada','bloqueada')),
  convite text,
  criado_em timestamptz default now()
);
alter table public.membras enable row level security;
drop policy if exists membras_eu on public.membras;
create policy membras_eu on public.membras for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists membras_admin on public.membras;
create policy membras_admin on public.membras for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists membras_admin_del on public.membras;
create policy membras_admin_del on public.membras for delete to authenticated using (public.is_admin());

create table if not exists public.convites (
  codigo text primary key check (char_length(codigo) between 4 and 30),
  nivel text not null default 'membra' check (nivel in ('membra','fundadora','plus')),
  usos_max int not null default 20,
  usos int not null default 0,
  ativo boolean not null default true,
  observacao text,
  criado_em timestamptz default now()
);
alter table public.convites enable row level security;
drop policy if exists convites_admin on public.convites;
create policy convites_admin on public.convites for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Seletor: o que cada nível vê. Módulos: bora, mapa, perguntas, kids, familia.
create table if not exists public.modulos_nivel (
  modulo text not null check (modulo in ('bora','mapa','perguntas','kids','familia')),
  nivel text not null check (nivel in ('visitante','membra','fundadora','plus')),
  liberado boolean not null default false,
  primary key (modulo, nivel)
);
alter table public.modulos_nivel enable row level security;
drop policy if exists modulos_read on public.modulos_nivel;
create policy modulos_read on public.modulos_nivel for select using (true);
drop policy if exists modulos_admin on public.modulos_nivel;
create policy modulos_admin on public.modulos_nivel for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- Começo do teste: tudo liberado só para fundadoras (a Jaque muda no painel).
insert into public.modulos_nivel (modulo, nivel, liberado)
select m, n, (n = 'fundadora' or n = 'plus')
from unnest(array['bora','mapa','perguntas','kids','familia']) m, unnest(array['visitante','membra','fundadora','plus']) n
on conflict do nothing;

create or replace function public.meu_nivel() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select nivel from membras where user_id = auth.uid() and status = 'aprovada'), 'visitante');
$$;
create or replace function public.pode(mod text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or coalesce((select liberado from modulos_nivel where modulo = mod and nivel = public.meu_nivel()), false);
$$;
grant execute on function public.meu_nivel() to anon, authenticated;
grant execute on function public.pode(text) to anon, authenticated;

-- Entrar: com convite fica aprovada na hora; sem convite vira pedido para a Jaque.
create or replace function public.entrar_na_liga(p_nome text, p_codigo text default null) returns json
language plpgsql security definer set search_path = public as $$
declare c convites; u uuid := auth.uid(); atual membras;
begin
  if u is null then raise exception 'Entre com o Google primeiro'; end if;
  select * into atual from membras where user_id = u;
  if atual.status = 'bloqueada' then raise exception 'Acesso bloqueado. Fale com a Jaque.'; end if;
  if p_codigo is not null and length(trim(p_codigo)) > 0 then
    select * into c from convites where upper(codigo) = upper(trim(p_codigo)) and ativo for update;
    if c.codigo is null or c.usos >= c.usos_max then raise exception 'Convite inválido ou esgotado'; end if;
    update convites set usos = usos + 1 where codigo = c.codigo;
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

-- ---------- Bora junto ----------
create table if not exists public.roles_app (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(titulo) between 3 and 120),
  lugar_id uuid references public.lugares(id) on delete set null,
  local_texto text check (char_length(local_texto) <= 120),
  quando timestamptz not null,
  detalhes text check (char_length(detalhes) <= 400),
  criado_por uuid not null default auth.uid() references auth.users(id) on delete cascade,
  criado_em timestamptz default now()
);
alter table public.roles_app enable row level security;
drop policy if exists roles_ver on public.roles_app;
create policy roles_ver on public.roles_app for select to authenticated using (public.pode('bora') and quando > now() - interval '3 hours');
drop policy if exists roles_criar on public.roles_app;
create policy roles_criar on public.roles_app for insert to authenticated with check (public.pode('bora') and criado_por = auth.uid() and quando > now() - interval '1 hour');
drop policy if exists roles_apagar on public.roles_app;
create policy roles_apagar on public.roles_app for delete to authenticated using (criado_por = auth.uid() or public.is_admin());

create table if not exists public.roles_presenca (
  role_id uuid references public.roles_app(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  primary key (role_id, user_id)
);
alter table public.roles_presenca enable row level security;
drop policy if exists presenca_ver on public.roles_presenca;
create policy presenca_ver on public.roles_presenca for select to authenticated using (public.pode('bora'));
drop policy if exists presenca_eu on public.roles_presenca;
create policy presenca_eu on public.roles_presenca for insert to authenticated with check (public.pode('bora') and user_id = auth.uid());
drop policy if exists presenca_sair on public.roles_presenca;
create policy presenca_sair on public.roles_presenca for delete to authenticated using (user_id = auth.uid());

-- Lista de rolês com primeiro nome de quem criou e de quem vai (só membras com acesso veem).
create or replace function public.listar_roles() returns json
language sql stable security definer set search_path = public as $$
  select case when not public.pode('bora') then '[]'::json else coalesce(json_agg(x order by x.quando), '[]') end from (
    select r.id, r.titulo, r.quando, r.detalhes, r.local_texto, r.lugar_id, l.nome lugar_nome,
      split_part(m.nome, ' ', 1) criadora, r.criado_por = auth.uid() minha,
      (select coalesce(json_agg(split_part(mm.nome, ' ', 1)), '[]') from roles_presenca p join membras mm on mm.user_id = p.user_id where p.role_id = r.id) vao,
      exists (select 1 from roles_presenca p where p.role_id = r.id and p.user_id = auth.uid()) eu_vou
    from roles_app r left join lugares l on l.id = r.lugar_id left join membras m on m.user_id = r.criado_por
    where r.quando > now() - interval '3 hours'
  ) x;
$$;
grant execute on function public.listar_roles() to authenticated;

-- ---------- Mapa da Liga (check-in anônimo) ----------
create table if not exists public.checkins (
  id bigint generated always as identity primary key,
  lugar_id uuid not null references public.lugares(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  criado_em timestamptz default now(),
  unique (user_id)
);
alter table public.checkins enable row level security;
drop policy if exists checkins_meu on public.checkins;
create policy checkins_meu on public.checkins for select to authenticated using (user_id = auth.uid());
drop policy if exists checkins_sair on public.checkins;
create policy checkins_sair on public.checkins for delete to authenticated using (user_id = auth.uid());

-- Faz check-in (um por mãe; o novo substitui o anterior). Só em lugares aprovados do Guia.
create or replace function public.fazer_checkin(p_lugar uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pode('mapa') then raise exception 'Sem acesso ao Mapa'; end if;
  if not exists (select 1 from lugares where id = p_lugar and status = 'aprovado') then raise exception 'Lugar fora do Guia'; end if;
  delete from checkins where criado_em < now() - interval '3 hours';
  insert into checkins (lugar_id, user_id) values (p_lugar, auth.uid())
  on conflict (user_id) do update set lugar_id = excluded.lugar_id, criado_em = now();
end $$;
grant execute on function public.fazer_checkin(uuid) to authenticated;

-- Contagem por lugar: só aparece com 2 ou mais mães, nunca nomes. Apaga o que passou de 3h (sem histórico).
create or replace function public.mapa_agora() returns json
language plpgsql security definer set search_path = public as $$
begin
  if not public.pode('mapa') then return '[]'::json; end if;
  delete from checkins where criado_em < now() - interval '3 hours';
  return (select coalesce(json_agg(x), '[]') from (
    select lugar_id, count(*) maes from checkins group by lugar_id having count(*) >= 2) x);
end $$;
grant execute on function public.mapa_agora() to authenticated;

-- ---------- Perguntas da Liga ----------
create table if not exists public.perguntas (
  id uuid primary key default gen_random_uuid(),
  tema text not null default 'geral' check (tema in ('geral','saude','escola','maternidade','rotina','servicos')),
  texto text not null check (char_length(texto) between 10 and 600),
  anonima boolean not null default false,
  autor_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  status text not null default 'ativa' check (status in ('ativa','oculta')),
  criado_em timestamptz default now()
);
create table if not exists public.respostas (
  id uuid primary key default gen_random_uuid(),
  pergunta_id uuid not null references public.perguntas(id) on delete cascade,
  texto text not null check (char_length(texto) between 2 and 800),
  anonima boolean not null default false,
  autor_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  status text not null default 'ativa' check (status in ('ativa','oculta')),
  criado_em timestamptz default now()
);
create table if not exists public.denuncias (
  alvo_tipo text not null check (alvo_tipo in ('pergunta','resposta')),
  alvo_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  criado_em timestamptz default now(),
  primary key (alvo_tipo, alvo_id, user_id)
);
alter table public.perguntas enable row level security;
alter table public.respostas enable row level security;
alter table public.denuncias enable row level security;
-- Leitura só pelas funções abaixo (escondem quem é anônima). Escrita direta com regras:
drop policy if exists perguntas_criar on public.perguntas;
create policy perguntas_criar on public.perguntas for insert to authenticated with check (public.pode('perguntas') and autor_id = auth.uid() and status = 'ativa');
drop policy if exists perguntas_admin on public.perguntas;
create policy perguntas_admin on public.perguntas for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists respostas_criar on public.respostas;
create policy respostas_criar on public.respostas for insert to authenticated with check (public.pode('perguntas') and autor_id = auth.uid() and status = 'ativa');
drop policy if exists respostas_admin on public.respostas;
create policy respostas_admin on public.respostas for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists denuncias_criar on public.denuncias;
create policy denuncias_criar on public.denuncias for insert to authenticated with check (public.pode('perguntas') and user_id = auth.uid());
drop policy if exists denuncias_admin on public.denuncias;
create policy denuncias_admin on public.denuncias for select to authenticated using (public.is_admin());

-- 2 denúncias de mães diferentes ocultam automaticamente (a Jaque revê no painel).
create or replace function public.ocultar_denunciado() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from denuncias where alvo_tipo = new.alvo_tipo and alvo_id = new.alvo_id) >= 2 then
    if new.alvo_tipo = 'pergunta' then update perguntas set status = 'oculta' where id = new.alvo_id;
    else update respostas set status = 'oculta' where id = new.alvo_id; end if;
  end if;
  return new;
end $$;
drop trigger if exists denuncias_ocultar on public.denuncias;
create trigger denuncias_ocultar after insert on public.denuncias for each row execute function public.ocultar_denunciado();

create or replace function public.listar_perguntas() returns json
language sql stable security definer set search_path = public as $$
  select case when not public.pode('perguntas') then '[]'::json else coalesce(json_agg(x order by x.criado_em desc), '[]') end from (
    select p.id, p.tema, p.texto, p.criado_em, p.autor_id = auth.uid() minha,
      case when p.anonima then null else split_part(m.nome, ' ', 1) end autora,
      (select coalesce(json_agg(json_build_object('id', r.id, 'texto', r.texto, 'criado_em', r.criado_em, 'minha', r.autor_id = auth.uid(),
         'autora', case when r.anonima then null else split_part(mr.nome, ' ', 1) end) order by r.criado_em), '[]')
       from respostas r left join membras mr on mr.user_id = r.autor_id where r.pergunta_id = p.id and r.status = 'ativa') respostas
    from perguntas p left join membras m on m.user_id = p.autor_id
    where p.status = 'ativa' order by p.criado_em desc limit 100
  ) x;
$$;
grant execute on function public.listar_perguntas() to authenticated;

-- ---------- Cantinho Kids (vídeos escolhidos pela Jaque) ----------
create table if not exists public.videos_kids (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(titulo) between 2 and 120),
  youtube_id text not null check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  faixa text not null default 'todas' check (faixa in ('todas','0-2','3-6')),
  ordem int not null default 0,
  ativo boolean not null default true,
  criado_em timestamptz default now()
);
alter table public.videos_kids enable row level security;
drop policy if exists videos_ver on public.videos_kids;
create policy videos_ver on public.videos_kids for select using ((ativo and public.pode('kids')) or public.is_admin());
drop policy if exists videos_admin on public.videos_kids;
create policy videos_admin on public.videos_kids for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Login Google do app: a Jaque cola aqui o "ID do cliente" do Google (é público).
insert into public.config (chave, valor) values ('google_client_id', '') on conflict (chave) do nothing;

grant select, insert, update, delete on public.membras, public.convites, public.modulos_nivel, public.roles_app, public.roles_presenca,
  public.checkins, public.perguntas, public.respostas, public.denuncias, public.videos_kids to anon, authenticated;
