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
