-- Tabla de Harvey (Fase 4): pedidos de Shopify que llegan por aviso (webhook).
create table if not exists pedidos (
  id text primary key,
  tienda text not null,
  nombre text not null,
  total numeric not null default 0,
  moneda text not null default 'CLP',
  productos text not null default '',
  creado timestamptz not null default now()
);
create index if not exists pedidos_creado_idx on pedidos (creado desc);
alter table pedidos enable row level security;

-- Fase 5: revisión horaria de anuncios (se ejecutó en el SQL Editor).
-- select cron.schedule('harvey-anuncios', '15 * * * *', $$ select net.http_post(url := 'https://tu-harvey.vercel.app/api/cron/anuncios', body := '{}'::jsonb, timeout_milliseconds := 60000); $$);
