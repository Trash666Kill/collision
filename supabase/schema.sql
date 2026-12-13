-- Collision — schema do Supabase.
-- Rode uma vez em: Supabase → SQL Editor → New query → cole tudo → Run.
-- Pode rodar de novo sem perder dados (usa IF NOT EXISTS / OR REPLACE).

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------
create table if not exists public.hosts (
  ip           text primary key check (ip ~ '^10\.64\.\d{1,3}\.\d{1,3}$'),
  hostname     text not null check (hostname ~ '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$' and length(hostname) <= 63),
  funcao       text not null default '' check (length(funcao) <= 80),
  mac          text not null default '' check (mac = '' or mac ~ '^([0-9a-f]{2}:){5}[0-9a-f]{2}$'),
  so           text not null default '' check (length(so) <= 60),
  responsavel  text not null default '' check (length(responsavel) <= 60),
  status       text not null default 'ativo' check (status in ('ativo', 'reservado', 'desativado')),
  notas        text not null default '' check (length(notas) <= 500),
  vinculo      text not null default '',          -- IP do serviço, quando este host é a gerência dele
  atualizado   timestamptz not null default now(),
  por          text not null default ''
);

create table if not exists public.stacks (
  vlan         integer primary key check (vlan between 1200 and 4031 and vlan % 100 <= 31),
  nome         text not null check (length(nome) between 1 and 60),
  responsavel  text not null default '' check (length(responsavel) <= 60),
  notas        text not null default '' check (length(notas) <= 500),
  atualizado   timestamptz not null default now(),
  por          text not null default ''
);

-- Ajustes da ferramenta: 'titulo' (subtítulo do topo), 'cores' (mapa), 'papeis' (nomes das posições).
create table if not exists public.config (
  chave        text primary key,
  valor        jsonb not null,
  atualizado   timestamptz not null default now(),
  por          text not null default ''
);

create table if not exists public.log (
  id           bigint generated always as identity primary key,
  em           timestamptz not null default now(),
  por          text not null default '',
  acao         text not null,
  alvo         text not null default '',
  antes        jsonb,
  depois       jsonb
);
create index if not exists log_em_idx on public.log (em desc);

-- Quem respondeu na rede e quando (gravado pelo agente, agente/collision-agente.py).
create table if not exists public.presenca (
  ip           text primary key check (ip ~ '^10\.64\.\d{1,3}\.\d{1,3}$'),
  visto        timestamptz not null default now(),
  mac          text not null default '',
  fonte        text not null default ''
);

-- ---------------------------------------------------------------------------
-- Migrações (rodam também em bancos criados por versões anteriores deste arquivo)
-- ---------------------------------------------------------------------------
-- Máquina física em que o host roda (IP de outro host), para agrupar serviços da mesma máquina.
alter table public.hosts add column if not exists maquina text not null default ''
  check (maquina = '' or maquina ~ '^10\.64\.\d{1,3}\.\d{1,3}$');

-- 'agente' guarda a última varredura do agente de presença.
alter table public.config drop constraint if exists config_chave_check;
alter table public.config add constraint config_chave_check check (chave in ('titulo', 'cores', 'papeis', 'agente'));

-- Hostname único (o DNS depende disso). Se já houver repetidos, avisa quais são.
do $$
declare d text;
begin
  select string_agg(hostname || ' (' || n || 'x)', ', ') into d
  from (select hostname, count(*) n from public.hosts group by hostname having count(*) > 1) x;
  if d is not null then
    raise exception 'Há hostnames repetidos: %. Renomeie-os no Collision e rode este script de novo.', d;
  end if;
end $$;
create unique index if not exists hosts_hostname_key on public.hosts (hostname);

-- IPs adicionais do host (outras interfaces, iDRAC, VLANs): [{ "ip": "10.64.16.5", "rotulo": "iDRAC" }]
-- Apelido: nome amigável, livre ("Firewall principal").
alter table public.hosts add column if not exists apelido text not null default '' check (length(apelido) <= 60);

alter table public.hosts add column if not exists extras jsonb not null default '[]'
  check (jsonb_typeof(extras) = 'array');

-- Um IP pertence a um host só, seja como principal ou como adicional.
create or replace function public.hosts_ips_unicos() returns trigger
language plpgsql set search_path = public as $$
declare
  novos text[];
  dono text;
begin
  select coalesce(array_agg(e ->> 'ip'), '{}') into novos from jsonb_array_elements(new.extras) e;
  if exists (select 1 from unnest(novos) x where x is null or x !~ '^10\.64\.\d{1,3}\.\d{1,3}$') then
    raise exception 'IP adicional inválido em % (hosts_ips_unicos)', new.hostname;
  end if;
  if new.ip = any(novos) or cardinality(novos) <> (select count(distinct x) from unnest(novos) x) then
    raise exception 'IP repetido dentro de % (hosts_ips_unicos)', new.hostname;
  end if;
  select h.hostname into dono from hosts h
  where h.ip <> new.ip
    and (h.ip = any(novos)
         or exists (select 1 from jsonb_array_elements(h.extras) e where e ->> 'ip' = new.ip or e ->> 'ip' = any(novos)))
  limit 1;
  if dono is not null then
    raise exception 'IP já pertence a % (hosts_ips_unicos)', dono;
  end if;
  return new;
end $$;
drop trigger if exists hosts_ips_unicos on public.hosts;
create trigger hosts_ips_unicos before insert or update on public.hosts
  for each row execute function public.hosts_ips_unicos();

-- ---------------------------------------------------------------------------
-- Quem está fazendo a alteração: nome do usuário (metadata "nome") ou e-mail.
-- ---------------------------------------------------------------------------
create or replace function public.quem() returns text
language sql stable as $$
  select coalesce(nullif(auth.jwt() -> 'user_metadata' ->> 'nome', ''), auth.jwt() ->> 'email', 'anônimo')
$$;

-- ---------------------------------------------------------------------------
-- aplicar(ops): grava um lote de alterações numa transação só.
-- ops = { hosts_delete: [ip], hosts_upsert: [host], stacks_delete: [vlan], stacks_upsert: [stack],
--         config_upsert: { chave: valor }, log: [{ acao, alvo, antes, depois }] }
-- security invoker: as políticas RLS abaixo continuam valendo.
-- ---------------------------------------------------------------------------
create or replace function public.aplicar(ops jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare
  eu text := public.quem();
begin
  delete from hosts  where ip   in (select jsonb_array_elements_text(coalesce(ops -> 'hosts_delete', '[]')));
  delete from stacks where vlan in (select (jsonb_array_elements_text(coalesce(ops -> 'stacks_delete', '[]')))::int);

  insert into hosts (ip, hostname, apelido, funcao, mac, so, responsavel, status, notas, vinculo, maquina, extras, atualizado, por)
  select r.ip, r.hostname, coalesce(r.apelido, ''), coalesce(r.funcao, ''), coalesce(r.mac, ''), coalesce(r.so, ''), coalesce(r.responsavel, ''),
         coalesce(r.status, 'ativo'), coalesce(r.notas, ''), coalesce(r.vinculo, ''), coalesce(r.maquina, ''), coalesce(r.extras, '[]'), now(), eu
  from jsonb_populate_recordset(null::hosts, coalesce(ops -> 'hosts_upsert', '[]')) r
  on conflict (ip) do update set
    hostname = excluded.hostname, apelido = excluded.apelido, funcao = excluded.funcao, mac = excluded.mac, so = excluded.so,
    responsavel = excluded.responsavel, status = excluded.status, notas = excluded.notas,
    vinculo = excluded.vinculo, maquina = excluded.maquina, extras = excluded.extras, atualizado = now(), por = eu;

  insert into stacks (vlan, nome, responsavel, notas, atualizado, por)
  select r.vlan, r.nome, coalesce(r.responsavel, ''), coalesce(r.notas, ''), now(), eu
  from jsonb_populate_recordset(null::stacks, coalesce(ops -> 'stacks_upsert', '[]')) r
  on conflict (vlan) do update set
    nome = excluded.nome, responsavel = excluded.responsavel, notas = excluded.notas, atualizado = now(), por = eu;

  insert into config (chave, valor, atualizado, por)
  select c.key, c.value, now(), eu from jsonb_each(coalesce(ops -> 'config_upsert', '{}')) c
  on conflict (chave) do update set valor = excluded.valor, atualizado = now(), por = eu;

  insert into log (por, acao, alvo, antes, depois)
  select eu, l.acao, coalesce(l.alvo, ''), l.antes, l.depois
  from jsonb_to_recordset(coalesce(ops -> 'log', '[]')) as l(acao text, alvo text, antes jsonb, depois jsonb);

  -- Mantém só as 2000 entradas mais recentes do histórico.
  delete from log where id < (select min(id) from (select id from log order by id desc limit 2000) t);
end $$;

-- ---------------------------------------------------------------------------
-- registrar_presenca(itens): usado pelo agente. itens = [{ ip, mac, fonte }]
-- Atualiza "visto" de quem respondeu e anota a hora da varredura em config.agente.
-- ---------------------------------------------------------------------------
create or replace function public.registrar_presenca(itens jsonb) returns integer
language plpgsql security invoker set search_path = public as $$
declare n integer;
begin
  insert into presenca (ip, visto, mac, fonte)
  select distinct on (r.ip) r.ip, now(), lower(coalesce(r.mac, '')), coalesce(r.fonte, '')
  from jsonb_to_recordset(coalesce(itens, '[]')) as r(ip text, mac text, fonte text)
  where r.ip ~ '^10\.64\.\d{1,3}\.\d{1,3}$'
  order by r.ip, (coalesce(r.mac, '') <> '') desc   -- IP repetido no lote: fica a entrada com MAC
  on conflict (ip) do update set
    visto = now(),
    mac = case when excluded.mac <> '' then excluded.mac else presenca.mac end,
    fonte = excluded.fonte;
  get diagnostics n = row_count;
  insert into config (chave, valor, atualizado, por)
  values ('agente', jsonb_build_object('em', now(), 'respondendo', n), now(), public.quem())
  on conflict (chave) do update set valor = excluded.valor, atualizado = now(), por = excluded.por;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- nome_do_lab(): só o nome do lab (o subtítulo do topo), para a tela de login mostrar antes de entrar.
-- security definer: lê config.titulo sem abrir a tabela config para quem não está logado.
-- ---------------------------------------------------------------------------
create or replace function public.nome_do_lab() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select valor #>> '{}' from public.config where chave = 'titulo'), '')
$$;

-- ---------------------------------------------------------------------------
-- Segurança: só usuários logados leem e escrevem. Cadastre-os em Authentication → Users.
-- ---------------------------------------------------------------------------
alter table public.hosts  enable row level security;
alter table public.stacks enable row level security;
alter table public.config enable row level security;
alter table public.log    enable row level security;
alter table public.presenca enable row level security;

do $$
declare t text;
begin
  foreach t in array array['hosts', 'stacks', 'config', 'presenca'] loop
    execute format('drop policy if exists "logados leem" on public.%I', t);
    execute format('drop policy if exists "logados escrevem" on public.%I', t);
    execute format('create policy "logados leem" on public.%I for select to authenticated using (true)', t);
    execute format('create policy "logados escrevem" on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;
-- O histórico só recebe inserções (pela função aplicar) e é lido; ninguém edita entradas antigas.
drop policy if exists "logados leem" on public.log;
drop policy if exists "logados registram" on public.log;
drop policy if exists "limpeza do histórico" on public.log;
create policy "logados leem" on public.log for select to authenticated using (true);
create policy "logados registram" on public.log for insert to authenticated with check (true);
create policy "limpeza do histórico" on public.log for delete to authenticated using (true);

-- Permissões de tabela (necessárias em projetos que não expõem tabelas novas automaticamente).
-- As políticas RLS acima continuam decidindo quais linhas cada um pode ver ou alterar.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.hosts, public.stacks, public.config, public.presenca to authenticated;
grant select, insert, delete on public.log to authenticated;
revoke all on public.hosts, public.stacks, public.config, public.log, public.presenca from anon;
revoke execute on function public.aplicar(jsonb) from public, anon;
grant execute on function public.aplicar(jsonb) to authenticated;
revoke execute on function public.registrar_presenca(jsonb) from public, anon;
grant execute on function public.registrar_presenca(jsonb) to authenticated;
revoke execute on function public.nome_do_lab() from public;
grant usage on schema public to anon;
grant execute on function public.nome_do_lab() to anon, authenticated;   -- só devolve o nome do lab

-- ---------------------------------------------------------------------------
-- Tempo real: avisa as páginas abertas quando algo muda.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['hosts', 'stacks', 'config', 'presenca'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
