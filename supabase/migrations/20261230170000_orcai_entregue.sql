-- Obra entregue: o orçamento para de seguir a base de preços.
-- Ao marcar, guarda uma cópia do que a obra usa da base (insumos, serviços e INCC) e o cálculo passa a ler a cópia.
-- Obra entregue só o gestor edita, reabre ou exclui.
-- Ao desmarcar, a cópia é apagada e a obra volta a seguir a base. Preço só desta obra (precos_obra) continua valendo antes.
set search_path = orcai;

create table entregas (
  revisao_id   int primary key references revisoes on delete cascade,
  entregue_em  timestamptz not null default now(),
  entregue_por uuid default auth.uid()
);
create table entrega_insumos (
  revisao_id int not null references entregas on delete cascade,
  insumo_id  int not null references insumos,
  codigo     text not null,
  nome       text not null,
  unidade    text not null,
  preco      numeric,
  mes_preco  date,
  perda      numeric not null,
  ativo      boolean not null,
  primary key (revisao_id, insumo_id)
);
create table entrega_servicos (
  revisao_id int not null references entregas on delete cascade,
  servico_id int not null references servicos,
  nome       text not null,
  preco      numeric,
  mes_preco  date,
  primary key (revisao_id, servico_id)
);
create table entrega_incc (
  revisao_id int not null references entregas on delete cascade,
  mes        date not null,
  indice     numeric not null,
  primary key (revisao_id, mes)
);

-- Quem vê a obra lê; só o gestor marca e desmarca. As cópias só o banco escreve.
alter table entregas enable row level security;
alter table entrega_insumos enable row level security;
alter table entrega_servicos enable row level security;
alter table entrega_incc enable row level security;
create policy ler     on entregas for select to authenticated using (revisao_id in (select minhas_revisoes()));
create policy criar   on entregas for insert to authenticated with check ((select eh_gestor()) and revisao_id in (select minhas_revisoes()));
create policy excluir on entregas for delete to authenticated using ((select eh_gestor()) and revisao_id in (select minhas_revisoes()));
create policy ler on entrega_insumos  for select to authenticated using (revisao_id in (select minhas_revisoes()));
create policy ler on entrega_servicos for select to authenticated using (revisao_id in (select minhas_revisoes()));
create policy ler on entrega_incc     for select to authenticated using (revisao_id in (select minhas_revisoes()));
revoke all on entregas, entrega_insumos, entrega_servicos, entrega_incc from public, anon, authenticated;
grant select on entregas, entrega_insumos, entrega_servicos, entrega_incc to authenticated;
grant insert (revisao_id), delete on entregas to authenticated;

-- toda edição da obra (levantamento, mão de obra, dados e preços) passa por estas funções
create function aceita_edicao(p_revisao int) returns boolean
language sql stable security definer set search_path = orcai as $$
  select exists (select 1 from revisoes where id = p_revisao and situacao = 'edicao')
     and (not exists (select 1 from entregas where revisao_id = p_revisao) or eh_gestor())
$$;
revoke all on function aceita_edicao(int) from public, anon;
grant execute on function aceita_edicao(int) to authenticated;

create or replace function pode_editar_revisao(p_revisao int, p_permissao text) returns boolean
language sql stable security definer set search_path = orcai as $$
  select tem(p_permissao) and aceita_edicao(p_revisao) and exists (
    select 1 from revisoes where id = p_revisao and obra_id in (select minhas_obras()))
$$;
create or replace function pode_editar_apropriacao(p_apropriacao int) returns boolean
language sql stable security definer set search_path = orcai as $$
  select exists (
    select 1 from apropriacoes a join revisoes r on r.id = a.revisao_id
    where a.id = p_apropriacao and aceita_edicao(r.id) and r.obra_id in (select minhas_obras())
      and (tem('editar_todas')
           or (tem('editar_levantamento') and (a.responsavel_id is null or a.responsavel_id = auth.uid()))))
$$;
alter policy editar on apropriacoes with check (revisao_id in (select minhas_revisoes()) and aceita_edicao(revisao_id));
alter policy excluir on obras_do_sistema using ((select tem('cad_obras')) and id in (select minhas_obras())
  and ((select eh_gestor()) or not exists (select 1 from entregas e join revisoes r on r.id = e.revisao_id where r.obra_id = obras_do_sistema.id)));

create function copiar_base_entrega() returns trigger
language plpgsql security definer set search_path = orcai as $$
begin
  insert into entrega_insumos
    select new.revisao_id, id, codigo, nome, unidade, preco, mes_preco, perda, ativo from insumos
    where id in (select insumo_id from itens where revisao_id = new.revisao_id);
  insert into entrega_servicos
    select new.revisao_id, id, nome, preco, mes_preco from servicos
    where id in (select servico_id from tarefas where revisao_id = new.revisao_id);
  insert into entrega_incc select new.revisao_id, mes, indice from incc;
  return new;
end $$;
create trigger copiar after insert on entregas for each row execute function copiar_base_entrega();
create trigger hist after insert or delete on entregas for each row execute function registrar_historico();

-- insumo ou serviço que entra depois numa obra entregue também fica com o preço do dia
create function copiar_insumo_entrega() returns trigger
language plpgsql security definer set search_path = orcai as $$
begin
  insert into entrega_insumos
    select e.revisao_id, i.id, i.codigo, i.nome, i.unidade, i.preco, i.mes_preco, i.perda, i.ativo
    from entregas e, insumos i where e.revisao_id = new.revisao_id and i.id = new.insumo_id
  on conflict do nothing;
  return new;
end $$;
create trigger copiar_entrega after insert or update of insumo_id on itens
  for each row when (new.insumo_id is not null) execute function copiar_insumo_entrega();

create function copiar_servico_entrega() returns trigger
language plpgsql security definer set search_path = orcai as $$
begin
  insert into entrega_servicos
    select e.revisao_id, s.id, s.nome, s.preco, s.mes_preco
    from entregas e, servicos s where e.revisao_id = new.revisao_id and s.id = new.servico_id
  on conflict do nothing;
  return new;
end $$;
create trigger copiar_entrega after insert or update of servico_id on tarefas
  for each row when (new.servico_id is not null) execute function copiar_servico_entrega();
revoke all on function copiar_base_entrega(), copiar_insumo_entrega(), copiar_servico_entrega() from public, anon, authenticated;

create or replace function preparar_item() returns trigger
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
    if new.perda = coalesce((select perda from entrega_insumos where revisao_id = new.revisao_id and insumo_id = new.insumo_id),
                            (select perda from insumos where id = new.insumo_id)) then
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

create or replace view itens_calc with (security_invoker = true) as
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
         v.codigo,
         coalesce(v.nome, i.descricao)        as nome,
         coalesce(v.unidade, i.unidade)       as unidade,
         coalesce(v.ativo, true)              as insumo_ativo,
         i.qtd_texto, i.qtd,
         (i.mult_param_id is not null or i.mult_texto is not null) as mult_proprio,
         i.mult_param_id, i.mult_texto,
         case when i.mult_param_id is not null then pi.valor
              when i.mult_texto is not null    then i.mult
              when s.mult_param_id is not null then ps.valor
              else s.mult end                 as multiplicador,
         coalesce(i.perda, v.perda, 0)        as perda,
         v.perda                              as perda_base,
         i.perda_motivo,
         case when i.insumo_id is null then i.preco else coalesce(po.preco, v.preco) end as preco_base,
         case when i.insumo_id is not null then coalesce(po.mes_preco, v.mes_preco) end    as mes_preco,
         (po.preco is not null)               as preco_da_obra,
         po.motivo                            as preco_motivo,
         -- preço da base é trazido para o INCC travado; verba vale o que foi digitado
         case when i.insumo_id is null then i.preco
              else coalesce(po.preco, v.preco) * coalesce(er.indice, ir.indice) / coalesce(ei.indice, ii.indice) end as preco_unit,
         r.arredondamento,
         i.obs, i.alterado_em, i.alterado_por
  from itens i
  join subapropriacoes s   on s.id = i.subapropriacao_id
  join revisoes r          on r.id = i.revisao_id
  join incc ir             on ir.mes = r.mes_incc
  left join insumos ins    on ins.id = i.insumo_id
  left join entrega_insumos en on en.revisao_id = i.revisao_id and en.insumo_id = i.insumo_id
  -- obra entregue lê a cópia inteira, até o que estava vazio; as outras leem a base
  cross join lateral (select
    case when en.insumo_id is null then ins.codigo    else en.codigo    end as codigo,
    case when en.insumo_id is null then ins.nome      else en.nome      end as nome,
    case when en.insumo_id is null then ins.unidade   else en.unidade   end as unidade,
    case when en.insumo_id is null then ins.preco     else en.preco     end as preco,
    case when en.insumo_id is null then ins.mes_preco else en.mes_preco end as mes_preco,
    case when en.insumo_id is null then ins.perda     else en.perda     end as perda,
    case when en.insumo_id is null then ins.ativo     else en.ativo     end as ativo) v
  left join precos_obra po on po.revisao_id = i.revisao_id and po.insumo_id = i.insumo_id
  left join incc ii        on ii.mes = coalesce(po.mes_preco, v.mes_preco)
  left join entrega_incc er on er.revisao_id = i.revisao_id and er.mes = r.mes_incc
  left join entrega_incc ei on ei.revisao_id = i.revisao_id and ei.mes = coalesce(po.mes_preco, v.mes_preco)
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

create or replace view tarefas_calc with (security_invoker = true) as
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
           t.servico_id, sv.nome as servico, sv.preco as preco_base, sv.mes_preco, t.preco as preco_obra, t.preco_motivo,
           coalesce(t.preco, sv.preco * coalesce(er.indice, ir.indice) / coalesce(ei.indice, si.indice)) as preco_serv,
           coalesce(h.horas, 0) as horas, coalesce(h.custo, 0) as custo_horas, coalesce(h.sem_salario, false) as sem_salario,
           t.obs, t.origem, t.alterado_em
    from tarefas t
    join revisoes r on r.id = t.revisao_id
    join incc ir on ir.mes = r.mes_incc
    left join parametros p on p.id = t.qtd_param_id
    left join servicos s on s.id = t.servico_id
    left join entrega_servicos en on en.revisao_id = t.revisao_id and en.servico_id = t.servico_id
    cross join lateral (select
      case when en.servico_id is null then s.nome      else en.nome      end as nome,
      case when en.servico_id is null then s.preco     else en.preco     end as preco,
      case when en.servico_id is null then s.mes_preco else en.mes_preco end as mes_preco) sv
    left join incc si on si.mes = sv.mes_preco
    left join entrega_incc er on er.revisao_id = t.revisao_id and er.mes = r.mes_incc
    left join entrega_incc ei on ei.revisao_id = t.revisao_id and ei.mes = sv.mes_preco
    left join horas h on h.revisao_id = t.revisao_id and h.tarefa_id = t.id
  ) b
  left join resumo m on m.revisao_id = b.revisao_id
) v;

create or replace view revisoes_calc with (security_invoker = true) as
select r.*, o.nome as obra, o.cidade, o.ativa, coalesce(er.indice, i.indice) as indice_incc,
       coalesce(c.itens, 0)::int as itens, coalesce(c.material, 0) as material, coalesce(c.servico, 0) as servico,
       coalesce(t.total, 0) as mao_obra, coalesce(t.n, 0)::int as tarefas,
       coalesce(c.total, 0) + coalesce(t.total, 0) as total, coalesce(p.n, 0)::int as pendencias,
       (select valor from parametros where revisao_id = r.id and chave = 'area_construida') as area_construida,
       (select valor from parametros where revisao_id = r.id and chave = 'aptos') as aptos,
       en.entregue_em
from revisoes r
join obras o on o.id = r.obra_id
join incc i on i.mes = r.mes_incc
left join entregas en on en.revisao_id = r.id
left join entrega_incc er on er.revisao_id = r.id and er.mes = r.mes_incc
left join (
  select revisao_id, count(*) as itens, sum(total) as total,
         sum(total) filter (where classe = 'material') as material,
         sum(total) filter (where classe = 'servico')  as servico
  from itens_calc group by revisao_id
) c on c.revisao_id = r.id
left join (select revisao_id, count(*) as n, sum(total) as total from tarefas_calc group by revisao_id) t on t.revisao_id = r.id
left join (select revisao_id, count(*) as n from pendencias group by revisao_id) p on p.revisao_id = r.id;

reset search_path;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    notify pgrst, 'reload schema';
  end if;
end $$;
