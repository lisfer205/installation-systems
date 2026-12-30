-- Apropriação aprovada: itens, subapropriações, tarefas e horas só o gestor muda.
-- Todas as políticas dessas tabelas passam por pode_editar_apropriacao.
create or replace function orcai.pode_editar_apropriacao(p_apropriacao int) returns boolean
language sql stable security definer set search_path = orcai as $$
  select exists (
    select 1 from apropriacoes a join revisoes r on r.id = a.revisao_id
    where a.id = p_apropriacao and aceita_edicao(r.id) and r.obra_id in (select minhas_obras())
      and (a.situacao <> 'aprovada' or eh_gestor())
      and (tem('editar_todas')
           or (tem('editar_levantamento') and (a.responsavel_id is null or a.responsavel_id = auth.uid()))))
$$;
