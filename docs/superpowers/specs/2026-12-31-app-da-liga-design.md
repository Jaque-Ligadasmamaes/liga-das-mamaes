# App da Liga — design (resumo)

Documento completo (aprovado pelo Cecells em 31/12/2026): https://claude.ai/artifact/BH8Rdcd2dvcrMGhgLvJiEC

- App instalável (PWA), custo zero, contas da Jaque. React + Vite em `app-src/`, build publicado em `app/` pelo GitHub Pages (branch main, raiz). Mesmo Supabase (projeto hrgvtdfsqtjlfzhsdcnk).
- Vitrine aberta: Catálogo das mães (tabela `negocios`), Guia de lugares kids (nova tabela `lugares`), Achadinhos (`achadinhos` publicados), Café com a Liga (`episodios`).
- Área das membras (fases 2–4): Bora junto, Mapa com check-in anônimo (pin só com 2+ mães, some em 3h), Perguntas (com anônimas), Cineminha (YouTube curado), mini-jogos offline, Minha Família (dados no Google Agenda/Drive da mãe; Drive só `drive.file`).
- Login Google via Supabase Auth (precisa de cliente OAuth criado na conta Google da Liga).
- Identidade: coral #E8746A, petróleo #1F4E5F, mostarda #F2B84B, creme #FFF6EE, fonte Inter.
- Anti-objetivos: expor onde mãe/criança está; spam; trabalho diário que a Jaque não mantém.
