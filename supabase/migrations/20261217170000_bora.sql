-- =============================================================================
-- Bora Instal — área própria no banco (schema "bora")
-- Demandas do departamento
--
-- As regras são as do programa em Python (core/regras.py, campos.py, sugestoes.py e servico.py), na mesma ordem e
-- com as mesmas mensagens. O que mudou:
--   * pessoas, perfis, permissões e exceções vêm da Central;
--   * as obras são as da lista da Central; demanda sem obra = "Geral";
--   * o número de uma demanda excluída não é reaproveitado (o histórico dela continua sendo só dela).
--
-- O site não lê nem grava nas tabelas: só chama as funções do fim deste arquivo (abrir, salvar_demanda...).
-- Nelas, uma demanda é uma "ficha": todos os campos em texto, '' = vazio, com os campos da categoria junto.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Central: permissões que o perfil Gestor não recebe sozinho (ele já faz direto, sem sugerir)
-- -----------------------------------------------------------------------------
alter table central.permissoes add column gestor_escolhe boolean not null default false;

-- o que o cadastro dá à pessoa, mesmo que ela ainda não tenha criado a senha
create function central.permissoes_do_cadastro(p_pessoa uuid, p_sistema text) returns text[]
language sql stable security definer set search_path = central as $$
  select coalesce((
    select array(
      select c.chave
        from permissoes c
        left join excecoes e on e.pessoa_id = a.pessoa_id and e.sistema_id = a.sistema_id and e.permissao = c.chave
       where c.sistema_id = a.sistema_id
         and case e.efeito when 'dar' then true when 'retirar' then false
             else (f.tudo and not c.gestor_escolhe) or c.chave = any (f.permissoes) end
       order by c.ordem)
      from acessos a
      join pessoas p on p.id = a.pessoa_id
      join perfis f on f.id = a.perfil_id
     where a.pessoa_id = p_pessoa and a.sistema_id = p_sistema and p.ativo), '{}')
$$;

create or replace function central.permissoes_de(p_pessoa uuid, p_sistema text) returns text[]
language sql stable security definer set search_path = central as $$
  select case when exists (select 1 from pessoas where id = p_pessoa and ativo and not senha_provisoria)
              then permissoes_do_cadastro(p_pessoa, p_sistema) else '{}' end
$$;
revoke execute on function central.permissoes_do_cadastro(uuid, text) from public;

create schema bora;
grant usage on schema bora to authenticated;
set search_path = bora;
set check_function_bodies = off;      -- as funções se chamam entre si, fora de ordem

-- -----------------------------------------------------------------------------
-- Catálogo de permissões e os perfis
-- -----------------------------------------------------------------------------
insert into central.permissoes (sistema_id, ordem, grupo, chave, rotulo, ajuda) values
  ('bora', 10, 'Telas', 'tela_minhas',    'Ver a tela Minhas demandas', 'Lista as demandas em que a pessoa é a responsável.'),
  ('bora', 11, 'Telas', 'tela_painel',    'Ver o Painel', 'Indicadores, tabela por pessoa e gráficos.'),
  ('bora', 12, 'Telas', 'tela_todas',     'Ver Todas as demandas', 'Lista com filtros. Editar depende das permissões de andamento e cadastro.'),
  ('bora', 13, 'Telas', 'tela_faxina',    'Ver a Faxina', 'Vencidas há mais de 30 dias, sem prazo ou para revisão.'),
  ('bora', 14, 'Telas', 'tela_mapas',     'Ver a tela Mapas', 'Cards de todos os mapas com faróis e filtros. Editar depende das outras permissões.'),
  ('bora', 15, 'Telas', 'tela_anotacoes', 'Ver a tela Minhas anotações', 'Post-its com texto formatado, organizados em cadernos. Cada pessoa vê só as próprias anotações.'),
  ('bora', 20, 'Andamento', 'andamento_proprias', 'Atualizar status, observações e “aguardando quem” das próprias demandas', null),
  ('bora', 21, 'Andamento', 'andamento_todas',    'Atualizar status, observações e “aguardando quem” de qualquer demanda', null),
  ('bora', 22, 'Andamento', 'checkin_proprias',   'Fazer check-in (“Sem mudança”) nas próprias demandas', null),
  ('bora', 23, 'Andamento', 'checkin_todas',      'Fazer check-in (“Sem mudança”) em qualquer demanda', null),
  ('bora', 24, 'Andamento', 'concluir',           'Concluir demanda', 'Vale para as demandas que a pessoa pode atualizar.'),
  ('bora', 25, 'Andamento', 'reabrir',            'Reabrir demanda concluída', 'Vale para as demandas que a pessoa pode atualizar.'),
  ('bora', 26, 'Andamento', 'prazo_proprias',     'Alterar o prazo direto nas próprias demandas', 'Vale também para os campos protegidos (que contam no SLA, como o início previsto). Sem esta permissão, a mudança é feita por sugestão.'),
  ('bora', 27, 'Andamento', 'prazo_todas',        'Alterar o prazo direto em qualquer demanda', 'Vale também para os campos protegidos (como o início previsto).'),
  ('bora', 28, 'Andamento', 'prazo_sem_justificativa', 'Alterar o prazo sem escrever justificativa', null),
  ('bora', 29, 'Andamento', 'prazo_remover',      'Remover o prazo de uma demanda', null),
  ('bora', 30, 'Andamento', 'campos_proprias',    'Preencher os campos da categoria nas próprias demandas', 'Campos extras configurados por categoria (ex.: ID do mapa, disciplina, fornecedores).'),
  ('bora', 31, 'Andamento', 'campos_todas',       'Preencher os campos da categoria em qualquer demanda', null),
  ('bora', 40, 'Cadastro', 'criar',              'Criar demanda direto, sem aprovação (tela Nova demanda)', null),
  ('bora', 41, 'Cadastro', 'duplicar',           'Duplicar uma demanda existente ao criar', null),
  ('bora', 42, 'Cadastro', 'editar_dados',       'Editar título, descrição, obra e categoria', 'Em qualquer demanda.'),
  ('bora', 43, 'Cadastro', 'editar_responsavel', 'Alterar o responsável', 'Em qualquer demanda.'),
  ('bora', 44, 'Cadastro', 'editar_prioridade',  'Alterar a prioridade', 'Em qualquer demanda.'),
  ('bora', 45, 'Cadastro', 'editar_observacoes', 'Editar observações', 'Em qualquer demanda.'),
  ('bora', 46, 'Cadastro', 'corrigir_datas',     'Corrigir datas de início e de conclusão', 'Em qualquer demanda.'),
  ('bora', 47, 'Cadastro', 'editar_etapas',      'Criar e editar as etapas de uma demanda', 'Em qualquer demanda, de qualquer categoria. Marcar uma etapa como feita vale para quem atualiza o andamento da demanda (o responsável, por exemplo).'),
  ('bora', 48, 'Cadastro', 'cancelar',           'Cancelar demanda (e desfazer o cancelamento)', null),
  ('bora', 49, 'Cadastro', 'excluir',            'Excluir demanda de vez', null),
  ('bora', 50, 'Cadastro', 'ver_historico',      'Ver o histórico de alterações de uma demanda', null),
  ('bora', 51, 'Cadastro', 'ser_responsavel',    'Pode ser responsável por demandas', 'Aparece na lista de responsáveis e no Painel.'),
  ('bora', 60, 'Sugestões', 'sugerir_criacao',         'Sugerir a criação de uma demanda', null),
  ('bora', 61, 'Sugestões', 'sugerir_edicao_proprias', 'Sugerir alteração nas próprias demandas', null),
  ('bora', 62, 'Sugestões', 'sugerir_edicao_outras',   'Sugerir alteração nas demandas de outras pessoas', null),
  ('bora', 63, 'Sugestões', 'aprovar_sugestoes',       'Aprovar, aprovar com ajustes ou reprovar sugestões (tela Sugestões)', null),
  ('bora', 70, 'Líder de grupo', 'andamento_grupo',   'Atualizar status, observações e “aguardando quem” das demandas do grupo', 'Grupo = pessoas dos grupos que a pessoa lidera. Inclui concluir e reabrir, se tiver essas permissões.'),
  ('bora', 71, 'Líder de grupo', 'checkin_grupo',     'Fazer check-in (“Sem mudança”) nas demandas do grupo', null),
  ('bora', 72, 'Líder de grupo', 'prazo_grupo',       'Alterar o prazo direto nas demandas do grupo', 'Vale também para os campos protegidos (como o início previsto).'),
  ('bora', 73, 'Líder de grupo', 'campos_grupo',      'Preencher os campos da categoria nas demandas do grupo', null),
  ('bora', 74, 'Líder de grupo', 'editar_grupo',      'Editar título, descrição, obra, categoria, prioridade e observações das demandas do grupo', null),
  ('bora', 75, 'Líder de grupo', 'responsavel_grupo', 'Passar uma demanda do grupo para outra pessoa do grupo', null),
  ('bora', 76, 'Líder de grupo', 'criar_grupo',       'Criar demanda direto para pessoas do grupo (tela Nova demanda)', null),
  ('bora', 77, 'Líder de grupo', 'aprovar_sugestoes_grupo', 'Decidir as sugestões do grupo (tela Sugestões)', 'Novas demandas sugeridas por pessoas do grupo e alterações em demandas do grupo. Pedidos de cancelamento ficam com quem pode cancelar.'),
  ('bora', 80, 'Painel', 'exportar', 'Exportar para Excel', null),
  ('bora', 81, 'Faxina', 'faxina_lote', 'Aplicar ações em lote na Faxina', 'Cada ação também exige a permissão correspondente (concluir, cancelar, prazo).'),
  ('bora', 82, 'Faxina', 'faxina_revisar', 'Marcar como revisada (tirar da Faxina)', null),
  ('bora', 90, 'Configurações', 'config_listas',     'Editar a lista de categorias', 'As obras são da lista do site principal.'),
  ('bora', 91, 'Configurações', 'config_campos',     'Configurar os campos de cada categoria', 'Tipos, opções, condições, obrigatórios e faróis (ex.: campos do Mapa).'),
  ('bora', 92, 'Configurações', 'config_parametros', 'Alterar os parâmetros dos alertas', null),
  ('bora', 93, 'Configurações', 'gerenciar_permissoes', 'Gerenciar os grupos e os líderes', 'Perfis e exceções ficam em Permissões, no site principal.');
update central.permissoes set gestor_escolhe = true
 where sistema_id = 'bora' and chave in ('sugerir_criacao', 'sugerir_edicao_proprias', 'sugerir_edicao_outras');

update central.perfis set permissoes = array['tela_minhas', 'tela_anotacoes', 'tela_mapas', 'andamento_proprias', 'checkin_proprias', 'campos_proprias',
    'concluir', 'reabrir', 'sugerir_criacao', 'sugerir_edicao_proprias', 'ser_responsavel']
 where sistema_id = 'bora' and nome = 'Equipe';
update central.perfis set permissoes = array['tela_painel', 'tela_todas', 'tela_mapas', 'tela_anotacoes', 'exportar'] where sistema_id = 'bora' and nome = 'Visualizador';
update central.perfis set permissoes = array['tela_minhas', 'tela_anotacoes', 'tela_mapas', 'andamento_proprias', 'checkin_proprias', 'campos_proprias',
    'concluir', 'reabrir', 'sugerir_criacao', 'sugerir_edicao_proprias', 'ser_responsavel',
    'andamento_grupo', 'checkin_grupo', 'prazo_grupo', 'campos_grupo', 'editar_grupo', 'responsavel_grupo', 'criar_grupo', 'aprovar_sugestoes_grupo',
    'tela_painel', 'tela_todas', 'tela_faxina', 'exportar', 'ver_historico', 'sugerir_edicao_outras', 'prazo_proprias']
 where sistema_id = 'bora' and nome = 'Líder';

-- =============================================================================
-- Tabelas
-- =============================================================================
create table config (
  chave text primary key,
  valor int not null check (valor > 0)
);
insert into config values ('limite_por_pessoa', 8), ('dias_alerta_amarelo', 4), ('dias_alerta_vermelho', 7), ('dias_vence_em_breve', 3);

create table categorias (
  nome  text primary key check (nome = trim(nome) and nome <> ''),
  ordem int not null,
  ativa boolean not null default true          -- fora da lista, mas ainda usada por demandas antigas
);
insert into categorias (ordem, nome) select o, n from unnest(array['Mapa', 'Orçamento', 'Levantamento', 'Solicitação Material', 'Procedimentos',
  'Estudos', 'Viabilidade', 'Auditoria', 'Nota Fiscal', 'Cadastro Insumos', 'Pedidos', 'Planilha', 'Carta Convite', 'Outros',
  'Folha de pagamento', 'Controle', 'Gestão']) with ordinality x(n, o);

-- Campos extras de cada categoria. "checklist" guarda as etapas padrão (em opcoes) com que a demanda nasce.
create table campos_categoria (
  id          text primary key check (id ~ '^[a-z0-9_]+$'),
  categoria   text not null references categorias on update cascade,
  rotulo      text not null,
  tipo        text not null check (tipo in ('texto', 'numero', 'data', 'lista', 'sim_nao', 'fornecedores', 'checklist')),
  opcoes      text[] not null default '{}',
  ordem       int not null default 0,
  condicoes   jsonb not null default '[]',     -- [{ campo, operador: preenchido|vazio|igual|diferente, valor }]
  efeito      text not null default 'bloquear' check (efeito in ('bloquear', 'esconder')),
  obrigatorio text check (obrigatorio in ('Não Iniciada', 'Em Andamento', 'Em Revisão', 'Bloqueada', 'Concluída')),
  farol       jsonb,                           -- { nome, ate: campo ou "conclusao", amarelo, vermelho }
  ajuda       text not null default '',
  sistema     boolean not null default false,  -- usado pela tela Mapas
  ativo       boolean not null default true,
  protegido   boolean not null default false,  -- conta no SLA: muda direto só quem altera o prazo
  multiplo    boolean not null default false   -- aceita vários valores: "4521, 4522"
);
create index on campos_categoria (categoria, ordem);
insert into campos_categoria (id, categoria, rotulo, tipo, opcoes, ordem, condicoes, efeito, obrigatorio, farol, ajuda, sistema, multiplo) values
  ('mapa_tipo', 'Mapa', 'Tipo do mapa', 'lista', array['Criação', 'Conferência', 'Aditivo', 'Correção'], 1, '[]', 'bloquear', 'Concluída', null, '', true, false),
  ('mapa_plataforma', 'Mapa', 'Plataforma', 'lista', array['SIENGE', 'Frequenza'], 2, '[]', 'bloquear', 'Concluída', null, '', true, false),
  ('mapa_id_frequenza', 'Mapa', 'ID do mapa (Frequenza)', 'numero', '{}', 3, '[{"campo": "mapa_plataforma", "operador": "igual", "valor": "Frequenza"}]', 'esconder', 'Concluída', null,
   'Gerado pelo Frequenza depois que o mapa é criado. Mais de um mapa (ex.: um por torre)? Use o botão + para adicionar outro ID.', true, true),
  ('mapa_disciplina', 'Mapa', 'Disciplina', 'lista', array['Elétrica de canteiro', 'Hidráulica de canteiro', 'Kit PEX', 'Chicote elétrico', 'Quadros', 'Subestação',
   'Barramento blindado (Busway)', 'SPDA', 'SDAI', 'CFTV', 'Gás', 'Climatização', 'Pressurização/Exaustão', 'Irrigação', 'Limpeza de rede', 'Mão de obra/Empreitada'],
   4, '[]', 'bloquear', 'Concluída', null, '', true, false),
  ('mapa_fornecedores', 'Mapa', 'Fornecedores', 'fornecedores', '{}', 5, '[{"campo": "data_inicio", "operador": "preenchido", "valor": ""}]', 'bloquear', null,
   '{"nome": "Fornecedores", "ate": "conclusao", "amarelo": 5, "vermelho": 10}', 'Data preenchida = solicitado / recebido. Libera quando a demanda tem Início real.', true, false),
  ('mapa_enviado_aprovacao', 'Mapa', 'Enviado para aprovação', 'data', '{}', 6, '[]', 'bloquear', null,
   '{"nome": "Aprovação", "ate": "conclusao", "amarelo": 5, "vermelho": 10}', '', true, false);

-- Grupos: cada pessoa em no máximo um; um grupo pode ter vários líderes e uma pessoa pode liderar vários.
create table grupos (
  id   serial primary key,
  nome text not null check (nome = trim(nome) and nome <> '')
);
create unique index grupo_nome_unico on grupos (lower(nome));
create table grupo_pessoas (
  pessoa_id uuid primary key references central.pessoas on delete cascade,
  grupo_id  int not null references grupos on delete cascade
);
create index on grupo_pessoas (grupo_id);
create table grupo_lideres (
  grupo_id  int  not null references grupos on delete cascade,
  pessoa_id uuid not null references central.pessoas on delete cascade,
  primary key (grupo_id, pessoa_id)
);
create index on grupo_lideres (pessoa_id);

create table demandas (
  id                   int primary key,
  titulo               text not null check (titulo <> ''),
  obra_id              int references central.obras,                 -- vazio = Geral
  categoria            text references categorias on update cascade,
  descricao            text not null default '',
  responsavel          uuid references central.pessoas,
  prioridade           text not null default '' check (prioridade in ('', 'Urgente', 'Alta', 'Média', 'Baixa')),
  status               text not null default 'Não Iniciada'
                       check (status in ('Não Iniciada', 'Em Andamento', 'Em Revisão', 'Bloqueada', 'Concluída', 'Cancelada')),
  aguardando_quem      text not null default '',
  prazo                date,
  prazo_original       date,
  qtd_reprogramacoes   int not null default 0,
  data_criacao         date,
  data_inicio_prevista date,
  data_inicio          date,                                         -- início real
  data_conclusao       date,
  ultima_atualizacao   timestamptz,                                  -- vazio = nunca atualizada
  atualizado_por       text not null default '',
  criado_por           text not null default '',
  observacoes          text not null default '',
  revisao              text not null default '',                     -- por que precisa de revisão (Faxina)
  etapas               jsonb check (jsonb_typeof(etapas) = 'array'), -- [{ etapa, feito }]; vazio = valem as etapas padrão
  campos               jsonb not null default '{}',                  -- campos da categoria: { id: valor }
  versao               int not null default 1                        -- sobe a cada gravação: percebe edição ao mesmo tempo
);
create index on demandas (responsavel);
create index on demandas (status);

-- valores como estavam na hora, em texto; "quem" também, porque o registro não muda se a pessoa mudar
create table historico (
  id         bigserial primary key,
  em         timestamptz not null default now(),
  demanda_id int,                                                    -- sem ligação: sobrevive à exclusão da demanda; vazio = acessos e grupos
  quem       text not null,
  campo      text not null,
  antes      text not null default '',
  depois     text not null default ''
);
create index on historico (demanda_id, em desc);

create table sugestoes (
  id                int primary key,
  tipo              text not null check (tipo in ('criacao', 'edicao')),
  demanda_id        int,                                             -- edição: a demanda; criação aprovada: a criada
  autor             uuid not null references central.pessoas,
  criada_em         timestamptz not null default now(),
  atualizada_em     timestamptz not null default now(),
  situacao          text not null default 'Pendente'
                    check (situacao in ('Pendente', 'Aprovada', 'Aprovada com ajustes', 'Reprovada', 'Excluída')),
  valores           jsonb not null default '{}',
  valores_antes     jsonb not null default '{}',
  motivo            text not null default '',
  decidido_por      text not null default '',
  decidido_em       timestamptz,
  comentario        text not null default '',
  valores_aplicados jsonb,
  registro          text not null default '',
  versao            int not null default 1
);
create index on sugestoes (autor);
create unique index uma_pendente_por_demanda on sugestoes (demanda_id) where tipo = 'edicao' and situacao = 'Pendente';

-- =============================================================================
-- Quem é e o que pode
-- =============================================================================
create type usuario as (id uuid, nome text, permissoes text[], equipe uuid[]);   -- equipe = pessoas dos grupos que lidera

create function agora() returns timestamptz language sql stable as $$ select date_trunc('second', now()) $$;
create function hoje() returns date language sql stable set search_path = bora as $$ select (agora() at time zone 'America/Sao_Paulo')::date $$;

create function eu() returns usuario
language plpgsql stable security definer set search_path = bora as $$
declare
  u usuario;
begin
  select p.id, p.nome, central.permissoes_de(p.id, 'bora'),
         array(select g.pessoa_id from grupo_pessoas g join grupo_lideres l on l.grupo_id = g.grupo_id and l.pessoa_id = p.id
                                                      join central.pessoas q on q.id = g.pessoa_id and q.ativo)
    into u.id, u.nome, u.permissoes, u.equipe
    from central.pessoas p where p.id = auth.uid();
  if u.id is null or cardinality(u.permissoes) = 0 then raise exception 'Você não tem acesso ao Bora Instal.'; end if;
  return u;
end $$;

create function pode(u usuario, variadic p text[]) returns boolean
language sql immutable as $$ select coalesce((u).permissoes && p, false) $$;

create function exigir(u usuario, p text, p_mensagem text) returns void
language plpgsql immutable set search_path = bora as $$
begin
  if not pode(u, p) then raise exception '%', p_mensagem; end if;
end $$;

-- alcance de uma permissão: todas as demandas, as próprias ou as do grupo que a pessoa lidera
create function alcance(u usuario, p_responsavel uuid, p_prefixo text) returns boolean
language sql immutable set search_path = bora as $$
  select pode(u, p_prefixo || '_todas')
      or (coalesce(p_responsavel = (u).id, false) and pode(u, p_prefixo || '_proprias'))
      or (coalesce(p_responsavel = any ((u).equipe), false) and pode(u, p_prefixo || '_grupo'))
$$;

create function suas(u usuario) returns text
language sql immutable as $$
  select case when cardinality((u).equipe) > 0 then 'as suas demandas e as do seu grupo' else 'as suas próprias demandas' end
$$;

create function nome_de(p uuid) returns text
language sql stable set search_path = bora as $$ select nome from central.pessoas where id = p $$;

-- pessoas ativas que podem receber demandas, mesmo antes de criarem a senha
create function pode_ser_responsavel(p uuid) returns boolean
language sql stable set search_path = bora as $$ select 'ser_responsavel' = any (central.permissoes_do_cadastro(p, 'bora')) $$;

-- =============================================================================
-- Valores: como cada campo é gravado
-- =============================================================================
create function texto(v jsonb) returns text
language sql immutable as $$ select btrim(coalesce(v #>> '{}', ''), E' \t\r\n ') $$;

create function iso(d date) returns text language sql immutable as $$ select coalesce(to_char(d, 'YYYY-MM-DD'), '') $$;
create function br(d date) returns text language sql immutable as $$ select to_char(d, 'DD/MM/YYYY') $$;

-- aaaa-mm-dd ou dd/mm/aaaa; vazio ou inválido = nulo
create function para_data(t text) returns date
language plpgsql immutable as $$
begin
  if t ~ '^\d{4}-\d{2}-\d{2}([ T]|$)' then return make_date(substr(t, 1, 4)::int, substr(t, 6, 2)::int, substr(t, 9, 2)::int); end if;
  if t ~ '^\d{2}/\d{2}/\d{4}([ T]|$)' then return make_date(substr(t, 7, 4)::int, substr(t, 4, 2)::int, substr(t, 1, 2)::int); end if;
  return null;
exception when datetime_field_overflow then return null;
end $$;

create function titulo_padrao(t text) returns text
language sql immutable as $$ select upper(btrim(regexp_replace(coalesce(t, ''), '[\s ]+', ' ', 'g'))) $$;

create function campos_da_demanda() returns text[]
language sql immutable as $$
  select array['titulo', 'obra', 'categoria', 'descricao', 'responsavel', 'prioridade', 'status', 'aguardando_quem', 'prazo', 'prazo_original',
    'qtd_reprogramacoes', 'data_criacao', 'data_inicio_prevista', 'data_inicio', 'data_conclusao', 'observacoes', 'revisao', 'etapas']
$$;

create function rotulo(p_campo text) returns text
language sql stable set search_path = bora as $$
  select coalesce((select rotulo from campos_categoria where id = p_campo),
    '{"titulo": "Título", "obra": "Obra", "categoria": "Categoria", "descricao": "Descrição", "responsavel": "Responsável", "prioridade": "Prioridade",
      "status": "Status", "aguardando_quem": "Aguardando quem", "prazo": "Prazo", "prazo_original": "Prazo original", "qtd_reprogramacoes": "Reprogramações",
      "data_criacao": "Criada em", "data_inicio_prevista": "Início previsto", "data_inicio": "Início real", "data_conclusao": "Conclusão",
      "observacoes": "Observações", "revisao": "Revisão pendente", "etapas": "Etapas da demanda", "cancelar": "Cancelar a demanda"}'::jsonb ->> p_campo,
    p_campo)
$$;

-- campos da própria demanda
create function normalizar(p_campo text, v jsonb) returns jsonb
language plpgsql stable set search_path = bora as $$
declare
  t text := texto(v);
begin
  if p_campo = 'titulo' then return to_jsonb(titulo_padrao(t)); end if;
  if t = '' then return '""'; end if;
  if p_campo in ('prazo', 'data_inicio_prevista', 'data_inicio', 'data_conclusao') then
    if para_data(t) is null then raise exception 'Data inválida em %: %', rotulo(p_campo), t; end if;
    return to_jsonb(iso(para_data(t)));
  elsif p_campo = 'cancelar' then
    return to_jsonb(case when t in ('sim', 'true') then 'sim' else '' end);
  elsif p_campo = 'obra' then
    if t <> 'geral' and not exists (select 1 from central.obras where id::text = t) then raise exception 'Obra não encontrada.'; end if;
  elsif p_campo = 'categoria' then
    if not exists (select 1 from categorias where nome = t) then raise exception 'Categoria não encontrada: %', t; end if;
  elsif p_campo = 'responsavel' then
    if not exists (select 1 from central.pessoas where id::text = t) then raise exception 'Pessoa não encontrada.'; end if;
  end if;
  return to_jsonb(t);
end $$;

-- campos extras da categoria
create function normalizar_campo(c campos_categoria, v jsonb) returns jsonb
language plpgsql stable set search_path = bora as $$
declare
  t text := texto(v);
  x record;
  saida jsonb := '[]';
  partes text[] := '{}';
  p text;
  s date; r date;
begin
  if c.tipo = 'fornecedores' then
    if jsonb_typeof(v) <> 'array' then return '""'; end if;
    for x in select n, btrim(coalesce(l ->> 'fornecedor', '')) nome, btrim(coalesce(l ->> 'contato', '')) contato, btrim(coalesce(l ->> 'obs', '')) obs,
                    btrim(coalesce(l ->> 'solicitado', '')) solicitado, btrim(coalesce(l ->> 'recebido', '')) recebido
               from jsonb_array_elements(v) with ordinality e(l, n) where jsonb_typeof(l) = 'object' loop
      s := para_data(x.solicitado); r := para_data(x.recebido);
      if (x.solicitado <> '' and s is null) or (x.recebido <> '' and r is null) then raise exception '%, linha %: data inválida.', c.rotulo, x.n; end if;
      continue when x.nome = '' and x.contato = '' and x.obs = '' and s is null and r is null;
      if x.nome = '' then raise exception '%, linha %: escreva o nome do fornecedor.', c.rotulo, x.n; end if;
      if r is not null and s is null then raise exception '%: % tem data de recebido, mas não de solicitado.', c.rotulo, x.nome; end if;
      if r < s then raise exception '%: % foi recebido antes de ser solicitado. Confira as datas.', c.rotulo, x.nome; end if;
      saida := saida || jsonb_build_object('fornecedor', x.nome, 'contato', x.contato, 'solicitado', iso(s), 'recebido', iso(r), 'obs', x.obs);
    end loop;
    return case when saida = '[]' then '""' else saida end;
  end if;
  if c.multiplo then
    foreach p in array regexp_split_to_array(t, '[,;\n]+') loop
      p := btrim(p);
      continue when p = '' or p = any (partes);
      if c.tipo = 'numero' and p !~ '^\d+$' then raise exception '%: use só números.', c.rotulo; end if;
      partes := partes || p;
    end loop;
    return to_jsonb(array_to_string(partes, ', '));
  end if;
  if t = '' then return '""'; end if;
  if c.tipo = 'data' then
    if para_data(t) is null then raise exception 'Data inválida em %: %', c.rotulo, t; end if;
    return to_jsonb(iso(para_data(t)));
  elsif c.tipo = 'numero' and t !~ '^\d+$' then raise exception '%: use só números.', c.rotulo;
  elsif c.tipo = 'sim_nao' and t not in ('Sim', 'Não') then raise exception '%: escolha Sim ou Não.', c.rotulo;
  end if;
  return to_jsonb(t);
end $$;

-- lista: o valor novo precisa ser uma das opções (os antigos ficam)
create function validar_opcao(c campos_categoria, v jsonb) returns void
language plpgsql immutable set search_path = bora as $$
begin
  if c.tipo = 'lista' and texto(v) <> '' and not texto(v) = any (c.opcoes) then
    raise exception '%: “%” não está na lista de opções.', c.rotulo, texto(v);
  end if;
end $$;

-- =============================================================================
-- Etapas: [{ etapa, feito }]. Nulo = nunca gravadas: valem as etapas padrão da categoria. [] = sem etapas.
-- =============================================================================
create function etapas_padrao(p_categoria text) returns jsonb        -- nulo se a categoria não tem etapas padrão
language sql stable set search_path = bora as $$
  select (select coalesce(jsonb_agg(jsonb_build_object('etapa', o, 'feito', false) order by n), '[]') from unnest(c.opcoes) with ordinality x(o, n))
    from campos_categoria c where c.categoria = p_categoria and c.ativo and c.tipo = 'checklist' order by c.ordem, c.rotulo limit 1
$$;

create function normalizar_etapas(v jsonb, p_categoria text) returns jsonb
language sql stable set search_path = bora as $$
  with e as (
    select jsonb_agg(jsonb_build_object('etapa', btrim(l ->> 'etapa'), 'feito', lower(coalesce(l ->> 'feito', '')) in ('true', '1', 'sim', 's', 'x')) order by n) l
      from jsonb_array_elements(case when jsonb_typeof(v) = 'array' then v else '[]' end) with ordinality x(l, n)
     where jsonb_typeof(l) = 'object' and btrim(coalesce(l ->> 'etapa', '')) <> '')
  select coalesce(e.l, case when etapas_padrao(p_categoria) is not null then '[]'::jsonb else 'null'::jsonb end) from e
$$;

create function nomes_etapas(v jsonb) returns text[]
language sql immutable as $$
  select array(select l ->> 'etapa' from jsonb_array_elements(case when jsonb_typeof(v) = 'array' then v else '[]' end) with ordinality x(l, n) order by n)
$$;

-- =============================================================================
-- Campos da categoria: condições e obrigatórios. Um campo que não está valendo conta como vazio para os outros.
-- =============================================================================
create function estado_campo(c campos_categoria, f jsonb, p_visitando text[] default '{}') returns text
language plpgsql stable set search_path = bora as $$
declare
  x record;
  alvo campos_categoria;
  t text;
begin
  for x in select l ->> 'campo' campo, l ->> 'operador' operador, coalesce(l ->> 'valor', '') valor from jsonb_array_elements(c.condicoes) l loop
    t := coalesce(f ->> x.campo, '');
    select * into alvo from campos_categoria where id = x.campo and categoria = c.categoria and ativo;
    if found and not alvo.id = any (p_visitando || c.id) and estado_campo(alvo, f, p_visitando || c.id) <> 'ativo' then t := ''; end if;
    if not (case x.operador when 'preenchido' then t <> '' when 'vazio' then t = '' when 'igual' then t = x.valor when 'diferente' then t <> x.valor else true end) then
      return c.efeito;
    end if;
  end loop;
  return 'ativo';
end $$;

-- apaga o que está bloqueado ou escondido e o que é de outra categoria; arquivados ficam como estão
create function limpar_campos(f jsonb) returns jsonb
language sql stable set search_path = bora as $$
  select f || coalesce((select jsonb_object_agg(c.id, '') from campos_categoria c
     where c.ativo and coalesce(f ->> c.id, '') <> '' and (c.categoria <> f ->> 'categoria' or estado_campo(c, f) <> 'ativo')), '{}')
$$;

-- a ordem do andamento; Bloqueada conta como Em Andamento; Cancelada nunca cobra
create function ordem_status(s text) returns int
language sql immutable as $$ select case s when 'Não Iniciada' then 0 when 'Em Andamento' then 1 when 'Bloqueada' then 1 when 'Em Revisão' then 2 when 'Concluída' then 3 end $$;

create function preenchido(c campos_categoria, f jsonb) returns boolean
language sql stable set search_path = bora as $$
  select case when c.tipo = 'checklist' then
    not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(f -> 'etapas') = 'array' then f -> 'etapas' else coalesce(etapas_padrao(f ->> 'categoria'), '[]') end) l
                 where not (l ->> 'feito')::boolean)
    else coalesce(f ->> c.id, '') <> '' end
$$;

-- obrigatórios neste status que estão valendo e vazios. p_antes: só os que estavam preenchidos nesta outra ficha
create function faltando(f jsonb, p_antes jsonb default null) returns text
language sql stable set search_path = bora as $$
  select string_agg(case when c.tipo = 'checklist' then 'Etapas da demanda (todas feitas)' else c.rotulo end, ', ' order by c.ordem, c.rotulo)
    from campos_categoria c
   where c.categoria = f ->> 'categoria' and c.ativo and ordem_status(f ->> 'status') >= ordem_status(c.obrigatorio)
     and not preenchido(c, f) and estado_campo(c, f) = 'ativo' and (p_antes is null or preenchido(c, p_antes))
$$;

-- =============================================================================
-- Ficha da demanda e histórico
-- =============================================================================
create function ficha(d demandas) returns jsonb
language sql stable set search_path = bora as $$
  select d.campos || jsonb_build_object('id', d.id, 'versao', d.versao,
    'titulo', d.titulo, 'obra', coalesce(d.obra_id::text, 'geral'), 'categoria', coalesce(d.categoria, ''), 'descricao', d.descricao,
    'responsavel', coalesce(d.responsavel::text, ''), 'prioridade', d.prioridade, 'status', d.status, 'aguardando_quem', d.aguardando_quem,
    'prazo', iso(d.prazo), 'prazo_original', iso(d.prazo_original), 'qtd_reprogramacoes', d.qtd_reprogramacoes, 'data_criacao', iso(d.data_criacao),
    'data_inicio_prevista', iso(d.data_inicio_prevista), 'data_inicio', iso(d.data_inicio), 'data_conclusao', iso(d.data_conclusao),
    'ultima_atualizacao', coalesce(to_char(d.ultima_atualizacao at time zone 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS'), ''),
    'atualizado_por', d.atualizado_por, 'criado_por', d.criado_por, 'observacoes', d.observacoes, 'revisao', d.revisao,
    'etapas', case when d.etapas is null then normalizar_etapas(etapas_padrao(d.categoria), d.categoria) else d.etapas end)
$$;

create function anotar(p_demanda int, u usuario, p_campo text, p_antes text default '', p_depois text default '') returns void
language sql set search_path = bora as $$
  insert into historico (em, demanda_id, quem, campo, antes, depois) values (agora(), p_demanda, (u).nome, p_campo, coalesce(p_antes, ''), coalesce(p_depois, ''))
$$;

create function valor_historico(p_campo text, v jsonb) returns text
language sql stable set search_path = bora as $$
  select case when v is null or v = 'null' then ''
              when p_campo = 'responsavel' then coalesce(nome_de(nullif(v #>> '{}', '')::uuid), '')
              when p_campo = 'obra' then coalesce((select nome from central.obras where id::text = v #>> '{}'), 'Geral')
              else v #>> '{}' end
$$;

create function conferir_versao(d demandas, p_versao int) returns void
language plpgsql stable set search_path = bora as $$
begin
  if p_versao is distinct from d.versao then
    raise exception 'A demanda #% foi alterada por % depois que você abriu a tela. Nada foi gravado. Recarreguei os dados: confira e salve de novo.',
      d.id, coalesce(nullif(d.atualizado_por, ''), 'outra pessoa') || coalesce(to_char(d.ultima_atualizacao at time zone 'America/Sao_Paulo', '" em "DD/MM" às "HH24:MI'), '')
      using hint = 'conflito';
  end if;
end $$;

create function buscar(p_id int) returns demandas
language plpgsql set search_path = bora as $$
declare
  d demandas;
begin
  select * into d from demandas where id = p_id for update;
  if not found then raise exception 'Demanda #% não encontrada (pode ter sido excluída).', p_id; end if;
  return d;
end $$;

-- grava a ficha na linha da demanda
create function gravar(p_id int, f jsonb, p_quem text) returns void
language sql set search_path = bora as $$
  update demandas set
    titulo = f ->> 'titulo', obra_id = nullif(f ->> 'obra', 'geral')::int, categoria = nullif(f ->> 'categoria', ''), descricao = f ->> 'descricao',
    responsavel = nullif(f ->> 'responsavel', '')::uuid, prioridade = f ->> 'prioridade', status = f ->> 'status', aguardando_quem = f ->> 'aguardando_quem',
    prazo = nullif(f ->> 'prazo', '')::date, prazo_original = nullif(f ->> 'prazo_original', '')::date, qtd_reprogramacoes = (f ->> 'qtd_reprogramacoes')::int,
    data_inicio_prevista = nullif(f ->> 'data_inicio_prevista', '')::date, data_inicio = nullif(f ->> 'data_inicio', '')::date,
    data_conclusao = nullif(f ->> 'data_conclusao', '')::date, observacoes = f ->> 'observacoes', revisao = f ->> 'revisao',
    etapas = nullif(f -> 'etapas', 'null'),
    campos = coalesce((select jsonb_object_agg(c.id, f -> c.id) from campos_categoria c where coalesce(f ->> c.id, '') <> ''), '{}'),
    ultima_atualizacao = agora(), atualizado_por = p_quem, versao = versao + 1
  where id = p_id
$$;

-- =============================================================================
-- Regras de alteração
-- =============================================================================
-- campos que a pessoa pode alterar direto nesta demanda (os da categoria ficam em campos_travados e alcance 'campos')
create function campos_editaveis(u usuario, p_responsavel uuid) returns text[]
language sql immutable set search_path = bora as $$
  select array(select distinct x from unnest(
       case when alcance(u, p_responsavel, 'andamento') then array['status', 'observacoes', 'aguardando_quem', 'data_inicio', 'etapas'] else '{}' end
    || case when pode(u, 'cancelar')           then array['status'] else '{}' end
    || case when alcance(u, p_responsavel, 'prazo') then array['prazo', 'data_inicio_prevista'] else '{}' end
    || case when pode(u, 'editar_etapas')      then array['etapas'] else '{}' end
    || case when pode(u, 'editar_dados')       then array['titulo', 'descricao', 'obra', 'categoria'] else '{}' end
    || case when pode(u, 'editar_responsavel') then array['responsavel'] else '{}' end
    || case when pode(u, 'editar_prioridade')  then array['prioridade'] else '{}' end
    || case when pode(u, 'editar_observacoes') then array['observacoes'] else '{}' end
    || case when pode(u, 'corrigir_datas')     then array['data_inicio', 'data_conclusao'] else '{}' end
    || case when pode(u, 'faxina_revisar')     then array['revisao'] else '{}' end
    || case when coalesce(p_responsavel = any ((u).equipe), false) then
            case when pode(u, 'editar_grupo')      then array['titulo', 'descricao', 'obra', 'categoria', 'prioridade', 'observacoes'] else '{}' end
         || case when pode(u, 'responsavel_grupo') then array['responsavel'] else '{}' end
       else '{}' end) x)
$$;

-- por que a pessoa não pode mudar o status (nulo = pode)
create function problema_transicao(u usuario, p_responsavel uuid, p_de text, p_para text) returns text
language plpgsql immutable set search_path = bora as $$
begin
  if p_de = p_para then return null; end if;
  if 'Cancelada' in (p_de, p_para) then
    if not pode(u, 'cancelar') then return 'Você não pode cancelar demandas nem desfazer um cancelamento.'; end if;
    if p_para = 'Cancelada' then return null; end if;
  end if;
  if not alcance(u, p_responsavel, 'andamento') then return format('Você só pode mudar o status d%s.', suas(u)); end if;
  if p_para = 'Concluída' and not pode(u, 'concluir') then return 'Você não pode concluir demandas.'; end if;
  if p_de = 'Concluída' and not pode(u, 'reabrir') then return 'Você não pode reabrir demandas concluídas.'; end if;
  return null;
end $$;

create function conferir_permissoes(u usuario, atual jsonb, mud jsonb) returns void
language plpgsql stable set search_path = bora as $$
declare
  v_resp uuid := nullif(atual ->> 'responsavel', '')::uuid;
  v_campos boolean := alcance(u, v_resp, 'campos');
  v_prazo boolean := alcance(u, v_resp, 'prazo');
  v_permitidos text[] := campos_editaveis(u, v_resp);
  v_protegidos constant text[] := array['prazo', 'data_inicio_prevista'];
  v_travados text[] := '{}';
  v_proibidos text[];
  v_nomes text;
  v_problema text;
begin
  if v_campos then
    v_permitidos := v_permitidos || array(select id from campos_categoria where v_prazo or not protegido);
    if not v_prazo then v_travados := array(select id from campos_categoria where protegido); end if;
  end if;
  -- quem conclui pode informar a data real da conclusão junto
  if mud ->> 'status' = 'Concluída' then v_permitidos := v_permitidos || 'data_conclusao'::text; end if;

  v_proibidos := array(select k from jsonb_object_keys(mud) k where not k = any (v_permitidos) order by k collate "C");
  if cardinality(v_proibidos) > 0 then
    select string_agg(rotulo(k), ', ' order by k collate "C") into v_nomes from unnest(v_proibidos) k;
    if v_proibidos <@ (v_travados || v_protegidos) and v_proibidos && v_travados then
      raise exception 'Você não pode mudar % direto. Use Sugerir demanda → Alterar uma demanda.', v_nomes;
    end if;
    if not (cardinality(campos_editaveis(u, v_resp)) > 0 or alcance(u, v_resp, 'checkin') or v_campos)
       or v_proibidos <@ (array['status', 'observacoes', 'aguardando_quem', 'data_inicio'] || array(select id from campos_categoria)) then
      raise exception 'Você só pode atualizar %.', suas(u);
    end if;
    if v_proibidos <@ v_protegidos then
      raise exception 'Você não pode mudar % direto. Use Sugerir demanda → Alterar uma demanda.',
        concat_ws(' nem ', case when 'prazo' = any (v_proibidos) then 'o prazo' end, case when 'data_inicio_prevista' = any (v_proibidos) then 'o início previsto' end);
    end if;
    raise exception 'Você não pode alterar: %.', v_nomes;
  end if;
  if mud ? 'responsavel' and not pode(u, 'editar_responsavel') and not coalesce(nullif(mud ->> 'responsavel', '')::uuid = any ((u).equipe), false) then
    raise exception 'Você só pode passar a demanda para alguém do seu grupo (% não está nele).', coalesce(nome_de(nullif(mud ->> 'responsavel', '')::uuid), 'a pessoa');
  end if;
  if mud ? 'status' then
    v_problema := problema_transicao(u, v_resp, atual ->> 'status', mud ->> 'status');
    if v_problema is not null then raise exception '%', v_problema; end if;
  end if;
end $$;

create function conferir_inicio(f jsonb) returns void
language plpgsql immutable set search_path = bora as $$
declare
  i date := para_data(f ->> 'data_inicio_prevista');
  p date := para_data(f ->> 'prazo');
begin
  if i is null then raise exception 'Informe o início previsto da demanda.'; end if;
  if i > p then raise exception 'O início previsto (%) não pode ser depois do prazo (%).', br(i), br(p); end if;
end $$;

create function conferir_responsavel(f jsonb) returns void
language plpgsql stable set search_path = bora as $$
begin
  if f ->> 'responsavel' = '' then raise exception 'Toda demanda precisa de um responsável.'; end if;
  if not pode_ser_responsavel((f ->> 'responsavel')::uuid) then raise exception '% não pode ser responsável por demandas.', nome_de((f ->> 'responsavel')::uuid); end if;
end $$;

create function fazer_check_in(d demandas, u usuario) returns void
language plpgsql set search_path = bora as $$
begin
  if not alcance(u, d.responsavel, 'checkin') then raise exception 'Você só pode atualizar %.', suas(u); end if;
  update demandas set ultima_atualizacao = agora(), atualizado_por = (u).nome, versao = versao + 1 where id = d.id;
  perform anotar(d.id, u, 'check-in', '', 'Sem mudança');
end $$;

-- Confere só os campos que mudaram e faz as transições automáticas. Se nada mudou, vale como check-in.
create function aplicar(d demandas, p_alteracoes jsonb, u usuario, p_justificativa text default '') returns void
language plpgsql set search_path = bora as $$
declare
  atual jsonb := ficha(d);
  novo jsonb;
  mud jsonb := '{}';
  x record;
  c campos_categoria;
  k text; v jsonb;
  v_falta text;
  v_just text := btrim(coalesce(p_justificativa, ''));
begin
  for x in select key, value from jsonb_each(coalesce(p_alteracoes, '{}')) loop
    k := x.key;
    select * into c from campos_categoria where id = k;
    if k = 'etapas' or c.tipo = 'checklist' then k := 'etapas'; v := normalizar_etapas(x.value, atual ->> 'categoria');
    elsif c.id is not null then v := normalizar_campo(c, x.value);
    elsif k = any (campos_da_demanda()) then
      v := normalizar(k, x.value);
      if k = 'obra' and v = '""' then v := '"geral"'; end if;
    else raise exception 'Campo desconhecido: %', k;
    end if;
    if v is distinct from coalesce(atual -> k, '""') then mud := mud || jsonb_build_object(k, v); end if;
  end loop;

  if mud = '{}' then
    if not alcance(u, d.responsavel, 'checkin') then raise exception 'Nada foi alterado.'; end if;
    perform fazer_check_in(d, u);
    return;
  end if;

  perform conferir_permissoes(u, atual, mud);
  if mud ? 'etapas' and not pode(u, 'editar_etapas') and nomes_etapas(mud -> 'etapas') <> nomes_etapas(atual -> 'etapas') then
    raise exception 'Você pode marcar as etapas feitas, mas não criar, apagar ou renomear etapas.';
  end if;

  novo := atual || mud;
  if mud ? 'status' and ordem_status(novo ->> 'status') is null and novo ->> 'status' <> 'Cancelada' then raise exception 'Status inválido: %', novo ->> 'status'; end if;
  if mud ? 'prioridade' and novo ->> 'prioridade' not in ('Urgente', 'Alta', 'Média', 'Baixa') then raise exception 'Prioridade inválida: %', novo ->> 'prioridade'; end if;
  if mud ? 'titulo' and novo ->> 'titulo' = '' then raise exception 'O título não pode ficar vazio.'; end if;
  if mud ? 'responsavel' then perform conferir_responsavel(novo); end if;
  if mud ? 'data_inicio_prevista' or (mud ? 'prazo' and novo ->> 'data_inicio_prevista' <> '') then perform conferir_inicio(novo); end if;
  if novo ->> 'status' = 'Bloqueada' and novo ->> 'aguardando_quem' = '' then raise exception 'Para marcar como Bloqueada, informe quem está sendo aguardado.'; end if;

  -- início real e conclusão automáticos; vêm antes dos campos da categoria, que podem depender do início real
  if mud ? 'status' then
    if novo ->> 'status' in ('Em Andamento', 'Em Revisão', 'Bloqueada', 'Concluída') and novo ->> 'data_inicio' = '' then
      novo := novo || jsonb_build_object('data_inicio', iso(hoje()));
    end if;
    if novo ->> 'status' = 'Concluída' then
      novo := novo || jsonb_build_object('data_conclusao', coalesce(nullif(mud ->> 'data_conclusao', ''), iso(hoje())));
    elsif atual ->> 'status' = 'Concluída' then
      novo := novo || '{"data_conclusao": ""}';     -- reaberta
    end if;
  end if;
  if novo ->> 'data_conclusao' <> '' and novo ->> 'status' <> 'Concluída' then raise exception 'A data de conclusão só vale para demanda Concluída.'; end if;

  -- campos da categoria: opções, limpeza do que não está valendo e obrigatórios
  for c in select * from campos_categoria where categoria = novo ->> 'categoria' and ativo and mud ? id order by ordem, rotulo loop
    perform validar_opcao(c, novo -> c.id);
  end loop;
  novo := limpar_campos(novo);
  if mud ?| array['status', 'categoria'] then
    v_falta := faltando(novo);
    if v_falta is not null then
      raise exception 'Para %, preencha: %.', case when novo ->> 'status' = 'Concluída' then 'concluir' else 'deixar como ' || (novo ->> 'status') end, v_falta;
    end if;
  else
    v_falta := faltando(novo, atual);
    if v_falta is not null then raise exception '%: obrigatório em demanda %.', v_falta, novo ->> 'status'; end if;
  end if;

  -- prazo: guarda o original, conta reprogramações e exige justificativa
  if mud ? 'prazo' then
    if novo ->> 'prazo' = '' and not pode(u, 'prazo_remover') then raise exception 'Você não pode remover o prazo de uma demanda.'; end if;
    if v_just = '' and not pode(u, 'prazo_sem_justificativa') then raise exception 'Para mudar o prazo, escreva uma justificativa.'; end if;
    if novo ->> 'prazo_original' = '' then novo := novo || jsonb_build_object('prazo_original', case when atual ->> 'prazo' <> '' then atual ->> 'prazo' else novo ->> 'prazo' end); end if;
    if atual ->> 'prazo' <> '' then novo := novo || jsonb_build_object('qtd_reprogramacoes', (atual ->> 'qtd_reprogramacoes')::int + 1); end if;
  end if;

  insert into historico (em, demanda_id, quem, campo, antes, depois)
  select agora(), d.id, (u).nome, y.nome, valor_historico(y.campo, atual -> y.campo), valor_historico(y.campo, novo -> y.campo)
    from (select a campo, a nome, 0 bloco, n ordem, '' cat, '' rot from unnest(campos_da_demanda()) with ordinality z(a, n)
          union all select id, rotulo, 1, ordem, categoria, rotulo from campos_categoria) y
   where coalesce(novo -> y.campo, '""') is distinct from coalesce(atual -> y.campo, '""')
   order by y.bloco, y.cat, y.ordem, y.rot;
  if mud ? 'prazo' and v_just <> '' then perform anotar(d.id, u, 'justificativa_prazo', '', v_just); end if;
  perform gravar(d.id, novo, (u).nome);
end $$;

-- =============================================================================
-- Demanda nova
-- =============================================================================
-- confere e devolve a ficha pronta (Não Iniciada)
create function montar_nova(p jsonb, u usuario) returns jsonb
language plpgsql stable set search_path = bora as $$
declare
  f jsonb := '{}';
  k text;
  c campos_categoria;
  v_padrao jsonb;
  v_falta text;
begin
  foreach k in array array['titulo', 'obra', 'categoria', 'descricao', 'responsavel', 'prioridade', 'observacoes', 'prazo', 'data_inicio_prevista'] loop
    f := f || jsonb_build_object(k, normalizar(k, p -> k));
  end loop;
  v_padrao := etapas_padrao(f ->> 'categoria');
  if p ? 'etapas' then
    f := f || jsonb_build_object('etapas', normalizar_etapas(p -> 'etapas', f ->> 'categoria'));
    if nomes_etapas(f -> 'etapas') <> nomes_etapas(v_padrao) and not pode(u, 'editar_etapas') then
      raise exception 'Você não pode criar ou mudar as etapas da demanda.';
    end if;
  else
    f := f || jsonb_build_object('etapas', normalizar_etapas(v_padrao, f ->> 'categoria'));
  end if;
  for c in select * from campos_categoria where categoria = f ->> 'categoria' and ativo and tipo <> 'checklist' and p ? id order by ordem, rotulo loop
    f := f || jsonb_build_object(c.id, normalizar_campo(c, p -> c.id));
    perform validar_opcao(c, f -> c.id);
  end loop;

  if f ->> 'titulo' = '' then raise exception 'Informe o título da demanda.'; end if;
  perform conferir_responsavel(f);
  if f ->> 'prioridade' not in ('Urgente', 'Alta', 'Média', 'Baixa') then raise exception 'Escolha a prioridade.'; end if;
  perform conferir_inicio(f);

  f := f || jsonb_build_object('status', 'Não Iniciada', 'aguardando_quem', '', 'data_inicio', '', 'data_conclusao', '', 'revisao', '',
                               'qtd_reprogramacoes', 0, 'prazo_original', f ->> 'prazo', 'obra', coalesce(nullif(f ->> 'obra', ''), 'geral'));
  f := limpar_campos(f);
  v_falta := faltando(f);
  if v_falta is not null then raise exception 'Preencha: %.', v_falta; end if;
  return f;
end $$;

create function inserir(f jsonb, u usuario, p_campo text default 'criação', p_autor text default null) returns int
language plpgsql set search_path = bora as $$
declare
  v_id int;
begin
  perform pg_advisory_xact_lock(hashtext('bora.demandas'));      -- um número por vez
  select greatest(coalesce((select max(id) from demandas), 0), coalesce((select max(demanda_id) from historico), 0)) + 1 into v_id;
  insert into demandas (id, titulo, data_criacao, criado_por, versao) values (v_id, f ->> 'titulo', hoje(), coalesce(p_autor, (u).nome), 0);
  perform gravar(v_id, f, (u).nome);
  perform anotar(v_id, u, p_campo, '', f ->> 'titulo');
  return v_id;
end $$;

create function conferir_criar(u usuario, p jsonb) returns void
language plpgsql stable set search_path = bora as $$
declare
  v_resp text := texto(p -> 'responsavel');
begin
  if pode(u, 'criar') then return; end if;
  perform exigir(u, 'criar_grupo', 'Você não pode criar demandas direto. Use Sugerir demanda.');
  if v_resp <> '' and v_resp <> (u).id::text and not v_resp = any ((u).equipe::text[]) then
    raise exception 'Você só pode criar demandas para pessoas do seu grupo (% não está nele).',
      coalesce((select nome from central.pessoas where id::text = v_resp), 'a pessoa');
  end if;
end $$;

-- =============================================================================
-- Sugestões
-- =============================================================================
create function registrar(p_registro text, p_texto text) returns text
language sql stable set search_path = bora as $$
  select concat_ws(E'\n', nullif(p_registro, ''), to_char(agora() at time zone 'America/Sao_Paulo', '[DD/MM/YYYY HH24:MI] ') || p_texto)
$$;

-- só o que foi preenchido; título e início previsto são obrigatórios
create function proposta_criacao(p jsonb) returns jsonb
language plpgsql stable set search_path = bora as $$
declare
  f jsonb := '{}';
  k text;
  c campos_categoria;
begin
  foreach k in array array['titulo', 'obra', 'categoria', 'descricao', 'data_inicio_prevista', 'prazo', 'prioridade', 'responsavel'] loop
    f := f || jsonb_build_object(k, normalizar(k, p -> k));
  end loop;
  if f ->> 'titulo' = '' then raise exception 'Informe o título da demanda.'; end if;
  if f ->> 'data_inicio_prevista' = '' then raise exception 'Informe o início previsto da demanda.'; end if;
  if f ->> 'prioridade' not in ('', 'Urgente', 'Alta', 'Média', 'Baixa') then raise exception 'Prioridade inválida: %', f ->> 'prioridade'; end if;
  for c in select * from campos_categoria where categoria = f ->> 'categoria' and ativo and tipo <> 'checklist' and p ? id order by ordem, rotulo loop
    f := f || jsonb_build_object(c.id, normalizar_campo(c, p -> c.id));
    perform validar_opcao(c, f -> c.id);
  end loop;
  f := limpar_campos(f);
  return (select jsonb_object_agg(key, value) from jsonb_each(f) where value <> '""');
end $$;

-- { proposta, antes }: só os campos que mudam. Dos campos da categoria, entram os protegidos (os outros se mudam direto).
create function proposta_edicao(d demandas, p jsonb) returns jsonb
language plpgsql stable set search_path = bora as $$
declare
  atual jsonb := ficha(d);
  nova jsonb := '{}';
  antes jsonb := '{}';
  k text; v jsonb; a jsonb;
  c campos_categoria;
begin
  foreach k in array array['titulo', 'obra', 'categoria', 'descricao', 'data_inicio_prevista', 'prazo', 'prioridade', 'responsavel', 'cancelar'] loop
    continue when not p ? k;
    v := normalizar(k, p -> k);
    if k = 'obra' and v = '""' then v := '"geral"'; end if;
    a := coalesce(atual -> k, '""');
    if v <> a then nova := nova || jsonb_build_object(k, v); antes := antes || jsonb_build_object(k, a); end if;
  end loop;
  for c in select * from campos_categoria where categoria = d.categoria and ativo and protegido and tipo <> 'checklist' and p ? id order by ordem, rotulo loop
    v := normalizar_campo(c, p -> c.id);
    perform validar_opcao(c, v);
    a := coalesce(atual -> c.id, '""');
    if v <> a then nova := nova || jsonb_build_object(c.id, v); antes := antes || jsonb_build_object(c.id, a); end if;
  end loop;
  if nova = '{}' then raise exception 'Nenhum campo foi alterado. Mude pelo menos um campo para sugerir.'; end if;
  if nova ->> 'titulo' = '' then raise exception 'O título não pode ficar vazio.'; end if;
  if nova ->> 'data_inicio_prevista' = '' then raise exception 'O início previsto não pode ficar vazio.'; end if;
  if nova ->> 'responsavel' = '' then raise exception 'Toda demanda precisa de um responsável.'; end if;
  if nova ? 'prioridade' and nova ->> 'prioridade' not in ('Urgente', 'Alta', 'Média', 'Baixa') then raise exception 'Escolha uma prioridade válida.'; end if;
  return jsonb_build_object('proposta', nova, 'antes', antes);
end $$;

create function preparar_edicao(p_demanda int, p jsonb, u usuario, p_exceto int default 0) returns jsonb
language plpgsql stable set search_path = bora as $$
declare
  d demandas;
  s sugestoes;
begin
  select * into d from demandas where id = p_demanda;
  if not found then raise exception 'Demanda #% não encontrada (pode ter sido excluída).', p_demanda; end if;
  if d.status in ('Concluída', 'Cancelada') then raise exception 'Só dá para sugerir alterações em demandas abertas.'; end if;
  if not pode(u, case when d.responsavel = (u).id then 'sugerir_edicao_proprias' else 'sugerir_edicao_outras' end) then
    raise exception 'Você não pode sugerir alterações nesta demanda.';
  end if;
  select * into s from sugestoes where demanda_id = p_demanda and tipo = 'edicao' and situacao = 'Pendente' and id <> p_exceto;
  if found then raise exception 'A demanda #% já tem uma sugestão pendente (#%, de %). Espere o gestor decidir.', p_demanda, s.id, nome_de(s.autor); end if;
  return proposta_edicao(d, p);
end $$;

create function exigir_motivo(p text) returns text
language plpgsql immutable as $$
begin
  if btrim(coalesce(p, '')) = '' then raise exception 'Escreva o motivo da alteração.'; end if;
  return btrim(p);
end $$;

create function nova_sugestao(u usuario, p_tipo text, p_valores jsonb, p_antes jsonb default '{}', p_demanda int default null, p_motivo text default '') returns int
language plpgsql set search_path = bora as $$
declare
  v_id int;
begin
  perform pg_advisory_xact_lock(hashtext('bora.sugestoes'));
  select coalesce(max(id), 0) + 1 into v_id from sugestoes;
  insert into sugestoes (id, tipo, demanda_id, autor, criada_em, atualizada_em, valores, valores_antes, motivo, registro)
  values (v_id, p_tipo, p_demanda, (u).id, agora(), agora(), p_valores, p_antes, p_motivo, registrar('', format('Enviada por %s.', (u).nome)));
  return v_id;
end $$;

create function buscar_sugestao(p_id int) returns sugestoes
language plpgsql set search_path = bora as $$
declare
  s sugestoes;
begin
  select * into s from sugestoes where id = p_id for update;
  if not found then raise exception 'Sugestão #% não encontrada.', p_id; end if;
  return s;
end $$;

create function conferir_versao_sugestao(s sugestoes, p_versao int) returns void
language plpgsql immutable as $$
begin
  if p_versao is distinct from s.versao then
    raise exception 'A sugestão #% mudou depois que você abriu a tela. Nada foi gravado. Recarreguei os dados: confira e tente de novo.', s.id using hint = 'conflito';
  end if;
end $$;

create function exigir_autor(s sugestoes, u usuario) returns void
language plpgsql immutable as $$
begin
  if s.autor <> (u).id then raise exception 'Só quem fez a sugestão pode alterá-la ou excluí-la.'; end if;
  if s.situacao not in ('Pendente', 'Reprovada') then raise exception 'Esta sugestão já foi % e não pode mais ser alterada.', lower(s.situacao); end if;
end $$;

-- quem aprova todas, ou o líder: demanda nova sugerida por alguém do grupo, ou alteração numa demanda do grupo
create function decidivel(u usuario, s sugestoes) returns boolean
language sql stable set search_path = bora as $$
  select pode(u, 'aprovar_sugestoes') or (pode(u, 'aprovar_sugestoes_grupo') and
    case when s.tipo = 'criacao' then s.autor = any ((u).equipe)
         else exists (select 1 from demandas d where d.id = s.demanda_id and d.responsavel = any ((u).equipe)) end)
$$;

create function pendente_para_decidir(p_id int, u usuario, p_versao int) returns sugestoes
language plpgsql set search_path = bora as $$
declare
  s sugestoes;
begin
  if not pode(u, 'aprovar_sugestoes', 'aprovar_sugestoes_grupo') then raise exception 'Você não pode decidir sugestões.'; end if;
  s := buscar_sugestao(p_id);
  if not decidivel(u, s) then raise exception 'A sugestão #% não é do seu grupo: quem decide é um gestor.', s.id; end if;
  perform conferir_versao_sugestao(s, p_versao);
  if s.situacao <> 'Pendente' then raise exception 'A sugestão #% não está mais pendente (%).', s.id, lower(s.situacao); end if;
  return s;
end $$;

-- o que o líder não pode aprovar
create function conferir_lider(u usuario, s sugestoes, f jsonb) returns void
language plpgsql stable set search_path = bora as $$
declare
  v_resp uuid := nullif(f ->> 'responsavel', '')::uuid;
begin
  if pode(u, 'aprovar_sugestoes') then return; end if;
  if s.tipo = 'criacao' then
    if not coalesce(v_resp = any ((u).equipe) or v_resp = (u).id, false) then
      raise exception 'Como líder, você só aprova demandas novas para pessoas do seu grupo. Ajuste o responsável ou deixe a sugestão para um gestor.';
    end if;
  elsif not v_resp = any ((u).equipe) then
    raise exception 'Esta sugestão passa a demanda para %, que não está no seu grupo. Ajuste o responsável ou deixe a sugestão para um gestor.', nome_de(v_resp);
  elsif f ->> 'cancelar' = 'sim' and not pode(u, 'cancelar') then
    raise exception 'Pedido de cancelamento: só quem pode cancelar demandas decide. Deixe a sugestão para um gestor.';
  end if;
end $$;

-- =============================================================================
-- O que o site chama
-- =============================================================================
create function salvar_demanda(p_id int, p_alteracoes jsonb, p_versao int, p_justificativa text default '') returns void
language plpgsql security definer set search_path = bora as $$
declare
  u usuario := eu();
  d demandas := buscar(p_id);
begin
  perform conferir_versao(d, p_versao);
  perform aplicar(d, p_alteracoes, u, p_justificativa);
end $$;

create function sem_mudanca(p_id int, p_versao int) returns void
language plpgsql security definer set search_path = bora as $$
declare
  u usuario := eu();
  d demandas := buscar(p_id);
begin
  perform conferir_versao(d, p_versao);
  perform fazer_check_in(d, u);
end $$;

-- Atualização rápida. p_itens: [{ id, versao, alteracoes }]; alteracoes nulo = "Sem mudança".
-- Cada uma segue as regras de salvar uma por uma: as que dão erro ficam de fora e as outras são gravadas.
create function salvar_varias(p_itens jsonb) returns jsonb
language plpgsql security definer set search_path = bora as $$
declare
  u usuario := eu();
  x record;
  d demandas;
  v_dica text;
  v_gravadas jsonb := '[]'; v_conflitos jsonb := '[]'; v_erros jsonb := '{}';
begin
  for x in select (i ->> 'id')::int id, (i ->> 'versao')::int versao, i -> 'alteracoes' alteracoes from jsonb_array_elements(p_itens) i loop
    begin
      d := buscar(x.id);
      perform conferir_versao(d, x.versao);
      if jsonb_typeof(x.alteracoes) = 'object' then perform aplicar(d, x.alteracoes, u); else perform fazer_check_in(d, u); end if;
      v_gravadas := v_gravadas || to_jsonb(x.id);
    exception when raise_exception then
      get stacked diagnostics v_dica = pg_exception_hint;
      if v_dica = 'conflito' then v_conflitos := v_conflitos || to_jsonb(x.id); else v_erros := v_erros || jsonb_build_object(x.id, sqlerrm); end if;
    end;
  end loop;
  return jsonb_build_object('gravadas', v_gravadas, 'conflitos', v_conflitos, 'erros', v_erros);
end $$;

create function criar_demanda(p jsonb) returns int
language plpgsql security definer set search_path = bora as $$
declare
  u usuario := eu();
begin
  perform conferir_criar(u, p);
  return inserir(montar_nova(p, u), u);
end $$;

-- todas de uma vez, ou nenhuma: qualquer linha com problema bloqueia o lote
create function criar_varias(p_lista jsonb) returns int[]
language plpgsql security definer set search_path = bora as $$
declare
  u usuario := eu();
  x record;
  v_titulo text;
  v_erros text[] := '{}';
  v_ids int[] := '{}';
begin
  if jsonb_array_length(p_lista) = 0 then raise exception 'Adicione pelo menos uma linha.'; end if;
  if jsonb_array_length(p_lista) > 40 then raise exception 'Crie no máximo 40 demandas por vez (há % linhas).', jsonb_array_length(p_lista); end if;
  for x in select l, n from jsonb_array_elements(p_lista) with ordinality e(l, n) loop
    begin
      perform conferir_criar(u, x.l);
      v_ids := v_ids || inserir(montar_nova(x.l, u), u);
    exception when raise_exception then
      v_titulo := titulo_padrao(x.l ->> 'titulo');
      v_erros := v_erros || format('- Linha %s%s: %s', x.n, case when v_titulo <> '' then format(' (%s)', v_titulo) else '' end, sqlerrm);
    end;
  end loop;
  if cardinality(v_erros) > 0 then
    raise exception E'Nada foi criado. Corrija as linhas abaixo e tente de novo:\n\n%', array_to_string(v_erros, E'\n');
  end if;
  return v_ids;
end $$;

create function excluir_demanda(p_id int, p_versao int) returns void
language plpgsql security definer set search_path = bora as $$
declare
  u usuario := eu();
  d demandas;
begin
  perform exigir(u, 'excluir', 'Você não pode excluir demandas.');
  d := buscar(p_id);
  perform conferir_versao(d, p_versao);
  delete from demandas where id = p_id;
  perform anotar(p_id, u, 'exclusão', d.titulo, '');
end $$;

create function historico_da_demanda(p_id int) returns jsonb
language plpgsql stable security definer set search_path = bora as $$
begin
  perform exigir(eu(), 'ver_historico', 'Você não pode ver o histórico.');
  return (select coalesce(jsonb_agg(jsonb_build_object('em', em, 'quem', quem, 'campo', campo, 'antes', antes, 'depois', depois) order by em desc, id), '[]')
            from historico where demanda_id = p_id);
end $$;

create function sugerir_criacao(p jsonb) returns int
language plpgsql security definer set search_path = bora as $$
declare
  u usuario := eu();
begin
  perform exigir(u, 'sugerir_criacao', 'Você não pode sugerir demandas novas.');
  return nova_sugestao(u, 'criacao', proposta_criacao(p));
end $$;

create function sugerir_edicao(p_demanda int, p jsonb, p_motivo text) returns int
language plpgsql security definer set search_path = bora as $$
declare
  u usuario := eu();
  v_motivo text := exigir_motivo(p_motivo);
  r jsonb := preparar_edicao(p_demanda, p, u);
begin
  return nova_sugestao(u, 'edicao', r -> 'proposta', r -> 'antes', p_demanda, v_motivo);
end $$;

-- o autor muda a pendente, ou corrige e reenvia a reprovada (volta a ficar pendente)
create function editar_sugestao(p_id int, p jsonb, p_motivo text, p_versao int) returns void
language plpgsql security definer set search_path = bora as $$
declare
  u usuario := eu();
  s sugestoes := buscar_sugestao(p_id);
  r jsonb;
begin
  perform exigir_autor(s, u);
  perform conferir_versao_sugestao(s, p_versao);
  if s.tipo = 'edicao' then
    perform exigir_motivo(p_motivo);
    r := preparar_edicao(s.demanda_id, p, u, s.id);      -- compara com a demanda de agora
  else
    perform exigir(u, 'sugerir_criacao', 'Você não pode sugerir demandas novas.');
    r := jsonb_build_object('proposta', proposta_criacao(p), 'antes', '{}'::jsonb);
  end if;
  update sugestoes set valores = r -> 'proposta', valores_antes = r -> 'antes', motivo = btrim(coalesce(p_motivo, '')), atualizada_em = agora(),
    situacao = 'Pendente', decidido_por = '', decidido_em = null, comentario = '', versao = versao + 1,
    registro = registrar(registro, case when s.situacao = 'Reprovada' then 'Corrigida e reenviada.' else 'Editada pelo autor.' end)
  where id = s.id;
end $$;

create function excluir_sugestao(p_id int, p_versao int) returns void
language plpgsql security definer set search_path = bora as $$
declare
  u usuario := eu();
  s sugestoes := buscar_sugestao(p_id);
begin
  perform exigir_autor(s, u);
  perform conferir_versao_sugestao(s, p_versao);
  update sugestoes set situacao = 'Excluída', atualizada_em = agora(), versao = versao + 1, registro = registrar(registro, 'Excluída pelo autor.') where id = s.id;
end $$;

-- p_ajustes nulo = como veio; senão, o que ficou no formulário de ajustes
create function aprovar_sugestao(p_id int, p_versao int, p_ajustes jsonb default null, p_comentario text default '', p_confirmar_conflito boolean default false) returns void
language plpgsql security definer set search_path = bora as $$
declare
  u usuario := eu();
  s sugestoes := pendente_para_decidir(p_id, u, p_versao);
  -- quem aprova autoriza a mudança inteira: aplica com todas as permissões
  a usuario := row((u).id, (u).nome, array(select chave from central.permissoes where sistema_id = 'bora'), '{}'::uuid[]);
  d demandas;
  f jsonb;
  mudam jsonb;
  v_origem text := format('sugestão #%s de %s', s.id, nome_de(s.autor));
  v_conflitos text;
  v_comentario text := btrim(coalesce(p_comentario, ''));
  v_situacao text;
begin
  if s.tipo = 'criacao' then
    f := proposta_criacao(coalesce(p_ajustes, s.valores));
    perform conferir_lider(u, s, f);
    s.demanda_id := inserir(montar_nova(f, a), a, format('criação (%s)', v_origem), nome_de(s.autor));
  else
    d := buscar(s.demanda_id);
    select string_agg(rotulo(key), ', ') into v_conflitos from jsonb_each(s.valores_antes)
     where key <> 'cancelar' and coalesce(ficha(d) -> key, '""') <> value;
    if v_conflitos is not null and not p_confirmar_conflito then
      raise exception 'A demanda #% mudou depois da sugestão (%). Confira os valores e confirme para aplicar mesmo assim.', d.id, v_conflitos;
    end if;
    f := case when p_ajustes is null then s.valores else proposta_edicao(d, p_ajustes) -> 'proposta' end;
    perform conferir_lider(u, s, f);
    select coalesce(jsonb_object_agg(key, value), '{}') into mudam
      from jsonb_each((f - 'cancelar') || case when f ->> 'cancelar' = 'sim' then '{"status": "Cancelada"}' else '{}' end::jsonb)
     where value <> coalesce(ficha(d) -> key, '""');
    if mudam <> '{}' then
      perform aplicar(d, mudam, a, v_origem || ': ' || s.motivo);
      perform anotar(d.id, u, 'sugestão aprovada', '', v_origem);
    end if;
  end if;
  v_situacao := case when f <> s.valores then 'Aprovada com ajustes' else 'Aprovada' end;
  update sugestoes set situacao = v_situacao, demanda_id = s.demanda_id, decidido_por = (u).nome, decidido_em = agora(), comentario = v_comentario,
    valores_aplicados = f, atualizada_em = agora(), versao = versao + 1,
    registro = registrar(registro, v_situacao || ' por ' || (u).nome || case when v_comentario <> '' then ': ' || v_comentario else '.' end)
  where id = s.id;
end $$;

create function reprovar_sugestao(p_id int, p_versao int, p_motivo text) returns void
language plpgsql security definer set search_path = bora as $$
declare
  u usuario := eu();
  s sugestoes;
  v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  if v_motivo = '' then raise exception 'Para reprovar, escreva o motivo. Ele volta para quem fez a sugestão.'; end if;
  s := pendente_para_decidir(p_id, u, p_versao);
  update sugestoes set situacao = 'Reprovada', decidido_por = (u).nome, decidido_em = agora(), comentario = v_motivo, atualizada_em = agora(),
    versao = versao + 1, registro = registrar(registro, format('Reprovada por %s: %s', (u).nome, v_motivo))
  where id = s.id;
end $$;

-- Tudo de que as telas precisam, só com o que a pessoa pode ver: as demandas dela, as do grupo que lidera, os mapas
-- (tela Mapas) e, com uma das permissões abaixo, todas.
create function abrir() returns jsonb
language plpgsql stable security definer set search_path = bora as $$
declare
  u usuario := eu();
  v_todas boolean := pode(u, 'tela_todas', 'tela_painel', 'tela_faxina', 'duplicar', 'sugerir_edicao_outras', 'aprovar_sugestoes');
  v_carga boolean := v_todas or pode(u, 'criar', 'criar_grupo', 'editar_responsavel', 'responsavel_grupo', 'aprovar_sugestoes_grupo');
begin
  return jsonb_build_object(
    'hoje', iso(hoje()),
    'equipe', to_jsonb((u).equipe),
    'config', (select jsonb_object_agg(chave, valor) from config),
    'categorias', (select coalesce(jsonb_agg(nome order by ordem, nome), '[]') from categorias where ativa),
    'campos', (select coalesce(jsonb_agg(to_jsonb(c) order by c.categoria, c.ordem, c.rotulo), '[]') from campos_categoria c),
    'obras', (select coalesce(jsonb_agg(jsonb_build_object('id', id::text, 'nome', nome, 'ativa', ativa) order by nome), '[]') from central.obras),
    'grupos', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'lidero', exists (select 1 from grupo_lideres l where l.grupo_id = g.id and l.pessoa_id = (u).id)) order by nome), '[]') from grupos g),
    -- quem tem acesso e quem já foi responsável ou autor, para os nomes antigos continuarem aparecendo
    'pessoas', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'responsavel', pode_ser_responsavel(p.id),
                       'grupo', (select grupo_id from grupo_pessoas g where g.pessoa_id = p.id and p.ativo),
                       'abertas', case when v_carga then (select count(*) from demandas d where d.responsavel = p.id and d.status not in ('Concluída', 'Cancelada')) end) order by p.nome), '[]')
                  from central.pessoas p
                 where exists (select 1 from central.acessos a where a.pessoa_id = p.id and a.sistema_id = 'bora')
                    or exists (select 1 from demandas d where d.responsavel = p.id) or exists (select 1 from sugestoes s where s.autor = p.id)),
    'demandas', (select coalesce(jsonb_agg(ficha(d) || jsonb_build_object('pendente', (select jsonb_build_object('id', s.id, 'autor', nome_de(s.autor))
                          from sugestoes s where s.demanda_id = d.id and s.tipo = 'edicao' and s.situacao = 'Pendente')) order by d.id), '[]')
                   from demandas d
                  where v_todas or d.responsavel = (u).id or d.responsavel = any ((u).equipe) or (d.categoria = 'Mapa' and pode(u, 'tela_mapas'))),
    'sugestoes', (select coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object('autor_nome', nome_de(s.autor), 'decide', decidivel(u, s),
                          'titulo_demanda', (select titulo from demandas d where d.id = s.demanda_id)) order by s.id), '[]')
                    from sugestoes s where s.situacao <> 'Excluída' and (s.autor = (u).id or decidivel(u, s))));
end $$;

-- =============================================================================
-- Liberações: nenhuma tabela, só as funções acima
-- =============================================================================
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'bora' loop execute format('alter table bora.%I enable row level security', t); end loop;
end $$;
revoke execute on all functions in schema bora from public;
grant execute on function abrir(), salvar_demanda(int, jsonb, int, text), sem_mudanca(int, int), salvar_varias(jsonb), criar_demanda(jsonb), criar_varias(jsonb),
  excluir_demanda(int, int), historico_da_demanda(int), sugerir_criacao(jsonb), sugerir_edicao(int, jsonb, text), editar_sugestao(int, jsonb, text, int),
  excluir_sugestao(int, int), aprovar_sugestao(int, int, jsonb, text, boolean), reprovar_sugestao(int, int, text) to authenticated;

reset check_function_bodies;
reset search_path;

-- -----------------------------------------------------------------------------
-- Só no Supabase (o banco de teste não tem essa parte)
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    alter role authenticator set pgrst.db_schemas = 'public, graphql_public, central, atarefando, orcai, bora';
    notify pgrst, 'reload config';
    notify pgrst, 'reload schema';
  end if;
end $$;
