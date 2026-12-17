-- Cópia dos dados no formato da planilha antiga do Bora Instal: mesmas abas, mesmas colunas, tudo em texto.
-- Serve para voltar ao programa anterior sem perder o que foi lançado aqui. Sem senhas e sem as anotações, que são de cada pessoa.
set search_path = bora;

-- Quem tinha outro nome na planilha (ex.: sem o sobrenome).
create table nomes_planilha (
  pessoa_id uuid primary key references central.pessoas on delete cascade,
  nome      text not null unique
);
alter table nomes_planilha enable row level security;

create function nome_planilha(p text) returns text
language sql stable set search_path = bora as $$
  select coalesce((select n.nome from nomes_planilha n join central.pessoas q on q.id = n.pessoa_id where q.nome = p limit 1), p, '')
$$;

create function hora_planilha(t timestamptz) returns text
language sql stable as $$ select coalesce(to_char(t at time zone 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS'), '') $$;

-- valores de uma sugestão: nomes no lugar dos números, e listas como texto
create function valores_planilha(v jsonb) returns text
language sql stable set search_path = bora as $$
  select coalesce(jsonb_object_agg(k, case
           when k = 'obra' and t <> '' then coalesce((select nome from central.obras where id::text = t), 'Geral')
           when k = 'responsavel' and t <> '' then nome_planilha(nome_de(t::uuid))
           else t end)::text, '{}')
    from (select k, coalesce(v ->> k, '') t from jsonb_object_keys(v) k) x
$$;

create function copia_planilha() returns jsonb
language plpgsql stable security definer set search_path = bora as $$
declare
  v_extras text[] := array(select id from campos_categoria order by categoria, ordem, rotulo);
begin
  perform exigir(eu(), 'gerenciar_permissoes', 'Só o gestor pode baixar a cópia dos dados.');
  return jsonb_build_array(
    jsonb_build_object('nome', 'demandas',
      'colunas', to_jsonb(array['id', 'titulo', 'obra', 'categoria', 'descricao', 'responsavel', 'prioridade', 'status', 'proximo_passo', 'aguardando_quem', 'prazo', 'prazo_original',
        'qtd_reprogramacoes', 'data_criacao', 'data_inicio_prevista', 'data_inicio', 'data_conclusao', 'ultima_atualizacao', 'atualizado_por', 'criado_por', 'observacoes', 'revisao', 'etapas'] || v_extras),
      'linhas', (select coalesce(jsonb_agg(d.campos || jsonb_build_object('id', d.id, 'titulo', d.titulo, 'obra', coalesce(o.nome, 'Geral'), 'categoria', d.categoria, 'descricao', d.descricao,
          'responsavel', nome_planilha(nome_de(d.responsavel)), 'prioridade', d.prioridade, 'status', d.status, 'aguardando_quem', d.aguardando_quem, 'prazo', iso(d.prazo),
          'prazo_original', iso(d.prazo_original), 'qtd_reprogramacoes', d.qtd_reprogramacoes, 'data_criacao', iso(d.data_criacao), 'data_inicio_prevista', iso(d.data_inicio_prevista),
          'data_inicio', iso(d.data_inicio), 'data_conclusao', iso(d.data_conclusao), 'ultima_atualizacao', hora_planilha(d.ultima_atualizacao), 'atualizado_por', nome_planilha(d.atualizado_por),
          'criado_por', nome_planilha(d.criado_por), 'observacoes', d.observacoes, 'revisao', d.revisao, 'etapas', d.etapas) order by d.id), '[]')
        from demandas d left join central.obras o on o.id = d.obra_id)),
    jsonb_build_object('nome', 'historico', 'colunas', array['data_hora', 'id_demanda', 'usuario', 'campo', 'valor_antes', 'valor_depois'],
      'linhas', (select coalesce(jsonb_agg(jsonb_build_object('data_hora', hora_planilha(em), 'id_demanda', coalesce(demanda_id::text, 'acessos'), 'usuario', nome_planilha(quem), 'campo', campo,
          'valor_antes', nome_planilha(antes), 'valor_depois', nome_planilha(depois)) order by em, id), '[]') from historico)),
    jsonb_build_object('nome', 'sugestoes', 'colunas', array['id', 'tipo', 'id_demanda', 'autor', 'data_criacao', 'atualizada_em', 'situacao', 'valores', 'valores_antes', 'motivo', 'decidido_por',
        'decidido_em', 'comentario', 'valores_aplicados', 'registro'],
      'linhas', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'tipo', tipo, 'id_demanda', demanda_id, 'autor', nome_planilha(nome_de(autor)), 'data_criacao', hora_planilha(criada_em),
          'atualizada_em', hora_planilha(atualizada_em), 'situacao', situacao, 'valores', valores_planilha(valores), 'valores_antes', valores_planilha(valores_antes), 'motivo', motivo,
          'decidido_por', nome_planilha(decidido_por), 'decidido_em', hora_planilha(decidido_em), 'comentario', comentario,
          'valores_aplicados', case when valores_aplicados is not null then valores_planilha(valores_aplicados) end, 'registro', registro) order by id), '[]') from sugestoes)),
    jsonb_build_object('nome', 'listas', 'colunas', array['obras', 'categorias', 'status', 'prioridades'],
      'linhas', (select jsonb_agg(jsonb_build_object('obras', a, 'categorias', b, 'status', c, 'prioridades', d)) from unnest(
          array(select nome from central.obras where ativa order by nome) || 'Geral'::text, array(select nome from categorias where ativa order by ordem, nome),
          array['Não Iniciada', 'Em Andamento', 'Em Revisão', 'Bloqueada', 'Concluída', 'Cancelada'], array['Urgente', 'Alta', 'Média', 'Baixa']) x(a, b, c, d))),
    jsonb_build_object('nome', 'config', 'colunas', array['chave', 'valor'],
      'linhas', (select jsonb_agg(jsonb_build_object('chave', chave, 'valor', valor) order by chave) from (select chave, valor::text from config
          -- sem esta linha, o programa antigo acharia que as permissões são novas e mexeria nos cargos
          union all select 'permissoes_conhecidas', string_agg(chave, ',' order by ordem) || ',tela_feedback,config_pessoas,config_pin,config_senhas,config_importar' from central.permissoes where sistema_id = 'bora') x)),
    jsonb_build_object('nome', 'campos_categoria', 'colunas', array['id', 'categoria', 'rotulo', 'tipo', 'opcoes', 'ordem', 'condicoes', 'efeito', 'obrigatorio', 'farol', 'ajuda', 'sistema', 'ativo', 'protegido'],
      'linhas', (select jsonb_agg(jsonb_build_object('id', id, 'categoria', categoria, 'rotulo', rotulo, 'tipo', tipo, 'opcoes', case when opcoes <> '{}' then to_jsonb(opcoes) end, 'ordem', ordem,
          'condicoes', case when condicoes <> '[]' then condicoes end, 'efeito', efeito, 'obrigatorio', obrigatorio, 'farol', farol, 'ajuda', ajuda, 'sistema', case when sistema then 'sim' end,
          'ativo', case when ativo then 'sim' else 'não' end, 'protegido', case when protegido then 'sim' else 'não' end) order by categoria, ordem, rotulo) from campos_categoria)),
    jsonb_build_object('nome', 'grupos', 'colunas', array['id', 'nome', 'lideres'],
      'linhas', (select coalesce(jsonb_agg(jsonb_build_object('id', 'grupo_' || id, 'nome', nome,
          'lideres', (select string_agg(nome_planilha(nome_de(l.pessoa_id)), ', ' order by nome_de(l.pessoa_id)) from grupo_lideres l where l.grupo_id = g.id)) order by id), '[]') from grupos g)),
    -- nome diferente de propósito: a aba "usuarios" da planilha guarda as senhas e não pode ser trocada
    jsonb_build_object('nome', 'pessoas (conferir)', 'colunas', array['nome', 'cargo', 'ativo', 'grupo'],
      'linhas', (select coalesce(jsonb_agg(jsonb_build_object('nome', nome_planilha(p.nome), 'cargo', f.nome, 'ativo', case when p.ativo then 'sim' else 'não' end,
          'grupo', (select 'grupo_' || grupo_id from grupo_pessoas g where g.pessoa_id = p.id)) order by p.nome), '[]')
        from central.pessoas p join central.acessos a on a.pessoa_id = p.id and a.sistema_id = 'bora' join central.perfis f on f.id = a.perfil_id)));
end $$;

revoke execute on function nome_planilha(text), hora_planilha(timestamptz), valores_planilha(jsonb), copia_planilha() from public;
grant execute on function copia_planilha() to authenticated;

reset search_path;
do $$ begin if exists (select 1 from pg_roles where rolname = 'authenticator') then notify pgrst, 'reload schema'; end if; end $$;
