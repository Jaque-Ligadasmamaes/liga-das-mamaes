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
