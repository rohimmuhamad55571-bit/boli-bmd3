-- Tabel aset inventarisasi
create table if not exists assets (
  id bigserial primary key,
  barcode_value text not null unique,
  asset_code text not null,
  register_number text,
  name text not null,
  category text,
  brand_model text,
  acquisition_date date,
  acquisition_value numeric default 0,
  source text,
  opd text not null,
  location text not null,
  room text,
  responsible_person text,
  condition text,
  status text,
  notes text,
  photo_url text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Tabel log scan
create table if not exists scan_logs (
  id bigserial primary key,
  asset_id bigint references assets(id) on delete cascade,
  barcode_value text,
  action text,
  scanned_at timestamptz default now()
);
