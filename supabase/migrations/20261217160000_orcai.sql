-- =============================================================================
-- Orçaí — área própria no banco (schema "orcai")
-- Orçamentos executivos de instalações
--
-- É o estado final das migrations do projeto antigo, com as mesmas regras e contas. O que mudou:
--   * pessoas, perfis, permissões, exceções e as obras de cada um vêm da Central;
--   * a obra é cadastrada na Central e incluída aqui (obras_do_sistema); "obras" é a visão das duas;
--   * feedbacks ficam na Central.
--
-- O cálculo existe em um lugar só: as visões itens_calc (material) e tarefas_calc (mão de obra).
-- O que falta nunca vira R$ 0,00 calado: vira pendência (visão pendencias).
-- =============================================================================
create schema orcai;
grant usage on schema orcai to authenticated;
set search_path = orcai;
set check_function_bodies = off;      -- as funções se chamam entre si, fora de ordem

-- -----------------------------------------------------------------------------
-- Catálogo de permissões e os perfis
-- -----------------------------------------------------------------------------
insert into central.permissoes (sistema_id, ordem, grupo, chave, rotulo, ajuda) values
  ('orcai', 10, 'Obras',     'todas_obras',         'Ver todas as obras', 'Sem esta, só as obras escolhidas para a pessoa (tela Pessoas).'),
  ('orcai', 11, 'Obras',     'cad_obras',           'Obras: incluir, arquivar e excluir o orçamento', 'O nome e a cidade são da lista de obras do site principal.'),
  ('orcai', 20, 'Orçamento', 'editar_dados',        'Dados da obra', 'Parâmetros, torres, tipos de apto, mês do INCC, funções, encargos e equipe da mão de obra.'),
  ('orcai', 21, 'Orçamento', 'editar_levantamento', 'Editar o levantamento e a mão de obra', 'Nas apropriações em que a pessoa é responsável e nas que estão sem responsável.'),
  ('orcai', 22, 'Orçamento', 'editar_todas',        'Editar o levantamento de qualquer apropriação', null),
  ('orcai', 23, 'Orçamento', 'estrutura',           'Incluir, retirar e distribuir apropriações', 'Define o responsável de cada uma.'),
  ('orcai', 30, 'Base',      'cad_base',            'Base de preços: insumos, serviços, funções e INCC', 'Vale para todas as obras em edição.'),
  ('orcai', 31, 'Base',      'cad_padrao',          'Lista padrão de apropriações e tarefas', null);

update central.perfis set permissoes = array['editar_dados', 'editar_levantamento'] where sistema_id = 'orcai' and nome = 'Orçamentista';

-- -----------------------------------------------------------------------------
-- Quem é e o que pode: vem da Central
-- -----------------------------------------------------------------------------
create function tem(p text) returns boolean
language sql stable security definer set search_path = orcai as $$
  select p = any (central.permissoes_de(auth.uid(), 'orcai'))
$$;

-- tem acesso ao Orçaí, não está bloqueado e já criou a própria senha
create function eh_usuario() returns boolean
language sql stable security definer set search_path = orcai as $$
  select exists (select 1 from central.acessos a join central.pessoas p on p.id = a.pessoa_id
                  where a.pessoa_id = auth.uid() and a.sistema_id = 'orcai' and p.ativo and not p.senha_provisoria)
$$;

-- perfil Gestor do Orçaí
create function eh_gestor() returns boolean
language sql stable security definer set search_path = orcai as $$
  select eh_usuario() and exists (select 1 from central.acessos a join central.perfis f on f.id = a.perfil_id
                                   where a.pessoa_id = auth.uid() and a.sistema_id = 'orcai' and f.tudo)
$$;

-- para escolher o responsável de uma apropriação
create function pessoas_do_sistema() returns table (id uuid, nome text)
language sql stable security definer set search_path = orcai as $$
  select p.id, p.nome from central.acessos a join central.pessoas p on p.id = a.pessoa_id
   where a.sistema_id = 'orcai' and p.ativo and eh_usuario() order by p.nome
$$;

-- -----------------------------------------------------------------------------
-- Histórico: quem mudou o quê. Importações (sem login) não entram.
-- -----------------------------------------------------------------------------
create table historico (
  id          bigserial primary key,
  tabela      text not null,
  registro_id text not null,
  acao        text not null,
  antes       jsonb,
  depois      jsonb,
  usuario     uuid default auth.uid(),
  em          timestamptz not null default now()
);
create index on historico (tabela, registro_id);

create function registrar_historico() returns trigger
language plpgsql security definer set search_path = orcai as $$
declare
  v_linha jsonb := to_jsonb(coalesce(new, old));
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and to_jsonb(new) = to_jsonb(old) then return new; end if;
  insert into historico (tabela, registro_id, acao, antes, depois)
  values (
    tg_table_name,
    coalesce(v_linha ->> 'id', concat_ws(':', v_linha ->> 'usuario_id', v_linha ->> 'revisao_id', v_linha ->> 'obra_id',
                                              v_linha ->> 'insumo_id', v_linha ->> 'permissao', v_linha ->> 'tarefa_id',
                                              v_linha ->> 'funcao_id', v_linha ->> 'mes')),
    lower(tg_op),
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

alter table historico          enable row level security;

create policy ler      on historico  for select to authenticated using ((select eh_gestor()));

-- =============================================================================
-- Base única e obras
-- =============================================================================
-- Contas digitadas: "8*2+3", "=12,5*4", "1.234,56", "5^2". Só números e + - * / ^ ( ).
create function calcular(p_texto text) returns numeric
language plpgsql immutable set search_path = orcai as $$
declare
  s text := regexp_replace(coalesce(p_texto, ''), '\s', '', 'g');
  t text;
  conta text := '';
  r numeric;
begin
  s := regexp_replace(s, '^=', '');
  s := regexp_replace(s, '[x×]', '*', 'gi');
  s := replace(replace(s, '²', '^2'), '³', '^3');
  if s = '' then return null; end if;
  if length(s) > 300 or s !~ '^[0-9.,+*/()^-]+$' then
    raise exception 'Conta inválida: "%". Use só números e + - * / ^ ( ).', p_texto;
  end if;
  if s ~ '--|/\*|\*/|\*\*|//' then
    raise exception 'Conta inválida: "%".', p_texto;
  end if;
  -- expoente simples: evita número gigante travando o banco
  if s ~ '\^(?!\d{1,2}([.,]\d{1,2})?(?![\d.,]))' then
    raise exception 'Conta inválida: "%". Depois do ^ use um número simples, como 5^2.', p_texto;
  end if;
  for t in select m[1] from regexp_matches(s, '([0-9.,]+|[^0-9.,])', 'g') m loop
    if t ~ '[0-9.,]' then
      if t ~ '^\d{1,3}(\.\d{3})+,\d+$' then t := replace(replace(t, '.', ''), ',', '.');
      elsif t ~ '^\d*,\d+$' then t := '0' || replace(t, ',', '.');
      elsif t ~ '^\d{1,3}(\.\d{3})+$' then
        -- "1.234" pode ser mil duzentos e trinta e quatro ou 1,234: não adivinha
        raise exception 'Número ambíguo: "%". Escreva % ou %.', t, replace(t, '.', ''), regexp_replace(t, '\.(\d+)$', ',\1');
      elsif t !~ '^\d+(\.\d+)?$' then
        raise exception 'Número inválido: "%".', t;
      end if;
      t := t || '::numeric';
    end if;
    conta := conta || t;
  end loop;
  begin
    execute 'select (' || conta || ')::numeric' into r;
  exception
    when division_by_zero then raise exception 'Divisão por zero em "%".', p_texto;
    when others then raise exception 'Conta inválida: "%".', p_texto;
  end;
  if abs(r) > 1e12 then raise exception 'Resultado grande demais: "%".', p_texto; end if;
  return round(r, 10);
end $$;

-- sem acento e em maiúsculas, para comparar nomes
create function normalizar(p text) returns text
language sql immutable set search_path = orcai as $$
  select regexp_replace(trim(translate(upper(p), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'AAAAAEEEEIIIIOOOOOUUUUC')), '\s+', ' ', 'g')
$$;

-- -----------------------------------------------------------------------------
-- Base única (vale para todas as obras)
-- -----------------------------------------------------------------------------
create table incc (
  mes    date primary key check (extract(day from mes) = 1),
  indice numeric not null check (indice > 0)
);

create table disciplinas (
  id     smallserial primary key,
  numero smallint not null unique,
  sigla  text not null unique,
  nome   text not null
);

create table insumos (
  id         serial primary key,
  codigo     text not null unique check (length(trim(codigo)) > 0),
  nome       text not null check (length(trim(nome)) > 0),
  unidade    text not null check (unidade = upper(trim(unidade)) and unidade <> ''),
  preco      numeric check (preco >= 0),                -- vazio = sem preço (vira pendência)
  mes_preco  date references incc,                      -- mês do INCC em que o preço foi cotado
  perda      numeric not null default 0 check (perda >= 0 and perda < 1),
  material   text,
  obs        text,
  ativo      boolean not null default true,
  alterado_em  timestamptz not null default now(),
  alterado_por uuid references central.pessoas on delete set null,
  constraint preco_precisa_de_mes check (preco is null or mes_preco is not null)
);
create unique index insumo_nome_unico on insumos (normalizar(nome));

create function preparar_insumo() returns trigger
language plpgsql set search_path = orcai as $$
begin
  new.codigo  := upper(trim(new.codigo));
  new.nome    := regexp_replace(trim(new.nome), '\s+', ' ', 'g');
  new.unidade := upper(trim(new.unidade));
  new.alterado_em := now();
  new.alterado_por := auth.uid();
  return new;
end $$;
create trigger preparar before insert or update on insumos for each row execute function preparar_insumo();

-- Lista padrão de apropriações (a do Now 111): toda obra nova nasce com ela
create table apropriacoes_padrao (
  id            serial primary key,
  disciplina_id smallint not null references disciplinas,
  numero        text not null unique check (numero ~ '^\d+\.\d+$'),
  nome          text not null check (length(trim(nome)) > 0),
  codigo_sienge text,
  indicador     text,          -- nome do parâmetro que dá a quantidade orçada
  grupo         text,          -- grupo no resumo
  ativo         boolean not null default true
);

-- Parâmetros com que toda obra nova nasce
create table parametros_padrao (
  id      serial primary key,
  nome    text not null unique,
  grupo   text not null,
  unidade text,
  chave   text unique,
  automatico boolean not null default false     -- somado dos tipos de apto e das torres
);

insert into parametros_padrao (grupo, nome, unidade, chave, automatico) values
  ('Unidades',    'APARTAMENTO',                 'UN', 'aptos',             true),
  ('Unidades',    'BANHEIRO',                    'UN', 'banheiros',         true),
  ('Unidades',    'KIT ESGOTO',                  'UN', 'kits_esgoto',       true),
  ('Unidades',    'KIT PEX',                     'UN', 'kits_pex',          true),
  ('Torres',      'QTDE DE TORRE',               'UN', 'torres',            true),
  ('Torres',      'PAVIMENTO',                   'UN', 'pavimentos',        true),
  ('Torres',      'PRUMADA DE INCÊNDIO',         'UN', 'prumadas_incendio', true),
  ('Torres',      'PRUMADA DE GÁS',              'UN', 'prumadas_gas',      true),
  ('Torres',      'PRUMADA DE ÁGUA',             'UN', 'prumadas_agua',     true),
  ('Torres',      'PRUMADA MEIO PAVIMENTO',      'UN', null,                false),
  ('Torres',      'COBERTURA',                   'UN', null,                false),
  ('Torres',      'SHAFT DE PRUMADA',            'UN', null,                false),
  ('Torres',      'SHAFT NO APTO (BANHO E COZINHA)', 'UN', null,            false),
  ('Áreas',       'ÁREA TOTAL CONSTRUÍDA',       'M²', 'area_construida',   false),
  ('Áreas',       'ÁREA TOTAL DE LAJE',          'M²', 'area_aptos',        true),
  ('Áreas',       'ÁREA DO TÉRREO',              'M²', 'area_terreo',       true),
  ('Áreas',       'ÁREA TOTAL DE ÁTICO',         'M²', null,                false),
  ('Áreas',       'ÁREA TOTAL DE GARAGEM',       'M²', null,                false),
  ('Áreas',       'ÁREA TOTAL DE LAJES DO LAZER', 'M²', null,               false),
  ('Áreas',       'ÁREA TOTAL DE LAJE DAS EDIFICAÇÕES COMPLEMENTARES', 'M²', null, false),
  ('Áreas',       'ÁREA COMUM (LAZER + COMPLEMENTARES)', 'M²', null,       false),
  ('Prazo',       'TEMPO DE OBRA',               'MÊS', 'tempo_obra',       false),
  ('Prazo',       '1/4 DO TEMPO DE OBRA',        'MÊS', null,               false),
  ('Prazo',       'VERBA',                       'UN', null,                false),
  ('Elétrica',    'PONTO ELÉTRICO EM ALVENARIA E DRY WALL', 'UN', null,    false),
  ('Elétrica',    'SALA DE QUADROS',             'UN', null,                false),
  ('Elétrica',    'PONTO DE SISTEMAS NA COBERTURA', 'UN', null,            false),
  ('Elétrica',    'POTÊNCIA DO GERADOR (KVA)',   'KVA', null,               false),
  ('Elétrica',    'QTDE DE SENSOR ATIVO',        'UN', null,                false),
  ('Elétrica',    'QTDE DE CÂMERAS ENTREGUES',   'UN', null,                false),
  ('Hidráulica',  'BARRILETE',                   'UN', null,                false),
  ('Hidráulica',  'CAIXA DE GORDURA E SABÃO',    'UN', null,                false),
  ('Hidráulica',  'CAIXA DE INFILTRAÇÃO',        'UN', null,                false),
  ('Hidráulica',  'POÇO DE INFILTRAÇÃO',         'UN', null,                false),
  ('Hidráulica',  'CAVALETE EXTERNO',            'UN', null,                false),
  ('Hidráulica',  'CASA DE GÁS',                 'UN', null,                false),
  ('Hidráulica',  'HIDRANTE NO PAVIMENTO',       'UN', null,                false),
  ('Hidráulica',  'RESERVATÓRIO INFERIOR',       'UN', null,                false),
  ('Hidráulica',  'VOLUME DO RESERVATÓRIO SUPERIOR', 'L', null,             false),
  ('Hidráulica',  'VOLUME DO RESERVATÓRIO INFERIOR', 'L', null,             false),
  ('Hidráulica',  'VOLUME TOTAL DOS RESERVATÓRIOS', 'L', null,              false),
  ('Equipamentos', 'QTDE DE BOMBAS',             'UN', null,                false),
  ('Equipamentos', 'BOMBA DA PISCINA',           'UN', null,                false),
  ('Equipamentos', 'QTDE DE EQUIPAMENTOS DE PISCINA', 'UN', null,          false),
  ('Equipamentos', 'QTDE DE TORRE DE AÇO',       'UN', null,                false),
  ('Equipamentos', 'VENTOKIT',                   'UN', null,                false),
  ('Equipamentos', 'PONTOS ENTREGUES DE AR CONDICIONADO', 'UN', null,      false);

-- -----------------------------------------------------------------------------
-- Obras que têm orçamento aqui, e as revisões. Arquivar aqui não muda nos outros sistemas.
-- -----------------------------------------------------------------------------
create table obras_do_sistema (
  id        int primary key references central.obras,
  ativa     boolean not null default true,
  criada_em timestamptz not null default now()
);

create view obras with (security_invoker = true) as
select o.id, o.nome, o.cidade, s.ativa and o.ativa as ativa, s.criada_em
from obras_do_sistema s join central.obras o on o.id = s.id;

create table revisoes (
  id             serial primary key,
  obra_id        int not null references obras_do_sistema on delete cascade,
  numero         smallint not null default 0 check (numero >= 0),
  situacao       text not null default 'edicao' check (situacao in ('edicao', 'fechada')),
  mes_incc       date not null references incc,          -- INCC travado: só muda se alguém mudar aqui
  arredondamento text not null default 'cima' check (arredondamento in ('cima', 'normal')),
  origem         text not null default 'sistema' check (origem in ('sistema', 'planilha')),
  criada_em      timestamptz not null default now(),
  fechada_em     timestamptz,
  unique (obra_id, numero)
);

-- Dados da obra ficam na revisão: a R01 pode mudar a quantidade de aptos sem mexer na R00
create table torres (
  id          serial primary key,
  revisao_id  int not null references revisoes on delete cascade,
  nome        text not null check (length(trim(nome)) > 0),
  aptos       int not null default 0 check (aptos >= 0),
  pavimentos  int not null default 0 check (pavimentos >= 0),
  prumadas_incendio int not null default 0 check (prumadas_incendio >= 0),
  prumadas_gas      int not null default 0 check (prumadas_gas >= 0),
  prumadas_agua     int not null default 0 check (prumadas_agua >= 0),
  area_terreo numeric not null default 0 check (area_terreo >= 0),
  unique (revisao_id, nome)
);

create table tipos_apto (
  id          serial primary key,
  revisao_id  int not null references revisoes on delete cascade,
  nome        text not null check (length(trim(nome)) > 0),
  qtde        int not null default 0 check (qtde >= 0),
  area        numeric not null default 0 check (area >= 0),
  banheiros   int not null default 0 check (banheiros >= 0),
  kits_esgoto int not null default 0 check (kits_esgoto >= 0),
  kits_pex    int not null default 0 check (kits_pex >= 0),
  unique (revisao_id, nome)
);

-- Parâmetros: são os multiplicadores do levantamento e as quantidades do orçamento
create table parametros (
  id           serial primary key,
  revisao_id   int not null references revisoes on delete cascade,
  nome         text not null check (length(trim(nome)) > 0),
  grupo        text not null default 'Outros',
  unidade      text,
  chave        text,
  automatico   boolean not null default false,
  tipo_apto_id int references tipos_apto on delete cascade,
  valor_texto  text,          -- o que foi digitado (aceita conta)
  valor        numeric,       -- resultado
  constraint automatico_tem_chave check (not automatico or chave is not null)
);
create unique index parametro_nome_unico  on parametros (revisao_id, normalizar(nome));
create unique index parametro_chave_unica on parametros (revisao_id, chave) where chave is not null and chave <> 'tipo';
create index on parametros (tipo_apto_id);

create function valor_automatico(p_revisao int, p_chave text, p_tipo int) returns numeric
language plpgsql stable set search_path = orcai as $$
begin
  if p_chave = 'tipo' then
    return (select qtde from tipos_apto where id = p_tipo);
  elsif p_chave in ('aptos', 'banheiros', 'kits_esgoto', 'kits_pex', 'area_aptos') then
    return (select coalesce(sum(qtde * case p_chave when 'aptos' then 1 when 'banheiros' then banheiros
                     when 'kits_esgoto' then kits_esgoto when 'kits_pex' then kits_pex else area end), 0)
              from tipos_apto where revisao_id = p_revisao);
  end if;
  return (select coalesce(sum(case p_chave when 'torres' then 1 when 'pavimentos' then pavimentos
                   when 'prumadas_incendio' then prumadas_incendio when 'prumadas_gas' then prumadas_gas
                   when 'prumadas_agua' then prumadas_agua when 'area_terreo' then area_terreo end), 0)
            from torres where revisao_id = p_revisao);
end $$;

create function preparar_parametro() returns trigger
language plpgsql set search_path = orcai as $$
begin
  new.nome := upper(regexp_replace(trim(new.nome), '\s+', ' ', 'g'));
  if tg_op = 'UPDATE' then new.revisao_id := old.revisao_id; end if;
  if new.automatico then
    new.valor_texto := null;
    new.valor := valor_automatico(new.revisao_id, new.chave, new.tipo_apto_id);
  else
    new.valor := calcular(new.valor_texto);
    if new.valor < 0 then raise exception 'O valor de % não pode ser negativo.', new.nome; end if;
  end if;
  return new;
end $$;
create trigger preparar before insert or update on parametros for each row execute function preparar_parametro();

-- mudou torre ou tipo de apto: recalcula os parâmetros somados
create function atualizar_automaticos() returns trigger
language plpgsql security definer set search_path = orcai as $$
declare
  v_revisao int := coalesce(new.revisao_id, old.revisao_id);
begin
  if tg_table_name = 'tipos_apto' then
    if tg_op = 'INSERT' then
      insert into parametros (revisao_id, nome, grupo, unidade, chave, automatico, tipo_apto_id)
      values (new.revisao_id, 'APTOS · ' || new.nome, 'Tipos de apto', 'UN', 'tipo', true, new.id);
    elsif tg_op = 'UPDATE' and new.nome <> old.nome then
      update parametros set nome = 'APTOS · ' || new.nome where tipo_apto_id = new.id;
    end if;
  end if;
  update parametros set automatico = true where revisao_id = v_revisao and automatico;
  return null;
end $$;
create trigger somar after insert or update or delete on tipos_apto for each row execute function atualizar_automaticos();
create trigger somar after insert or update or delete on torres     for each row execute function atualizar_automaticos();

-- -----------------------------------------------------------------------------
-- Levantamento: apropriação › subapropriação › item
-- -----------------------------------------------------------------------------
create table apropriacoes (
  id             serial primary key,
  revisao_id     int not null references revisoes on delete cascade,
  disciplina_id  smallint not null references disciplinas,
  padrao_id      int references apropriacoes_padrao on delete set null,
  numero         text not null check (numero ~ '^\d+\.\d+$'),
  nome           text not null check (length(trim(nome)) > 0),
  codigo_sienge  text,
  grupo          text,
  indicador_id   int references parametros on delete set null,
  responsavel_id uuid references central.pessoas on delete set null,
  situacao       text not null default 'a_fazer' check (situacao in ('a_fazer', 'fazendo', 'pronta', 'nao_se_aplica')),
  unique (revisao_id, numero)
);

create table subapropriacoes (
  id             serial primary key,
  revisao_id     int not null references revisoes on delete cascade,
  apropriacao_id int not null references apropriacoes on delete cascade,
  nome           text not null check (length(trim(nome)) > 0),
  ordem          double precision not null default 0,
  mult_param_id  int references parametros,      -- multiplicador ligado a um parâmetro da obra
  mult_texto     text,                           -- ou digitado
  mult           numeric,
  constraint um_multiplicador check (mult_param_id is null or mult_texto is null)
);
create index on subapropriacoes (apropriacao_id);
create index on subapropriacoes (revisao_id);

create table itens (
  id                bigserial primary key,
  revisao_id        int not null references revisoes on delete cascade,
  subapropriacao_id int not null references subapropriacoes on delete cascade,
  ordem             double precision not null default 0,
  tipo              text not null default 'insumo' check (tipo in ('insumo', 'verba')),
  classe            text not null default 'material' check (classe in ('material', 'servico')),
  insumo_id         int references insumos,
  -- verba (contrato, taxa, custo fechado) e item de planilha antiga sem código na base
  descricao         text,
  unidade           text,
  preco             numeric check (preco >= 0),
  -- quantidade como foi digitada (aceita conta) e o resultado
  qtd_texto         text,
  qtd               numeric,
  -- multiplicador próprio; vazio = usa o da subapropriação
  mult_param_id     int references parametros,
  mult_texto        text,
  mult              numeric,
  -- perda própria; vazia = usa a do insumo
  perda             numeric check (perda >= 0 and perda < 1),
  perda_motivo      text,
  obs               text,
  origem            text,          -- de onde veio na planilha importada (aba e linha)
  criado_em         timestamptz not null default now(),
  criado_por        uuid references central.pessoas on delete set null,
  alterado_em       timestamptz not null default now(),
  alterado_por      uuid references central.pessoas on delete set null,
  constraint um_multiplicador check (mult_param_id is null or mult_texto is null),
  constraint tem_descricao check (insumo_id is not null or length(trim(coalesce(descricao, ''))) > 0),
  constraint verba_sem_insumo check (tipo = 'insumo' or insumo_id is null)
);
create index on itens (subapropriacao_id);
create index on itens (revisao_id);
create index on itens (insumo_id);

-- Preço negociado só para uma obra (não muda a base)
create table precos_obra (
  revisao_id int not null references revisoes on delete cascade,
  insumo_id  int not null references insumos,
  preco      numeric not null check (preco > 0),
  mes_preco  date not null references incc,
  motivo     text not null check (length(trim(motivo)) > 0),
  primary key (revisao_id, insumo_id)
);

create function conferir_parametro(p_param int, p_revisao int) returns void
language plpgsql stable set search_path = orcai as $$
begin
  if p_param is not null and not exists (select 1 from parametros where id = p_param and revisao_id = p_revisao) then
    raise exception 'Este multiplicador é de outra obra ou revisão.';
  end if;
end $$;

create function preparar_apropriacao() returns trigger
language plpgsql set search_path = orcai as $$
begin
  if tg_op = 'UPDATE' then new.revisao_id := old.revisao_id; end if;
  perform conferir_parametro(new.indicador_id, new.revisao_id);
  return new;
end $$;
create trigger preparar before insert or update on apropriacoes for each row execute function preparar_apropriacao();

create function preparar_sub() returns trigger
language plpgsql set search_path = orcai as $$
begin
  if tg_op = 'UPDATE' then new.apropriacao_id := old.apropriacao_id; end if;
  new.revisao_id := (select revisao_id from apropriacoes where id = new.apropriacao_id);
  new.nome := upper(regexp_replace(trim(new.nome), '\s+', ' ', 'g'));
  new.mult_texto := nullif(trim(new.mult_texto), '');
  new.mult := calcular(new.mult_texto);
  if new.mult < 0 then raise exception 'O multiplicador não pode ser negativo.'; end if;
  perform conferir_parametro(new.mult_param_id, new.revisao_id);
  return new;
end $$;
create trigger preparar before insert or update on subapropriacoes for each row execute function preparar_sub();

create function preparar_item() returns trigger
language plpgsql set search_path = orcai as $$
declare
  v_origem text;
begin
  select r.id, r.origem into new.revisao_id, v_origem
    from subapropriacoes s join revisoes r on r.id = s.revisao_id where s.id = new.subapropriacao_id;
  if tg_op = 'UPDATE' and new.revisao_id <> old.revisao_id then
    raise exception 'O item não pode mudar de obra.';
  end if;
  new.qtd_texto  := nullif(trim(new.qtd_texto), '');
  new.qtd        := calcular(new.qtd_texto);
  new.mult_texto := nullif(trim(new.mult_texto), '');
  new.mult       := calcular(new.mult_texto);
  if new.mult < 0 then raise exception 'O multiplicador não pode ser negativo.'; end if;
  perform conferir_parametro(new.mult_param_id, new.revisao_id);

  if new.insumo_id is not null then
    new.unidade := null; new.preco := null;        -- vêm sempre da base
    if v_origem = 'sistema' then new.descricao := null; end if;
  else
    new.unidade := upper(trim(new.unidade));
    if v_origem = 'sistema' and new.tipo = 'insumo' then
      raise exception 'Escolha o insumo na base. Para contrato, taxa ou custo fechado, use Verba.';
    end if;
  end if;
  new.perda_motivo := nullif(trim(new.perda_motivo), '');
  if new.perda is null then
    new.perda_motivo := null;
  elsif new.insumo_id is not null and new.perda_motivo is null then
    if new.perda = (select perda from insumos where id = new.insumo_id) then
      new.perda := null;
    else
      raise exception 'Para usar uma perda diferente da base, escreva o motivo.';
    end if;
  end if;

  if tg_op = 'INSERT' then
    new.criado_em := now(); new.criado_por := auth.uid();
  else
    new.criado_em := old.criado_em; new.criado_por := old.criado_por;
  end if;
  new.alterado_em := now(); new.alterado_por := auth.uid();
  return new;
end $$;
create trigger preparar before insert or update on itens for each row execute function preparar_item();
create trigger hist after insert or update or delete on insumos             for each row execute function registrar_historico();
create trigger hist after insert or update or delete on incc                for each row execute function registrar_historico();
create trigger hist after insert or update or delete on apropriacoes_padrao for each row execute function registrar_historico();
create trigger hist after insert or update or delete on obras_do_sistema    for each row execute function registrar_historico();
create trigger hist after insert or update or delete on revisoes            for each row execute function registrar_historico();
create trigger hist after insert or update or delete on torres              for each row execute function registrar_historico();
create trigger hist after insert or update or delete on tipos_apto          for each row execute function registrar_historico();
create trigger hist after insert or update or delete on precos_obra         for each row execute function registrar_historico();
create trigger hist after update or delete           on parametros          for each row execute function registrar_historico();
create trigger hist after update or delete           on apropriacoes        for each row execute function registrar_historico();
create trigger hist after update or delete           on subapropriacoes     for each row execute function registrar_historico();
create trigger hist after update or delete           on itens               for each row execute function registrar_historico();

-- =============================================================================
-- O cálculo
-- =============================================================================
create view itens_calc with (security_invoker = true) as
select
  b.id, b.revisao_id, b.subapropriacao_id, b.apropriacao_id, b.ordem, b.tipo, b.classe, b.insumo_id,
  b.codigo, b.nome, b.unidade,
  b.qtd_texto, b.qtd,
  b.mult_proprio, b.mult_param_id, b.mult_texto, b.multiplicador,
  b.perda, b.perda_base, b.perda_motivo,
  t.qtd_total,
  b.preco_base, b.mes_preco, b.preco_da_obra, b.preco_motivo, b.preco_unit,
  coalesce(t.qtd_total * b.preco_unit, 0) as total,
  b.obs, b.alterado_em, b.alterado_por,
  array_remove(array[
    case when b.insumo_id is null and b.tipo = 'insumo' then 'sem_codigo' end,
    case when not b.insumo_ativo then 'insumo_inativo' end,
    case when b.qtd is null then 'sem_quantidade' when b.qtd = 0 then 'quantidade_zero' end,
    case when b.multiplicador is null then 'sem_multiplicador' when b.multiplicador = 0 then 'multiplicador_zero' end,
    case when coalesce(b.preco_unit, 0) = 0 then 'sem_preco' end
  ], null) as problemas
from (
  select i.id, i.revisao_id, i.subapropriacao_id, s.apropriacao_id, i.ordem, i.tipo, i.classe, i.insumo_id,
         ins.codigo,
         coalesce(ins.nome, i.descricao)      as nome,
         coalesce(ins.unidade, i.unidade)     as unidade,
         coalesce(ins.ativo, true)            as insumo_ativo,
         i.qtd_texto, i.qtd,
         (i.mult_param_id is not null or i.mult_texto is not null) as mult_proprio,
         i.mult_param_id, i.mult_texto,
         case when i.mult_param_id is not null then pi.valor
              when i.mult_texto is not null    then i.mult
              when s.mult_param_id is not null then ps.valor
              else s.mult end                 as multiplicador,
         coalesce(i.perda, ins.perda, 0)      as perda,
         ins.perda                            as perda_base,
         i.perda_motivo,
         case when i.insumo_id is null then i.preco else coalesce(po.preco, ins.preco) end as preco_base,
         case when i.insumo_id is not null then coalesce(po.mes_preco, ins.mes_preco) end  as mes_preco,
         (po.preco is not null)               as preco_da_obra,
         po.motivo                            as preco_motivo,
         -- preço da base é trazido para o INCC travado; verba vale o que foi digitado
         case when i.insumo_id is null then i.preco
              else coalesce(po.preco, ins.preco) * ir.indice / ii.indice end as preco_unit,
         r.arredondamento,
         i.obs, i.alterado_em, i.alterado_por
  from itens i
  join subapropriacoes s   on s.id = i.subapropriacao_id
  join revisoes r          on r.id = i.revisao_id
  join incc ir             on ir.mes = r.mes_incc
  left join insumos ins    on ins.id = i.insumo_id
  left join precos_obra po on po.revisao_id = i.revisao_id and po.insumo_id = i.insumo_id
  left join incc ii        on ii.mes = coalesce(po.mes_preco, ins.mes_preco)
  left join parametros pi  on pi.id = i.mult_param_id
  left join parametros ps  on ps.id = s.mult_param_id
) b
cross join lateral (
  -- o round(…, 6) tira a sujeira da divisão antes de arredondar para cima (2,0000000001 não vira 3)
  select case
    when b.unidade = 'UN' and b.tipo = 'insumo' and b.arredondamento = 'cima'
      then ceil(round(b.qtd * b.multiplicador * (1 + b.perda), 6))
    when b.unidade = 'UN' and b.tipo = 'insumo'
      then round(b.qtd * b.multiplicador * (1 + b.perda))
    else b.qtd * b.multiplicador * (1 + b.perda) end as qtd_total
) t;

-- =============================================================================
-- Mão de obra
--
-- Cada tarefa fica numa apropriação e é de um de dois jeitos:
--   equipe  = horas por função e mês (histograma)
--   servico = quantidade × preço do serviço
--
-- Conta do histograma (a mesma da planilha do Now 111):
--   custo da hora    = salário × encargos ÷ (dias do mês × horas do dia)
--   pessoas no mês   = horas da função no mês ÷ horas de uma pessoa, para cima
--                      (uma queda de um mês só mantém a equipe; dá para ajustar à mão)
--   equipe           = pessoas × salário × encargos
--   valor da tarefa  = equipe × custo das horas da tarefa ÷ custo de todas as horas
--   ociosidade       = equipe − custo de todas as horas
-- O mês é guardado como número (1 = primeiro mês): mudar o início leva tudo junto.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Base única
-- -----------------------------------------------------------------------------
create table funcoes_padrao (
  id       serial primary key,
  nome     text not null check (length(trim(nome)) > 0),
  ordem    smallint not null default 0,
  salario  numeric check (salario >= 0),
  encargos numeric not null default 1 check (encargos between 1 and 5),      -- fator sobre o salário: 1,80 = +80%
  ativo    boolean not null default true
);
create unique index funcao_padrao_unica on funcoes_padrao (normalizar(nome));

create table servicos (
  id        serial primary key,
  nome      text not null check (length(trim(nome)) > 0),
  unidade   text not null check (length(trim(unidade)) > 0),     -- o que se conta: PAVIMENTO, M³ ESCAVADO…
  preco     numeric check (preco >= 0),
  mes_preco date references incc,
  ativo     boolean not null default true,
  constraint preco_precisa_de_mes check (preco is null or mes_preco is not null)
);
create unique index servico_nome_unico on servicos (normalizar(nome));

create table tarefas_padrao (
  id                    serial primary key,
  apropriacao_padrao_id int not null references apropriacoes_padrao on delete cascade,
  nome                  text not null check (length(trim(nome)) > 0),
  unidade               text not null default 'VERBA',           -- nome do parâmetro, ou VERBA
  obs                   text,                                    -- produtividade de referência
  ordem                 double precision not null default 0,
  ativo                 boolean not null default true
);
create index on tarefas_padrao (apropriacao_padrao_id);

create function preparar_base_mo() returns trigger
language plpgsql set search_path = orcai as $$
begin
  new.nome := regexp_replace(trim(new.nome), '\s+', ' ', 'g');
  if tg_table_name <> 'funcoes_padrao' then
    new.unidade := upper(regexp_replace(trim(new.unidade), '\s+', ' ', 'g'));
  end if;
  return new;
end $$;
create trigger preparar before insert or update on funcoes_padrao for each row execute function preparar_base_mo();
create trigger preparar before insert or update on servicos       for each row execute function preparar_base_mo();
create trigger preparar before insert or update on tarefas_padrao for each row execute function preparar_base_mo();

-- -----------------------------------------------------------------------------
-- Na obra
-- -----------------------------------------------------------------------------
alter table revisoes
  add column horas_dia numeric  not null default 8.8 check (horas_dia > 0 and horas_dia <= 24),
  add column dias_mes  numeric  not null default 22  check (dias_mes > 0 and dias_mes <= 31),
  add column mo_inicio date check (extract(day from mo_inicio) = 1),
  add column mo_meses  smallint not null default 24  check (mo_meses between 1 and 84);

create table funcoes (
  id         serial primary key,
  revisao_id int not null references revisoes on delete cascade,
  nome       text not null check (length(trim(nome)) > 0),
  ordem      smallint not null default 0,
  salario    numeric check (salario >= 0),
  encargos   numeric not null default 1 check (encargos between 1 and 5)
);
create unique index funcao_unica on funcoes (revisao_id, normalizar(nome));

create table tarefas (
  id             serial primary key,
  revisao_id     int not null references revisoes on delete cascade,
  apropriacao_id int not null references apropriacoes on delete cascade,
  ordem          double precision not null default 0,
  nome           text not null check (length(trim(nome)) > 0),
  forma          text not null default 'equipe' check (forma in ('equipe', 'servico')),
  unidade        text,
  qtd_param_id   int references parametros,       -- quantidade ligada a um parâmetro da obra
  qtd_texto      text,                            -- ou digitada (aceita conta)
  qtd            numeric check (qtd >= 0),
  servico_id     int references servicos,
  preco          numeric check (preco > 0),       -- preço só desta obra; vazio = o do serviço
  preco_motivo   text,
  obs            text,
  origem         text,
  alterado_em    timestamptz not null default now(),
  alterado_por   uuid references central.pessoas on delete set null,
  constraint uma_quantidade check (qtd_param_id is null or qtd_texto is null)
);
create index on tarefas (apropriacao_id);
create index on tarefas (revisao_id);

create table tarefa_horas (
  tarefa_id   int not null references tarefas on delete cascade,
  funcao_id   int not null references funcoes,
  mes         smallint not null check (mes >= 1),
  revisao_id  int not null references revisoes on delete cascade,
  horas_texto text not null,
  horas       numeric not null check (horas > 0),
  primary key (tarefa_id, funcao_id, mes)
);
create index on tarefa_horas (revisao_id);
create index on tarefa_horas (funcao_id);

-- pessoas decididas à mão; sem linha aqui vale a conta
create table equipe_ajustes (
  funcao_id  int not null references funcoes on delete cascade,
  mes        smallint not null check (mes >= 1),
  revisao_id int not null references revisoes on delete cascade,
  pessoas    smallint not null check (pessoas between 0 and 500),
  primary key (funcao_id, mes)
);
create index on equipe_ajustes (revisao_id);

create function preparar_funcao() returns trigger
language plpgsql set search_path = orcai as $$
begin
  if tg_op = 'UPDATE' then new.revisao_id := old.revisao_id; end if;
  new.nome := regexp_replace(trim(new.nome), '\s+', ' ', 'g');
  return new;
end $$;
create trigger preparar before insert or update on funcoes for each row execute function preparar_funcao();

create function preparar_tarefa() returns trigger
language plpgsql set search_path = orcai as $$
begin
  new.revisao_id := (select revisao_id from apropriacoes where id = new.apropriacao_id);
  if tg_op = 'UPDATE' and new.revisao_id <> old.revisao_id then
    raise exception 'A tarefa não pode mudar de obra.';
  end if;
  new.nome := upper(regexp_replace(trim(new.nome), '\s+', ' ', 'g'));
  new.qtd_texto := nullif(trim(new.qtd_texto), '');
  new.qtd := calcular(new.qtd_texto);
  if new.qtd < 0 then raise exception 'A quantidade não pode ser negativa.'; end if;
  perform conferir_parametro(new.qtd_param_id, new.revisao_id);
  new.unidade := nullif(upper(regexp_replace(trim(new.unidade), '\s+', ' ', 'g')), '');
  if new.unidade is null then
    new.unidade := coalesce((select nome from parametros where id = new.qtd_param_id), (select unidade from servicos where id = new.servico_id), 'VERBA');
  end if;
  new.preco_motivo := nullif(trim(new.preco_motivo), '');
  if new.preco is null then
    new.preco_motivo := null;
  elsif new.servico_id is not null and new.preco_motivo is null then
    raise exception 'Para usar um preço diferente da base, escreva o motivo.';
  end if;
  new.alterado_em := now(); new.alterado_por := auth.uid();
  return new;
end $$;
create trigger preparar before insert or update on tarefas for each row execute function preparar_tarefa();

create function preparar_mes() returns trigger
language plpgsql set search_path = orcai as $$
declare
  v_funcao int;
  v_meses int;
begin
  select f.revisao_id, r.mo_meses into v_funcao, v_meses
    from funcoes f join revisoes r on r.id = f.revisao_id where f.id = new.funcao_id;
  if tg_table_name = 'tarefa_horas' then
    new.revisao_id := (select revisao_id from tarefas where id = new.tarefa_id);
    new.horas_texto := trim(new.horas_texto);
    new.horas := calcular(new.horas_texto);
    if new.revisao_id is distinct from v_funcao then raise exception 'Esta função é de outra obra ou revisão.'; end if;
  else
    new.revisao_id := v_funcao;
  end if;
  if new.mes > v_meses then
    raise exception 'O mês % está fora do período da mão de obra (% meses).', new.mes, v_meses;
  end if;
  return new;
end $$;
create trigger preparar before insert or update on tarefa_horas   for each row execute function preparar_mes();
create trigger preparar before insert or update on equipe_ajustes for each row execute function preparar_mes();
create trigger hist after insert or update or delete on funcoes_padrao for each row execute function registrar_historico();
create trigger hist after insert or update or delete on servicos       for each row execute function registrar_historico();
create trigger hist after insert or update or delete on tarefas_padrao for each row execute function registrar_historico();
create trigger hist after insert or update or delete on funcoes        for each row execute function registrar_historico();
create trigger hist after insert or update or delete on equipe_ajustes for each row execute function registrar_historico();
create trigger hist after update or delete           on tarefas        for each row execute function registrar_historico();
create trigger hist after update or delete           on tarefa_horas   for each row execute function registrar_historico();

-- =============================================================================
-- O cálculo
-- =============================================================================
create view funcoes_calc with (security_invoker = true) as
select f.*, f.salario * f.encargos as custo_mes,
       f.salario * f.encargos / (r.dias_mes * r.horas_dia) as custo_hora,
       r.dias_mes * r.horas_dia as horas_mes
from funcoes f join revisoes r on r.id = f.revisao_id;

-- pessoas por função e mês
create view equipe_calc with (security_invoker = true) as
select s.revisao_id, s.funcao_id, s.mes, s.horas, s.necessarias, s.sugerida, s.ajuste,
       coalesce(s.ajuste, s.sugerida)::int as pessoas,
       coalesce(coalesce(s.ajuste, s.sugerida) * s.custo_mes, 0) as custo
from (
  select n.*,
         -- queda de um mês só: mantém a equipe, em vez de demitir e contratar
         case when n.necessarias < lag(n.necessarias) over w and n.necessarias < lead(n.necessarias) over w
              then lag(n.necessarias) over w else n.necessarias end as sugerida
  from (
    select f.revisao_id, f.id as funcao_id, m.mes, coalesce(h.horas, 0) as horas, f.custo_mes,
           -- o round(…, 6) tira a sujeira da divisão antes de arredondar para cima
           ceil(round(coalesce(h.horas, 0) / f.horas_mes, 6))::int as necessarias,
           a.pessoas as ajuste
    from funcoes_calc f
    join revisoes r on r.id = f.revisao_id
    cross join lateral generate_series(1, r.mo_meses) as m(mes)
    left join (
      select th.revisao_id, th.funcao_id, th.mes, sum(th.horas) as horas
      from tarefa_horas th join tarefas t on t.id = th.tarefa_id and t.forma = 'equipe'
      group by th.revisao_id, th.funcao_id, th.mes
    ) h on h.revisao_id = f.revisao_id and h.funcao_id = f.id and h.mes = m.mes
    left join equipe_ajustes a on a.revisao_id = f.revisao_id and a.funcao_id = f.id and a.mes = m.mes
  ) n
  window w as (partition by n.revisao_id, n.funcao_id order by n.mes)
) s;

-- resumo do histograma de cada revisão
create view mao_obra_calc with (security_invoker = true) as
select r.id as revisao_id, coalesce(h.horas, 0) as horas, coalesce(h.custo, 0) as custo_horas,
       coalesce(e.custo, 0) as custo_equipe, coalesce(e.custo, 0) - coalesce(h.custo, 0) as ociosidade,
       coalesce(e.pessoas, 0)::int as pessoas_mes
from revisoes r
left join (
  select th.revisao_id, sum(th.horas) as horas, sum(th.horas * f.custo_hora) as custo
  from tarefa_horas th
  join tarefas t on t.id = th.tarefa_id and t.forma = 'equipe'
  join funcoes_calc f on f.id = th.funcao_id
  group by th.revisao_id
) h on h.revisao_id = r.id
left join (select revisao_id, sum(custo) as custo, sum(pessoas) as pessoas from equipe_calc group by revisao_id) e on e.revisao_id = r.id;

-- Logo depois de criar uma obra as estatísticas do banco ainda são antigas, e o Postgres refazia o
-- histograma inteiro para cada tarefa (passava do limite de 8 s). "materialized" obriga a calcular uma vez só.
create view tarefas_calc with (security_invoker = true) as
with horas as materialized (
  select th.revisao_id, th.tarefa_id, sum(th.horas) as horas, sum(th.horas * f.custo_hora) as custo,
         bool_or(coalesce(f.salario, 0) = 0) as sem_salario
  from tarefa_horas th join funcoes_calc f on f.id = th.funcao_id
  group by th.revisao_id, th.tarefa_id
), resumo as materialized (
  select revisao_id, custo_horas, custo_equipe from mao_obra_calc
)
select v.id, v.revisao_id, v.apropriacao_id, v.ordem, v.nome, v.forma, v.unidade, v.qtd_param_id, v.qtd_texto, v.qtd,
       v.servico_id, v.servico, v.preco_base, v.mes_preco, v.preco_obra, v.preco_motivo,
       v.horas, v.custo_horas, v.total,
       case when v.forma = 'servico' then v.preco_serv when v.qtd > 0 then v.total / v.qtd end as preco_unit,
       v.obs, v.origem, v.alterado_em,
       array_remove(array[
         case when v.qtd is null then 'sem_quantidade' when v.qtd = 0 then 'quantidade_zero' end,
         case when v.forma = 'equipe' and v.horas = 0 then 'sem_horas' end,
         case when v.forma = 'equipe' and v.sem_salario then 'sem_salario' end,
         case when v.forma = 'servico' and coalesce(v.preco_serv, 0) = 0 then 'sem_preco' end
       ], null) as problemas
from (
  select b.*,
         case when b.forma = 'servico' then coalesce(b.qtd * b.preco_serv, 0)
              when m.custo_horas > 0   then b.custo_horas * m.custo_equipe / m.custo_horas
              else 0 end as total
  from (
    select t.id, t.revisao_id, t.apropriacao_id, t.ordem, t.nome, t.forma, t.unidade, t.qtd_param_id, t.qtd_texto,
           case when t.qtd_param_id is not null then p.valor else t.qtd end as qtd,
           t.servico_id, s.nome as servico, s.preco as preco_base, s.mes_preco, t.preco as preco_obra, t.preco_motivo,
           coalesce(t.preco, s.preco * ir.indice / si.indice) as preco_serv,
           coalesce(h.horas, 0) as horas, coalesce(h.custo, 0) as custo_horas, coalesce(h.sem_salario, false) as sem_salario,
           t.obs, t.origem, t.alterado_em
    from tarefas t
    join revisoes r on r.id = t.revisao_id
    join incc ir on ir.mes = r.mes_incc
    left join parametros p on p.id = t.qtd_param_id
    left join servicos s on s.id = t.servico_id
    left join incc si on si.mes = s.mes_preco
    left join horas h on h.revisao_id = t.revisao_id and h.tarefa_id = t.id
  ) b
  left join resumo m on m.revisao_id = b.revisao_id
) v;

create view pendencias with (security_invoker = true) as
  select c.revisao_id, c.apropriacao_id, c.subapropriacao_id, c.id as item_id, p.problema, c.nome as onde, null::int as tarefa_id
  from itens_calc c cross join lateral unnest(c.problemas) as p(problema)
union all
  select t.revisao_id, t.apropriacao_id, null, null, p.problema, t.nome, t.id
  from tarefas_calc t cross join lateral unnest(t.problemas) as p(problema)
union all
  select s.revisao_id, s.apropriacao_id, s.id, null, 'sub_vazia', s.nome, null
  from subapropriacoes s
  where not exists (select 1 from itens i where i.subapropriacao_id = s.id)
union all
  select a.revisao_id, a.id, null, null, 'sem_sienge', a.numero || ' ' || a.nome, null
  from apropriacoes a
  where coalesce(trim(a.codigo_sienge), '') = ''
    and (exists (select 1 from itens i join subapropriacoes s on s.id = i.subapropriacao_id where s.apropriacao_id = a.id)
         or exists (select 1 from tarefas t where t.apropriacao_id = a.id))
union all
  select a.revisao_id, a.id, null, null, 'indicador_zero', a.numero || ' ' || a.nome, null
  from apropriacoes a left join parametros p on p.id = a.indicador_id
  where coalesce(p.valor, 0) = 0
    and (exists (select 1 from itens i join subapropriacoes s on s.id = i.subapropriacao_id where s.apropriacao_id = a.id)
         or exists (select 1 from tarefas t where t.apropriacao_id = a.id))
union all
  select r.id, null, null, null, 'aptos_diferentes',
         'Torres: ' || t.n || ' aptos · Tipos de apto: ' || q.n || ' aptos', null
  from revisoes r
  cross join lateral (select coalesce(sum(aptos), 0) n from torres where revisao_id = r.id) t
  cross join lateral (select coalesce(sum(qtde), 0) n from tipos_apto where revisao_id = r.id) q
  where t.n <> q.n and t.n > 0 and q.n > 0
union all
  select e.revisao_id, null, null, null, 'equipe_menor', f.nome || ' · mês ' || string_agg(e.mes::text, ', ' order by e.mes), null
  from equipe_calc e join funcoes f on f.id = e.funcao_id
  where e.pessoas < e.necessarias
  group by e.revisao_id, f.id, f.nome
union all
  select m.revisao_id, null, null, null, 'equipe_sem_horas', 'Histograma', null
  from mao_obra_calc m where m.custo_equipe > 0 and m.custo_horas = 0;

create view apropriacoes_calc with (security_invoker = true) as
select a.*, coalesce(c.itens, 0)::int as itens, coalesce(c.material, 0) as material, coalesce(c.servico, 0) as servico,
       coalesce(c.material, 0) + coalesce(c.servico, 0) + coalesce(t.total, 0) as total,
       coalesce(p.n, 0)::int as pendencias,
       coalesce(t.total, 0) as mao_obra, coalesce(t.n, 0)::int as tarefas
from apropriacoes a
left join (
  select revisao_id, apropriacao_id, count(*) as itens,
         sum(total) filter (where classe = 'material') as material,
         sum(total) filter (where classe = 'servico')  as servico
  from itens_calc group by revisao_id, apropriacao_id
) c on c.revisao_id = a.revisao_id and c.apropriacao_id = a.id
left join (
  select revisao_id, apropriacao_id, count(*) as n, sum(total) as total from tarefas_calc group by revisao_id, apropriacao_id
) t on t.revisao_id = a.revisao_id and t.apropriacao_id = a.id
left join (
  select revisao_id, apropriacao_id, count(*) as n from pendencias group by revisao_id, apropriacao_id
) p on p.revisao_id = a.revisao_id and p.apropriacao_id = a.id;

create view revisoes_calc with (security_invoker = true) as
select r.*, o.nome as obra, o.cidade, o.ativa, i.indice as indice_incc,
       coalesce(c.itens, 0)::int as itens, coalesce(c.material, 0) as material, coalesce(c.servico, 0) as servico,
       coalesce(t.total, 0) as mao_obra, coalesce(t.n, 0)::int as tarefas,
       coalesce(c.total, 0) + coalesce(t.total, 0) as total, coalesce(p.n, 0)::int as pendencias,
       (select valor from parametros where revisao_id = r.id and chave = 'area_construida') as area_construida,
       (select valor from parametros where revisao_id = r.id and chave = 'aptos') as aptos
from revisoes r
join obras o on o.id = r.obra_id
join incc i on i.mes = r.mes_incc
left join (
  select revisao_id, count(*) as itens, sum(total) as total,
         sum(total) filter (where classe = 'material') as material,
         sum(total) filter (where classe = 'servico')  as servico
  from itens_calc group by revisao_id
) c on c.revisao_id = r.id
left join (select revisao_id, count(*) as n, sum(total) as total from tarefas_calc group by revisao_id) t on t.revisao_id = r.id
left join (select revisao_id, count(*) as n from pendencias group by revisao_id) p on p.revisao_id = r.id;

-- =============================================================================
-- Quem vê e quem edita
-- =============================================================================
create function minhas_obras() returns setof int
language sql stable security definer set search_path = orcai as $$
  select id from obras_do_sistema where (select tem('todas_obras'))
  union
  select a.obra_id from central.acesso_obras a join obras_do_sistema o on o.id = a.obra_id
   where a.pessoa_id = auth.uid() and a.sistema_id = 'orcai' and (select eh_usuario())
$$;

create function minhas_revisoes() returns setof int
language sql stable security definer set search_path = orcai as $$
  select id from revisoes where obra_id in (select minhas_obras())
$$;

-- revisão fechada não muda para ninguém
create function pode_editar_revisao(p_revisao int, p_permissao text) returns boolean
language sql stable security definer set search_path = orcai as $$
  select tem(p_permissao) and exists (
    select 1 from revisoes where id = p_revisao and situacao = 'edicao' and obra_id in (select minhas_obras()))
$$;

create function pode_editar_apropriacao(p_apropriacao int) returns boolean
language sql stable security definer set search_path = orcai as $$
  select exists (
    select 1 from apropriacoes a join revisoes r on r.id = a.revisao_id
    where a.id = p_apropriacao and r.situacao = 'edicao' and r.obra_id in (select minhas_obras())
      and (tem('editar_todas')
           or (tem('editar_levantamento') and (a.responsavel_id is null or a.responsavel_id = auth.uid()))))
$$;

create function pode_editar_sub(p_sub int) returns boolean
language sql stable security definer set search_path = orcai as $$
  select pode_editar_apropriacao((select apropriacao_id from subapropriacoes where id = p_sub))
$$;

create function pode_editar_tarefa(p_tarefa int) returns boolean
language sql stable security definer set search_path = orcai as $$
  select pode_editar_apropriacao((select apropriacao_id from tarefas where id = p_tarefa))
$$;

-- =============================================================================
-- Ações
-- =============================================================================
-- Inclui uma obra da lista comum: nasce com a R00, os parâmetros, as apropriações padrão e as funções da base
create function criar_obra(p_obra int, p_mes_incc date) returns int
language plpgsql security definer set search_path = orcai as $$
declare
  v_revisao int;
begin
  if not tem('cad_obras') then
    raise exception 'Você não tem permissão para incluir obras.';
  end if;
  if exists (select 1 from obras_do_sistema where id = p_obra) then raise exception 'Esta obra já está no Orçaí.'; end if;
  if not exists (select 1 from central.obras where id = p_obra and ativa) then raise exception 'Escolha uma obra ativa da lista comum.'; end if;
  insert into obras_do_sistema (id) values (p_obra);
  if not tem('todas_obras') then
    insert into central.acesso_obras (pessoa_id, sistema_id, obra_id) values (auth.uid(), 'orcai', p_obra) on conflict do nothing;
  end if;
  insert into revisoes (obra_id, numero, mes_incc) values (p_obra, 0, p_mes_incc) returning id into v_revisao;
  insert into parametros (revisao_id, nome, grupo, unidade, chave, automatico, valor_texto)
    select v_revisao, nome, grupo, unidade, chave, automatico, case when nome = 'VERBA' then '1' end
    from parametros_padrao order by id;
  insert into apropriacoes (revisao_id, disciplina_id, padrao_id, numero, nome, codigo_sienge, grupo, indicador_id)
    select v_revisao, p.disciplina_id, p.id, p.numero, p.nome, p.codigo_sienge, p.grupo, pa.id
    from apropriacoes_padrao p
    left join parametros pa on pa.revisao_id = v_revisao and normalizar(pa.nome) = normalizar(p.indicador)
    where p.ativo order by p.id;
  insert into funcoes (revisao_id, nome, ordem, salario, encargos)
    select v_revisao, nome, ordem, salario, encargos from funcoes_padrao where ativo order by ordem, id;
  return p_obra;
end $$;

-- -----------------------------------------------------------------------------
-- Copia uma subapropriação (com os itens) para outra apropriação, da mesma obra ou de outra.
-- De outra obra, o multiplicador é religado pelo nome do parâmetro. Se não existir lá,
-- fica vazio e vira pendência: a quantidade de aptos de uma obra nunca entra calada na outra.
-- -----------------------------------------------------------------------------
create function copiar_sub(p_sub int, p_apropriacao int, p_nome text default null) returns int
language plpgsql security invoker set search_path = orcai as $$
declare
  o subapropriacoes;
  v_revisao int;
  v_mesma boolean;
  v_nova int;
begin
  select * into o from subapropriacoes where id = p_sub;
  if not found then raise exception 'Subapropriação de origem não encontrada.'; end if;
  select revisao_id into v_revisao from apropriacoes where id = p_apropriacao;
  if v_revisao is null then raise exception 'Apropriação de destino não encontrada.'; end if;
  v_mesma := v_revisao = o.revisao_id;

  insert into subapropriacoes (apropriacao_id, nome, ordem, mult_param_id, mult_texto)
  values (
    p_apropriacao, coalesce(nullif(trim(p_nome), ''), o.nome),
    coalesce((select max(ordem) from subapropriacoes where apropriacao_id = p_apropriacao), 0) + 1,
    case when v_mesma then o.mult_param_id else (
      select d.id from parametros d join parametros og on normalizar(og.nome) = normalizar(d.nome)
      where og.id = o.mult_param_id and d.revisao_id = v_revisao) end,
    case when v_mesma then o.mult_texto end)
  returning id into v_nova;

  insert into itens (subapropriacao_id, ordem, tipo, classe, insumo_id, descricao, unidade, preco,
                     qtd_texto, mult_param_id, mult_texto, perda, perda_motivo, obs)
  select v_nova, i.ordem, case when i.insumo_id is null then 'verba' else 'insumo' end, i.classe, i.insumo_id,
         i.descricao, i.unidade, i.preco, i.qtd_texto,
         case when v_mesma then i.mult_param_id else (
           select d.id from parametros d join parametros og on normalizar(og.nome) = normalizar(d.nome)
           where og.id = i.mult_param_id and d.revisao_id = v_revisao) end,
         i.mult_texto, i.perda, i.perda_motivo, i.obs
  from itens i where i.subapropriacao_id = p_sub order by i.ordem, i.id;
  return v_nova;
end $$;

-- Grava várias células do histograma de uma vez: [{tarefa_id, funcao_id, mes, horas}].
-- Vazio ou zero apaga a célula.
create function gravar_horas(p_celulas jsonb) returns void
language plpgsql security invoker set search_path = orcai as $$
declare
  c record;
  v numeric;
begin
  if exists (select 1 from (select distinct (x ->> 'tarefa_id')::int as t from jsonb_array_elements(p_celulas) x) d
             where not coalesce(pode_editar_tarefa(d.t), false)) then
    raise exception 'Você não pode editar esta tarefa.';
  end if;
  for c in select * from jsonb_to_recordset(p_celulas) as x(tarefa_id int, funcao_id int, mes smallint, horas text) loop
    v := calcular(c.horas);
    if v < 0 then raise exception 'As horas não podem ser negativas.'; end if;
    if coalesce(v, 0) = 0 then
      delete from tarefa_horas where tarefa_id = c.tarefa_id and funcao_id = c.funcao_id and mes = c.mes;
    else
      insert into tarefa_horas (tarefa_id, funcao_id, mes, horas_texto) values (c.tarefa_id, c.funcao_id, c.mes, c.horas)
      on conflict (tarefa_id, funcao_id, mes) do update set horas_texto = excluded.horas_texto;
    end if;
  end loop;
end $$;

-- Início e duração do histograma. p_mover = as horas acompanham o novo início;
-- sem mover, cada hora continua no mesmo mês do calendário.
create function definir_periodo(p_revisao int, p_inicio date, p_meses int, p_mover boolean default true) returns void
language plpgsql security definer set search_path = orcai as $$
declare
  r revisoes;
  v_desloca int := 0;
  v_de int;
  v_ate int;
  v_horas tarefa_horas[];
  v_ajustes equipe_ajustes[];
begin
  if not pode_editar_revisao(p_revisao, 'editar_dados') then
    raise exception 'Você não pode editar os dados desta obra.';
  end if;
  if p_inicio is null or p_meses is null or p_meses not between 1 and 84 then
    raise exception 'Informe o mês de início e uma duração entre 1 e 84 meses.';
  end if;
  p_inicio := date_trunc('month', p_inicio)::date;
  select * into r from revisoes where id = p_revisao for update;
  if not p_mover and r.mo_inicio is not null then
    v_desloca := (extract(year from r.mo_inicio) - extract(year from p_inicio)) * 12
               + extract(month from r.mo_inicio) - extract(month from p_inicio);
  end if;
  select min(mes), max(mes) into v_de, v_ate from (
    select mes from tarefa_horas where revisao_id = p_revisao
    union all select mes from equipe_ajustes where revisao_id = p_revisao) x;
  if v_de + v_desloca < 1 then
    raise exception 'Há horas lançadas antes do novo início. Apague-as ou escolha levar as horas junto.';
  elsif v_ate + v_desloca > p_meses then
    raise exception 'Há horas lançadas até o mês % do novo período. Aumente a duração ou apague-as.', v_ate + v_desloca;
  end if;
  if v_desloca <> 0 then
    select array_agg(h) into v_horas   from tarefa_horas h   where h.revisao_id = p_revisao;
    select array_agg(a) into v_ajustes from equipe_ajustes a where a.revisao_id = p_revisao;
    delete from tarefa_horas   where revisao_id = p_revisao;
    delete from equipe_ajustes where revisao_id = p_revisao;
  end if;
  update revisoes set mo_inicio = p_inicio, mo_meses = p_meses where id = p_revisao;
  if v_desloca <> 0 then
    insert into tarefa_horas (tarefa_id, funcao_id, mes, horas_texto)
      select h.tarefa_id, h.funcao_id, h.mes + v_desloca, h.horas_texto from unnest(v_horas) h;
    insert into equipe_ajustes (funcao_id, mes, pessoas)
      select a.funcao_id, a.mes + v_desloca, a.pessoas from unnest(v_ajustes) a;
  end if;
end $$;

-- Traz as tarefas padrão que ainda faltam, sem horas. Devolve quantas entraram.
create function incluir_tarefas_padrao(p_revisao int) returns int
language plpgsql security invoker set search_path = orcai as $$
declare
  n int;
begin
  insert into tarefas (apropriacao_id, ordem, nome, unidade, qtd_param_id, qtd_texto, obs)
  select a.id, tp.ordem, tp.nome, tp.unidade, p.id, case when tp.unidade = 'VERBA' then '1' end, tp.obs
  from tarefas_padrao tp
  join apropriacoes a on a.padrao_id = tp.apropriacao_padrao_id and a.revisao_id = p_revisao and a.situacao <> 'nao_se_aplica'
  left join parametros p on p.revisao_id = p_revisao and normalizar(p.nome) = normalizar(tp.unidade) and tp.unidade <> 'VERBA'
  where tp.ativo and pode_editar_apropriacao(a.id)
    and not exists (select 1 from tarefas t where t.apropriacao_id = a.id and normalizar(t.nome) = normalizar(tp.nome))
  order by tp.ordem, tp.id;
  get diagnostics n = row_count;
  return n;
end $$;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table incc                enable row level security;

alter table disciplinas         enable row level security;
alter table insumos             enable row level security;
alter table apropriacoes_padrao enable row level security;
alter table parametros_padrao   enable row level security;
alter table obras_do_sistema    enable row level security;
alter table revisoes            enable row level security;
alter table torres              enable row level security;
alter table tipos_apto          enable row level security;
alter table parametros          enable row level security;
alter table apropriacoes        enable row level security;
alter table subapropriacoes     enable row level security;
alter table itens               enable row level security;
alter table precos_obra         enable row level security;

create policy ler      on incc                for select to authenticated using ((select eh_usuario()));
create policy escrever on incc                for all    to authenticated using ((select tem('cad_base')))   with check ((select tem('cad_base')));
create policy ler      on disciplinas         for select to authenticated using ((select eh_usuario()));
create policy escrever on disciplinas         for all    to authenticated using ((select tem('cad_padrao'))) with check ((select tem('cad_padrao')));
create policy ler      on insumos             for select to authenticated using ((select eh_usuario()));
create policy escrever on insumos             for all    to authenticated using ((select tem('cad_base')))   with check ((select tem('cad_base')));
create policy ler      on apropriacoes_padrao for select to authenticated using ((select eh_usuario()));
create policy escrever on apropriacoes_padrao for all    to authenticated using ((select tem('cad_padrao'))) with check ((select tem('cad_padrao')));
create policy ler      on parametros_padrao   for select to authenticated using ((select eh_usuario()));
create policy ler      on obras_do_sistema for select to authenticated using (id in (select minhas_obras()));
create policy editar   on obras_do_sistema for update to authenticated using ((select tem('cad_obras')) and id in (select minhas_obras())) with check ((select tem('cad_obras')));
create policy excluir  on obras_do_sistema for delete to authenticated using ((select tem('cad_obras')) and id in (select minhas_obras()));
create policy ler      on revisoes for select to authenticated using (obra_id in (select minhas_obras()));
create policy editar   on revisoes for update to authenticated using (pode_editar_revisao(id, 'editar_dados')) with check (situacao = 'edicao');
create policy ler      on torres     for select to authenticated using (revisao_id in (select minhas_revisoes()));
create policy ler      on tipos_apto for select to authenticated using (revisao_id in (select minhas_revisoes()));
create policy ler      on parametros for select to authenticated using (revisao_id in (select minhas_revisoes()));
create policy criar    on parametros for insert to authenticated with check (pode_editar_revisao(revisao_id, 'editar_dados') and chave is null);
create policy editar   on parametros for update to authenticated using (pode_editar_revisao(revisao_id, 'editar_dados')) with check (pode_editar_revisao(revisao_id, 'editar_dados'));
create policy excluir  on parametros for delete to authenticated using (pode_editar_revisao(revisao_id, 'editar_dados') and chave is null);
create policy ler      on apropriacoes for select to authenticated using (revisao_id in (select minhas_revisoes()));
create policy criar    on apropriacoes for insert to authenticated with check (pode_editar_revisao(revisao_id, 'estrutura'));

create policy editar   on apropriacoes for update to authenticated
  using (pode_editar_revisao(revisao_id, 'estrutura') or pode_editar_apropriacao(id))
  with check (revisao_id in (select minhas_revisoes()));

create policy excluir  on apropriacoes for delete to authenticated using (pode_editar_revisao(revisao_id, 'estrutura'));
create policy ler      on subapropriacoes for select to authenticated using (revisao_id in (select minhas_revisoes()));
create policy ler      on itens           for select to authenticated using (revisao_id in (select minhas_revisoes()));
create policy ler      on precos_obra     for select to authenticated using (revisao_id in (select minhas_revisoes()));

-- Escrita separada da leitura: "for all" faria o banco conferir a permissão de editar em cada linha lida
do $$
declare
  t text;
  regra text;
begin
  for t, regra in values
    ('itens',            'pode_editar_sub(subapropriacao_id)'),
    ('subapropriacoes',  'pode_editar_apropriacao(apropriacao_id)'),
    ('precos_obra',      'pode_editar_revisao(revisao_id, ''editar_dados'')'),
    ('torres',           'pode_editar_revisao(revisao_id, ''editar_dados'')'),
    ('tipos_apto',       'pode_editar_revisao(revisao_id, ''editar_dados'')')
  loop
    execute format('create policy criar   on %I for insert to authenticated with check (%s)', t, regra);
    execute format('create policy editar  on %I for update to authenticated using (%s) with check (%s)', t, regra, regra);
    execute format('create policy excluir on %I for delete to authenticated using (%s)', t, regra);
  end loop;
end $$;

-- O mesmo para a mão de obra
do $$
declare
  t text;
  regra text;
begin
  for t, regra in values
    ('funcoes_padrao', null), ('servicos', null), ('tarefas_padrao', null),
    ('funcoes',        'pode_editar_revisao(revisao_id, ''editar_dados'')'),
    ('equipe_ajustes', 'pode_editar_revisao(revisao_id, ''editar_dados'')'),
    ('tarefas',        'pode_editar_apropriacao(apropriacao_id)'),
    ('tarefa_horas',   'pode_editar_tarefa(tarefa_id)')
  loop
    execute format('alter table %I enable row level security', t);
    if regra is null then
      execute format('create policy ler on %I for select to authenticated using ((select eh_usuario()))', t);
      regra := format('(select tem(%L))', case when t = 'tarefas_padrao' then 'cad_padrao' else 'cad_base' end);
    else
      execute format('create policy ler on %I for select to authenticated using (revisao_id in (select minhas_revisoes()))', t);
    end if;
    execute format('create policy criar   on %I for insert to authenticated with check (%s)', t, regra);
    execute format('create policy editar  on %I for update to authenticated using (%s) with check (%s)', t, regra, regra);
    execute format('create policy excluir on %I for delete to authenticated using (%s)', t, regra);
  end loop;
end $$;

-- quem só edita o levantamento muda a situação da apropriação, mas não a estrutura dela
create function proteger_apropriacao() returns trigger
language plpgsql security definer set search_path = orcai as $$
begin
  if auth.uid() is not null and not tem('estrutura')
     and (to_jsonb(new) - 'situacao') <> (to_jsonb(old) - 'situacao') then
    raise exception 'Você só pode mudar a situação desta apropriação.';
  end if;
  return new;
end $$;
create trigger proteger before update on apropriacoes for each row execute function proteger_apropriacao();

-- -----------------------------------------------------------------------------
-- Liberações
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema orcai from public;
grant select, insert, update, delete on all tables in schema orcai to authenticated;
grant usage, select on all sequences in schema orcai to authenticated;
grant execute on all functions in schema orcai to authenticated;
revoke insert, update, delete on parametros_padrao, historico, obras, itens_calc, pendencias, apropriacoes_calc, revisoes_calc,
  funcoes_calc, equipe_calc, mao_obra_calc, tarefas_calc from authenticated;
-- obra e revisão nascem só por criar_obra(); fechar revisão é da próxima fase do Orçaí
revoke insert, update on obras_do_sistema from authenticated;
grant update (ativa) on obras_do_sistema to authenticated;
revoke insert, update, delete on revisoes from authenticated;
grant update (mes_incc, horas_dia, dias_mes) on revisoes to authenticated;

reset check_function_bodies;

reset search_path;

-- -----------------------------------------------------------------------------
-- Só no Supabase (o banco de teste não tem essa parte)
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    alter role authenticator set pgrst.db_schemas = 'public, graphql_public, central, atarefando, orcai';
    notify pgrst, 'reload config';
    notify pgrst, 'reload schema';
  end if;
end $$;
