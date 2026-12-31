-- App da Liga: tudo de uma vez (011 + 012 + 013). Cole no SQL Editor e clique em Run.
-- Guia de lugares kids do app da Liga (restaurantes, parques, espaços).
-- Rodar no SQL Editor do projeto liga-das-mamaes (org "Liga das Mamães").
create table if not exists public.lugares (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 2 and 120),
  tipo text not null default 'restaurante' check (tipo in ('restaurante','parque','espaco','outro')),
  cidade text check (char_length(cidade) <= 60),
  endereco text check (char_length(endereco) <= 200),
  descricao text check (char_length(descricao) <= 600),
  comodidades text[] not null default '{}',
  instagram text check (char_length(instagram) <= 80),
  whatsapp text check (char_length(whatsapp) <= 30),
  foto_url text,
  lat double precision,
  lng double precision,
  parceiro boolean not null default false,
  sugerido_por text check (char_length(sugerido_por) <= 80),
  status text not null default 'pendente' check (status in ('pendente','aprovado','arquivado')),
  criado_em timestamptz default now()
);
alter table public.lugares enable row level security;
drop policy if exists lugares_read on public.lugares;
create policy lugares_read on public.lugares for select using (status = 'aprovado' or public.is_admin());
drop policy if exists lugares_suggest on public.lugares;
create policy lugares_suggest on public.lugares for insert to anon, authenticated
  with check (status = 'pendente' and foto_url is null and parceiro = false and cardinality(comodidades) <= 12);
drop policy if exists lugares_admin on public.lugares;
create policy lugares_admin on public.lugares for all to authenticated using (public.is_admin()) with check (public.is_admin());
create index if not exists lugares_status_idx on public.lugares (status, tipo);
grant select, insert, update, delete on public.lugares to anon, authenticated;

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

-- App da Liga: "Ideias da Liga" (receitas por idade e ideias para a escola).
-- Rodar no SQL Editor depois do 012_app_membras.sql. (Não confundir com a tabela "ideias", que é a caixa de ideias da Jaque.)

alter table public.modulos_nivel drop constraint if exists modulos_nivel_modulo_check;
alter table public.modulos_nivel add constraint modulos_nivel_modulo_check check (modulo in ('bora','mapa','perguntas','kids','familia','ideias'));
insert into public.modulos_nivel (modulo, nivel, liberado)
select 'ideias', n, (n in ('fundadora','plus')) from unnest(array['visitante','membra','fundadora','plus']) n
on conflict do nothing;

create table if not exists public.ideias_maes (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('receita','escola')),
  titulo text not null check (char_length(titulo) between 3 and 100),
  resumo text check (char_length(resumo) <= 200),
  idade_min_meses int check (idade_min_meses between 0 and 144),
  alergenos text[] not null default '{}',
  itens text check (char_length(itens) <= 1500),
  passos text check (char_length(passos) <= 3000),
  tempo_min int check (tempo_min between 1 and 600),
  foto_url text,
  emoji text default '✨',
  autor_id uuid default auth.uid() references auth.users(id) on delete set null,
  autora_nome text check (char_length(autora_nome) <= 80),
  status text not null default 'pendente' check (status in ('pendente','aprovada','arquivada')),
  criado_em timestamptz default now()
);
alter table public.ideias_maes enable row level security;
drop policy if exists ideias_maes_ver on public.ideias_maes;
create policy ideias_maes_ver on public.ideias_maes for select using ((status = 'aprovada' and public.pode('ideias')) or autor_id = auth.uid() or public.is_admin());
drop policy if exists ideias_maes_enviar on public.ideias_maes;
create policy ideias_maes_enviar on public.ideias_maes for insert to authenticated
  with check (public.pode('ideias') and autor_id = auth.uid() and status = 'pendente' and cardinality(alergenos) <= 10);
drop policy if exists ideias_maes_admin on public.ideias_maes;
create policy ideias_maes_admin on public.ideias_maes for all to authenticated using (public.is_admin()) with check (public.is_admin());
create index if not exists ideias_maes_status_idx on public.ideias_maes (status, tipo);
grant select, insert, update, delete on public.ideias_maes to anon, authenticated;

-- Fotos das ideias: mães com acesso podem subir só na pasta "ideias/" do bucket público "fotos" (limite de 5 MB do bucket).
do $$ begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'objects') then
    execute 'drop policy if exists fotos_ideias_maes on storage.objects';
    execute $p$create policy fotos_ideias_maes on storage.objects for insert to authenticated
      with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = 'ideias' and public.pode('ideias'))$p$;
  end if;
end $$;

-- 10 ideias para o módulo não começar vazio (a Jaque pode editar ou arquivar no painel).
insert into public.ideias_maes (tipo, titulo, resumo, idade_min_meses, alergenos, itens, passos, tempo_min, emoji, autor_id, autora_nome, status)
select * from (values
  ('receita', 'Papinha de abóbora com frango', 'Primeira papinha salgada, cremosa e sem sal.', 6, '{}'::text[],
   E'1 fatia de abóbora cabotiá\n2 colheres de frango cozido e desfiado\n1 fio de azeite',
   E'Cozinhe a abóbora no vapor até ficar bem macia.\nAmasse com o garfo (não bata no liquidificador, para o bebê aprender a mastigar).\nMisture o frango bem desfiado e o fio de azeite.\nSirva morna, sem sal.', 25, '🎃', null::uuid, 'Equipe da Liga', 'aprovada'),
  ('receita', 'Banana amassada com aveia', 'Lanche da tarde rápido, sem açúcar.', 6, '{aveia}'::text[],
   E'1 banana prata bem madura\n1 colher de sopa de aveia em flocos finos',
   E'Amasse a banana com o garfo.\nMisture a aveia e deixe descansar 2 minutos para amolecer.\nSirva na hora.', 5, '🍌', null, 'Equipe da Liga', 'aprovada'),
  ('receita', 'Panquequinha de banana e ovo', 'Só dois ingredientes, boa para pegar com a mão.', 9, '{ovo}'::text[],
   E'1 banana madura\n1 ovo',
   E'Amasse a banana e misture o ovo batido.\nAqueça uma frigideira antiaderente untada com um pouco de óleo.\nFaça panquecas pequenas, 1 colher de sopa cada, e vire quando firmar.\nDeixe amornar e corte em tiras.', 15, '🥞', null, 'Equipe da Liga', 'aprovada'),
  ('receita', 'Muffin de banana e aveia', 'Bom para a lancheira e congela bem.', 12, '{ovo,aveia}'::text[],
   E'2 bananas maduras\n2 ovos\n1 xícara de aveia em flocos\n1 colher de chá de fermento\nCanela a gosto',
   E'Bata tudo no liquidificador, menos o fermento.\nMisture o fermento com a colher.\nDistribua em forminhas de muffin untadas.\nAsse a 180 °C por uns 20 minutos.', 30, '🧁', null, 'Equipe da Liga', 'aprovada'),
  ('receita', 'Wrap de frango e queijo para a lancheira', 'Enrolado e cortado em rodelas, fácil de comer.', 24, '{trigo,leite}'::text[],
   E'1 pão folha (wrap)\n2 colheres de frango desfiado\n1 fatia de queijo\n1 colher de requeijão',
   E'Espalhe o requeijão no wrap.\nColoque o queijo e o frango.\nEnrole bem apertado e corte em rodelas.\nLeve na lancheira com gelo reutilizável.', 10, '🌯', null, 'Equipe da Liga', 'aprovada'),
  ('escola', 'Cabelo maluco: chafariz colorido', 'Feito em 5 minutos com elásticos.', null::int, '{}'::text[],
   E'Elásticos coloridos pequenos\nGel ou creme de pentear',
   E'Divida o cabelo em vários tufinhos pela cabeça.\nPrenda cada tufo com um elástico de cor diferente, bem no alto.\nPasse gel nas pontas para ficarem espetadas.', 5, '⛲', null, 'Equipe da Liga', 'aprovada'),
  ('escola', 'Cabelo maluco: aranha no coque', 'Coque com patinhas de arame de chenille.', null, '{}'::text[],
   E'4 arames de chenille (pelúcia) pretos\nElástico\nGrampos\n2 olhinhos de artesanato',
   E'Faça um coque no alto da cabeça.\nDobre os arames ao meio e prenda no coque com grampos, 4 de cada lado, como patas.\nCole os olhinhos num pedaço de feltro e prenda na frente do coque.', 10, '🕷️', null, 'Equipe da Liga', 'aprovada'),
  ('escola', 'Fantasia rápida de joaninha', 'Com camiseta vermelha e EVA.', null, '{}'::text[],
   E'Camiseta vermelha\nEVA preto\nTiara\nArame de chenille preto\nFita dupla face',
   E'Recorte bolinhas de EVA preto e cole na camiseta com fita dupla face.\nEnrole dois arames na tiara e faça bolinhas de EVA nas pontas para as antenas.\nSe quiser, faça asas de EVA vermelho presas com elástico nos braços.', 30, '🐞', null, 'Equipe da Liga', 'aprovada'),
  ('escola', 'Lancheira divertida com cortador', 'Sanduíche em formato de estrela ou coração.', null, '{}'::text[],
   E'Cortador de biscoito\nPão de forma\nRecheio que a criança gosta\nFrutas cortadas',
   E'Monte o sanduíche e aperte o cortador no meio.\nGuarde as sobras do pão para fazer farinha de rosca.\nComplete a lancheira com frutas em palitinhos ou bolinhas.', 10, '⭐', null, 'Equipe da Liga', 'aprovada'),
  ('escola', 'Maquete do sistema solar', 'Trabalhinho de escola com bolinhas de isopor.', null, '{}'::text[],
   E'9 bolinhas de isopor de tamanhos diferentes\nTinta guache\nPalitos de churrasco\nBase de isopor ou papelão\nPincel',
   E'Pinte as bolinhas: o Sol amarelo e grande, os planetas nas cores de cada um.\nDeixe secar espetadas nos palitos.\nFixe o Sol numa ponta da base e os planetas em fila, na ordem: Mercúrio, Vênus, Terra, Marte, Júpiter, Saturno, Urano e Netuno.\nEscreva o nome de cada um numa bandeirinha de papel.', 60, '🪐', null, 'Equipe da Liga', 'aprovada')
) v(tipo, titulo, resumo, idade_min_meses, alergenos, itens, passos, tempo_min, emoji, autor_id, autora_nome, status)
where not exists (select 1 from public.ideias_maes where autora_nome = 'Equipe da Liga');
