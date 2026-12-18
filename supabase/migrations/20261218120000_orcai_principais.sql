-- Apropriações principais de instalações (o "grupo macro" do resumo das planilhas):
-- vistorias, custos administrativos, elétrica/sistemas/SPDA e hidrossanitárias/incêndio.
-- A aba Resumo da obra mostra o custo delas separado do total. Quem cuida da lista padrão pode mudar.
set search_path = orcai;

alter table apropriacoes_padrao add column principal boolean not null default false;

update apropriacoes_padrao set principal = true
 where numero ~ '^(1|2|4|5|6)\.\d+$'
    or numero in ('26.1', '26.2', '26.3', '26.4', '26.6', '26.7', '26.8', '26.9', '26.10', '26.11', '26.12');
