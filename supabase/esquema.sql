-- Tablas de Harvey (Fase 1). Se crean con: node scripts/crear-tablas.mjs
create table if not exists mensajes (
  id bigint generated always as identity primary key,
  creado timestamptz not null default now(),
  rol text not null check (rol in ('user', 'assistant')),
  texto text not null
);
create index if not exists mensajes_creado_idx on mensajes (creado desc);

create table if not exists uso (
  id bigint generated always as identity primary key,
  creado timestamptz not null default now(),
  servicio text not null,
  cantidad numeric not null default 0,
  costo_usd numeric not null default 0
);
create index if not exists uso_creado_idx on uso (creado desc);

-- Nadie entra desde el navegador: solo el servidor de Harvey, con la clave de servicio.
alter table mensajes enable row level security;
alter table uso enable row level security;
