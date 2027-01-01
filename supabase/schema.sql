-- Supa Duka Enterprise POS: database
-- Paste this whole file into the Supabase SQL Editor and press Run. It is safe to run again.
-- Every table lives in the closed schema "pos". The app reaches it only through the public.pos_* functions,
-- and each of those checks the person's login first.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists pos;
revoke all on schema pos from public;

-- ---------- tables ----------
create table if not exists pos.settings (
  id int primary key default 1 check (id = 1),
  shop_name text not null default 'Supa Duka Enterprise',
  shop_phone text not null default '',
  till text not null default '',
  shop_code text not null default upper(substr(encode(extensions.gen_random_bytes(8), 'hex'), 1, 12)),
  discount_pct numeric(5,2) not null default 2 check (discount_pct between 0 and 50),
  discount_step int not null default 50 check (discount_step in (50, 100)),
  low_stock int not null default 5 check (low_stock >= 0)
);
insert into pos.settings(id) values (1) on conflict do nothing;

create table if not exists pos.staff (
  id bigint generated always as identity primary key,
  name text not null,
  role text not null check (role in ('admin','cashier')),
  pin_hash text not null,
  active boolean not null default true,
  fails int not null default 0,
  locked_until timestamptz
);
create unique index if not exists staff_name_idx on pos.staff (lower(name));

create table if not exists pos.sessions (
  token_hash bytea primary key,
  staff_id bigint not null references pos.staff(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table if not exists pos.groups (
  id bigint generated always as identity primary key,
  name text not null, short text not null,
  c1 text not null default '#4a4450' check (c1 ~ '^#[0-9a-fA-F]{6}$'),
  c2 text not null default '#d9d2d6' check (c2 ~ '^#[0-9a-fA-F]{6}$'),
  sort int not null default 0, active boolean not null default true
);
create table if not exists pos.levels (
  id bigint generated always as identity primary key,
  group_id bigint not null references pos.groups(id),
  name text not null, sort int not null default 0, active boolean not null default true
);
create table if not exists pos.items (
  id bigint generated always as identity primary key,
  level_id bigint not null references pos.levels(id),
  name text not null, kind text not null default 'other',
  sort int not null default 0, active boolean not null default true
);
-- One optional photo per item, already shrunk by the app. Kept apart from items so that loading the shop stays quick:
-- pos_boot sends only the photo's id, and each device fetches a photo once.
create table if not exists pos.photos (
  id uuid primary key,
  item_id bigint not null unique references pos.items(id),
  thumb text not null, photo text not null,
  created_at timestamptz not null default now()
);
-- stock = pieces in the shop. held = pieces kept aside for installment customers. For sale = stock - held.
create table if not exists pos.variants (
  id bigint generated always as identity primary key,
  item_id bigint not null references pos.items(id),
  label text not null, price int not null check (price >= 0),
  stock int not null default 0,   -- can go below zero when two devices sell the last piece while offline
  held int not null default 0 check (held >= 0),
  sort int not null default 0, active boolean not null default true
);
alter table pos.variants drop constraint if exists variants_stock_check, drop constraint if exists variants_check;
create index if not exists variants_item_idx on pos.variants(item_id);
-- An item can be worn by several schools: items.level_id is the first place it shows, item_levels the others. One stock for all.
create table if not exists pos.item_levels (
  item_id bigint not null references pos.items(id), level_id bigint not null references pos.levels(id), primary key (item_id, level_id)
);
create index if not exists item_levels_level_idx on pos.item_levels(level_id);
-- Set when two items were joined into one, so that a device still using the old size reaches the right stock.
alter table pos.variants add column if not exists merged_into bigint references pos.variants(id);
-- A school logo is put on when the piece is sold: it costs settings.logo_price more and the piece comes off the same stock.
-- logo_ok says for which sizes the seller may offer it.
alter table pos.variants add column if not exists logo_ok boolean not null default false;
alter table pos.variants add column if not exists logo_group bigint references pos.groups(id);   -- no longer used: for a few hours logo pieces had a stock of their own
alter table pos.settings add column if not exists logo_price int not null default 100 check (logo_price >= 0);

create table if not exists pos.customers (
  id bigint generated always as identity primary key,
  name text not null, phone text not null unique,
  created_at timestamptz not null default now()
);
create table if not exists pos.sales (
  id bigint generated always as identity primary key,
  client_key uuid not null unique,
  customer_id bigint references pos.customers(id),
  customer_name text, customer_phone text,
  staff_id bigint not null references pos.staff(id),
  total int not null check (total > 0),
  discount int not null default 0 check (discount >= 0),
  due int not null check (due > 0),
  installment boolean not null default false,
  status text not null check (status in ('held','given','cancelled')),
  created_at timestamptz not null default now(),
  given_at timestamptz, given_by bigint references pos.staff(id),
  cancelled_at timestamptz, cancelled_by bigint references pos.staff(id), cancel_reason text,
  check (due = total - discount)
);
create index if not exists sales_time_idx on pos.sales(created_at);
create index if not exists sales_customer_idx on pos.sales(customer_id);
create table if not exists pos.sale_lines (
  id bigint generated always as identity primary key,
  sale_id bigint not null references pos.sales(id),
  variant_id bigint not null references pos.variants(id),
  group_id bigint not null references pos.groups(id),
  item_name text not null, detail text not null,
  qty int not null check (qty > 0), price int not null check (price >= 0)
);
create index if not exists sale_lines_sale_idx on pos.sale_lines(sale_id);
do $$ declare w record; t bigint; begin   -- move those into the plain size
  for w in select * from pos.variants where logo_group is not null and merged_into is null and active order by id loop
    select id into t from pos.variants where item_id = w.item_id and logo_group is null and lower(trim(label)) = lower(trim(w.label)) order by active desc, id desc limit 1;
    if t is null then update pos.variants set logo_group = null, logo_ok = true, price = greatest(price - (select logo_price from pos.settings), 0) where id = w.id;
    else
      update pos.variants set logo_ok = true, active = true, stock = stock + w.stock, held = held + w.held where id = t;
      update pos.sale_lines set variant_id = t where variant_id = w.id;
      update pos.variants set active = false, stock = 0, held = 0, merged_into = t where id = w.id;
    end if;
  end loop;
end $$;
create table if not exists pos.payments (
  id bigint generated always as identity primary key,
  client_key uuid not null unique,
  sale_id bigint not null references pos.sales(id),
  amount int not null check (amount > 0),
  method text not null check (method in ('Cash','M-Pesa')),
  code text,
  staff_id bigint not null references pos.staff(id),
  at timestamptz not null default now(),
  cancelled boolean not null default false
);
create unique index if not exists payments_code_idx on pos.payments(code) where code is not null and not cancelled;
create index if not exists payments_sale_idx on pos.payments(sale_id);
create index if not exists payments_time_idx on pos.payments(at);
-- Changes the app sent through pos_sync, so one that is sent twice is recorded once.
create table if not exists pos.synced (key uuid primary key, at timestamptz not null default now(), result jsonb);
alter table pos.sales add column if not exists offline boolean not null default false;
create table if not exists pos.log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  who text not null, what text not null
);

alter table pos.settings enable row level security;
alter table pos.staff enable row level security;
alter table pos.sessions enable row level security;
alter table pos.groups enable row level security;
alter table pos.levels enable row level security;
alter table pos.items enable row level security;
alter table pos.variants enable row level security;
alter table pos.customers enable row level security;
alter table pos.sales enable row level security;
alter table pos.sale_lines enable row level security;
alter table pos.payments enable row level security;
alter table pos.log enable row level security;
alter table pos.synced enable row level security;

-- ---------- helpers ----------
-- pos_sync sets these two for one request: that the change was made offline, and when.
create or replace function pos.offline() returns boolean language sql stable as $$ select coalesce(current_setting('pos.at', true), '') <> '' $$;
create or replace function pos.clock() returns timestamptz language sql stable as $$ select coalesce(nullif(current_setting('pos.at', true), '')::timestamptz, now()) $$;
alter table pos.sales alter column created_at set default pos.clock();
alter table pos.payments alter column at set default pos.clock();
alter table pos.log alter column at set default pos.clock();
alter table pos.customers alter column created_at set default pos.clock();

create or replace function pos.me(p_token text, p_admin boolean default false) returns pos.staff
language plpgsql stable set search_path = pos, extensions as $$
declare s pos.staff;
begin
  select st.* into s from sessions x join staff st on st.id = x.staff_id
   where x.token_hash = digest(coalesce(p_token, ''), 'sha256') and x.expires_at > now() - case when pos.offline() then interval '7 days' else interval '0' end and st.active;
  if s.id is null then raise exception 'LOGIN: Please log in again.'; end if;
  if p_admin and s.role <> 'admin' then raise exception 'Only an admin can do this.'; end if;
  return s;
end $$;

create or replace function pos.norm_phone(p text) returns text language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
begin
  if d ~ '^0[17]\d{8}$' then return '254' || substr(d, 2);
  elsif d ~ '^254[17]\d{8}$' then return d;
  elsif d ~ '^[17]\d{8}$' then return '254' || d; end if;
  return null;
end $$;

-- The most a cashier may take off a sale. If the percentage is worth less than KES 50, no discount.
-- Otherwise it is rounded to the nearest 50 or 100 (admin's choice).
create or replace function pos.discount_cap(p_total int) returns int language sql stable set search_path = pos as $$
  select case when p_total * discount_pct / 100 < 50 then 0
              else (round(p_total * discount_pct / 100 / discount_step) * discount_step)::int end
  from settings where id = 1 $$;

create or replace function pos.note(p_staff pos.staff, p_what text) returns void language sql set search_path = pos as $$
  insert into log(who, what) values (p_staff.name, p_what) $$;

create or replace function pos.check_pin(p_pin text) returns void language plpgsql immutable as $$
begin
  if coalesce(p_pin, '') !~ '^\d{4}$' then raise exception 'The PIN must be 4 digits.'; end if;
  if p_pin ~ '^(\d)\1{3}$' or p_pin in ('1234','4321','0123','2345') then raise exception 'That PIN is too easy to guess. Choose another.'; end if;
end $$;

create or replace function pos.new_session(p_staff bigint) returns text language plpgsql set search_path = pos, extensions as $$
declare t text := encode(gen_random_bytes(32), 'hex');
begin
  delete from sessions where expires_at < now() - interval '7 days';   -- kept a week so offline work can still be sent
  insert into sessions(token_hash, staff_id, expires_at) values (digest(t, 'sha256'), p_staff, now() + interval '14 hours');
  return t;
end $$;

create or replace function pos.take_payment(p_staff pos.staff, p_key uuid, p_sale bigint, p_amount int, p_method text, p_code text) returns void
language plpgsql set search_path = pos as $$
declare c text := nullif(upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g')), '');
begin
  if p_method = 'M-Pesa' then
    if c is null or c !~ '^[A-Z0-9]{8,12}$' then raise exception 'Type the M-Pesa code from the message, for example UAB1CD2EF3.'; end if;
    if exists (select 1 from payments where code = c and not cancelled) then
      if not offline() then raise exception 'M-Pesa code % was already used.', c; end if;
      perform note(p_staff, 'CHECK sale SD-' || lpad(p_sale::text, 4, '0') || ', made offline: M-Pesa code ' || c || ' was already used on another sale');
      c := c || '*' || upper(left(p_key::text, 4)); end if;
  elsif p_method = 'Cash' then c := null;
  else raise exception 'Choose Cash or M-Pesa.'; end if;
  insert into payments(client_key, sale_id, amount, method, code, staff_id) values (p_key, p_sale, p_amount, p_method, c, p_staff.id);
end $$;

create or replace function pos.sale_json(p_id bigint) returns jsonb language sql stable set search_path = pos as $$
  select jsonb_build_object('id', s.id, 'no', 'SD-' || lpad(s.id::text, 4, '0'), 'at', s.created_at, 'name', s.customer_name, 'phone', s.customer_phone,
    'customer', s.customer_id, 'by', st.name, 'ref', case when s.offline then 'T-' || upper(left(s.client_key::text, 6)) end, 'total', s.total, 'discount', s.discount, 'due', s.due, 'installment', s.installment, 'status', s.status, 'reason', s.cancel_reason,
    'paid', coalesce((select sum(amount) from payments p where p.sale_id = s.id and not p.cancelled), 0),
    'lines', (select jsonb_agg(jsonb_build_object('v', l.variant_id, 'item', l.item_name, 'detail', l.detail, 'qty', l.qty, 'price', l.price) order by l.id) from sale_lines l where l.sale_id = s.id),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('at', p.at, 'amount', p.amount, 'method', p.method, 'code', p.code, 'cancelled', p.cancelled) order by p.id) from payments p where p.sale_id = s.id), '[]'))
  from sales s join staff st on st.id = s.staff_id where s.id = p_id $$;

-- ---------- logging in ----------
create or replace function public.pos_start(p_code text) returns jsonb
language plpgsql security definer set search_path = pos, extensions as $$
begin
  if not exists (select 1 from settings where shop_code = upper(trim(p_code))) then
    perform pg_sleep(1); raise exception 'CODE: That shop code is not right.'; end if;
  return jsonb_build_object('shop', (select shop_name from settings), 'setup', not exists (select 1 from staff),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'role', role) order by role, name) from staff where active), '[]'));
end $$;

create or replace function public.pos_setup(p_code text, p_name text, p_pin text) returns text
language plpgsql security definer set search_path = pos, extensions as $$
declare i bigint;
begin
  perform public.pos_start(p_code);
  lock table staff in exclusive mode;
  if exists (select 1 from staff) then raise exception 'The shop already has an admin.'; end if;
  if trim(coalesce(p_name, '')) = '' then raise exception 'Type your name.'; end if;
  perform check_pin(p_pin);
  insert into staff(name, role, pin_hash) values (trim(p_name), 'admin', crypt(p_pin, gen_salt('bf', 10))) returning id into i;
  return new_session(i);
end $$;

-- Returns {token} or {error}: an exception would undo the count of wrong tries.
create or replace function public.pos_login(p_code text, p_staff bigint, p_pin text) returns jsonb
language plpgsql security definer set search_path = pos, extensions as $$
declare s pos.staff;
begin
  perform public.pos_start(p_code);
  select * into s from staff where id = p_staff and active for update;
  if s.id is null then return jsonb_build_object('error', 'This login is switched off.'); end if;
  if s.locked_until > now() then return jsonb_build_object('error', 'Too many wrong PINs. Try again in ' || ceil(extract(epoch from s.locked_until - now()) / 60) || ' minutes.'); end if;
  if crypt(coalesce(p_pin, ''), s.pin_hash) = s.pin_hash then
    update staff set fails = 0, locked_until = null where id = s.id;
    return jsonb_build_object('token', new_session(s.id));
  end if;
  update staff set fails = fails + 1, locked_until = case when (fails + 1) % 5 = 0 then now() + interval '10 minutes' end where id = s.id;
  return jsonb_build_object('error', 'Wrong PIN. Try again.');
end $$;

create or replace function public.pos_logout(p_token text) returns void
language sql security definer set search_path = pos, extensions as $$
  delete from sessions where token_hash = digest(coalesce(p_token, ''), 'sha256') $$;

-- ---------- reading ----------
create or replace function public.pos_boot(p_token text) returns jsonb
language plpgsql stable security definer set search_path = pos as $$
declare m pos.staff := pos.me(p_token);
begin
  return jsonb_build_object('me', jsonb_build_object('id', m.id, 'name', m.name, 'role', m.role),
    'settings', (select to_jsonb(s) - 'id' - (case when m.role = 'admin' then '' else 'shop_code' end) from settings s),
    'staff', case when m.role = 'admin' then (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'role', role, 'active', active) order by role, name) from staff) end,
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'short', g.short, 'c1', g.c1, 'c2', g.c2,
      'levels', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name,
        'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'kind', i.kind, 'photo', (select p.id from photos p where p.item_id = i.id),
          'sizes', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'label', v.label, 'price', v.price, 'stock', v.stock, 'held', v.held, 'logo_ok', v.logo_ok) order by v.sort, v.id) from variants v where v.item_id = i.id and v.active), '[]')) order by i.sort, i.id)
          from items i where i.active and (i.level_id = l.id or exists (select 1 from item_levels il where il.item_id = i.id and il.level_id = l.id))), '[]')) order by l.sort, l.id)
        from levels l where l.group_id = g.id and l.active), '[]')) order by g.sort, g.id)
      from groups g where g.active), '[]'));
end $$;

create or replace function public.pos_sale(p_token text, p_sale bigint) returns jsonb
language plpgsql stable security definer set search_path = pos as $$
begin perform pos.me(p_token); return sale_json(p_sale); end $$;

create or replace function public.pos_recent(p_token text) returns jsonb
language plpgsql stable security definer set search_path = pos as $$
begin
  perform pos.me(p_token);
  return coalesce((select jsonb_agg(sale_json(x.id) order by x.id desc) from (select id from sales order by id desc limit 60) x), '[]');
end $$;

create or replace function public.pos_customers(p_token text) returns jsonb
language plpgsql stable security definer set search_path = pos as $$
begin
  perform pos.me(p_token);
  return coalesce((select jsonb_agg(x.j order by x.bal desc, x.name) from (
    select c.name, coalesce(sum(t.due - t.paid) filter (where t.status = 'held'), 0) bal,
      jsonb_build_object('id', c.id, 'name', c.name, 'phone', c.phone, 'balance', coalesce(sum(t.due - t.paid) filter (where t.status = 'held'), 0),
        'sales', jsonb_agg(sale_json(t.id) order by t.id desc)) j
    from customers c join (select s.*, coalesce((select sum(p.amount) from payments p where p.sale_id = s.id and not p.cancelled), 0) paid from sales s) t on t.customer_id = c.id
    group by c.id) x), '[]');
end $$;

-- ---------- selling ----------
create or replace function pos.cur_lines(p jsonb) returns jsonb language sql stable set search_path = pos as $$
  select jsonb_agg(case when va.merged_into is null then e else e || jsonb_build_object('v', va.merged_into) || case when va.logo_group is null then '{}' else '{"g":true}'::jsonb end end order by o)
  from jsonb_array_elements(p) with ordinality t(e, o) left join variants va on va.id = (e->>'v')::bigint $$;

create or replace function public.pos_sell(p_token text, p_key uuid, p_lines jsonb, p_discount int, p_installment boolean, p_paid int, p_method text, p_code text, p_name text, p_phone text) returns jsonb
language plpgsql security definer set search_path = pos as $$
declare m pos.staff := pos.me(p_token); r record; sid bigint; tot int := 0; cap int; d int := coalesce(p_discount, 0); cid bigint; ph text := norm_phone(p_phone); nm text := nullif(trim(coalesce(p_name, '')), ''); pay int; dd int; off boolean := offline(); flags text; lp int := (select logo_price from settings);
begin
  perform pg_advisory_xact_lock(hashtext(p_key::text));
  select id into sid from sales where client_key = p_key;
  if sid is not null then return sale_json(sid); end if;   -- the same sale sent twice is recorded once
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'The sale is empty.'; end if;
  if exists (select 1 from jsonb_to_recordset(p_lines) x(v bigint, q int) where v is null or q is null or q < 1) then raise exception 'Check the quantities.'; end if;
  p_lines := cur_lines(p_lines);

  perform 1 from variants where id in (select v from jsonb_to_recordset(p_lines) x(v bigint, q int)) order by id for update;
  -- A sale made offline has already happened: it is recorded with the price that was charged, and anything odd is flagged in the log.
  for r in select y.*, sum(y.q) over (partition by y.v)::int allq, row_number() over (partition by y.v order by y.g) nth from (
             select x.v, coalesce(x.g, false) g, sum(x.q)::int q, va.id, va.logo_ok, va.label || case when x.g then ' with logo' else '' end label, va.price base, va.price + case when x.g then lp else 0 end now_price,
               case when off then coalesce(max(x.p), va.price + case when x.g then lp else 0 end) else va.price + case when x.g then lp else 0 end end price, va.stock - va.held free, i.name item
             from jsonb_to_recordset(p_lines) x(v bigint, q int, p int, g boolean) left join variants va on va.id = x.v and (va.active or off) left join items i on i.id = va.item_id
             group by x.v, x.g, va.id, i.name) y loop
    if r.id is null then raise exception 'One of the items is no longer sold. Remove it and try again.'; end if;
    if r.price <= 0 or (r.base <= 0 and not off) then raise exception '% % has no price yet.', r.item, r.label; end if;
    if r.g and not r.logo_ok and not off then raise exception '% is not sold with a logo.', r.item || ' ' || replace(r.label, ' with logo', ''); end if;
    if r.nth = 1 and r.allq > r.free then   -- with and without a logo come off the same stock
      if not off then raise exception 'Only % left of % %.', r.free, r.item, replace(r.label, ' with logo', ''); end if;
      flags := concat_ws('; ', flags, r.item || ' ' || replace(r.label, ' with logo', '') || ' had only ' || r.free || ' left, ' || r.allq || ' sold'); end if;
    if r.price <> r.now_price then flags := concat_ws('; ', flags, r.item || ' ' || r.label || ' sold at ' || r.price || ', price is ' || r.now_price); end if;
    tot := tot + r.q * r.price;
  end loop;
  cap := discount_cap(tot);
  if off and d > cap and d < tot then flags := concat_ws('; ', flags, 'discount ' || d || ' is above the limit of ' || cap);
  elsif d < 0 or d > cap then
    if cap = 0 then raise exception 'This sale is too small for a discount.'; end if;
    raise exception 'The most you can take off this sale is KES %.', cap; end if;
  dd := tot - d;
  if nullif(trim(coalesce(p_phone, '')), '') is not null and ph is null then raise exception 'Check the phone number, for example 0712 345 678.'; end if;
  if p_installment then
    if nm is null or ph is null then raise exception 'Installments need the customer''s name and phone.'; end if;
    pay := coalesce(p_paid, 0);
    if pay < 1 then raise exception 'Type the amount paid now.'; end if;
    if pay >= dd then raise exception 'That pays in full. Choose Cash or M-Pesa instead.'; end if;
  else pay := dd; end if;
  if ph is not null then
    insert into customers(name, phone) values (coalesce(nm, 'Customer'), ph)
      on conflict (phone) do update set name = coalesce(nm, customers.name) returning id, name into cid, nm;
  end if;
  insert into sales(client_key, customer_id, customer_name, customer_phone, staff_id, total, discount, due, installment, status, given_at, given_by, offline)
    values (p_key, cid, nm, ph, m.id, tot, d, dd, p_installment, case when p_installment then 'held' else 'given' end,
            case when not p_installment then clock() end, case when not p_installment then m.id end, off) returning id into sid;
  insert into sale_lines(sale_id, variant_id, group_id, item_name, detail, qty, price)
    select sid, va.id, g.id, i.name, g.short || case when (select count(*) from levels l2 where l2.group_id = g.id and l2.active) > 1 then ' ' || l.name else '' end || ', ' || case when va.label ~ '^\d+$' then 'size ' else '' end || va.label || case when x.g then ', with logo' else '' end, x.q,
      case when off and x.p is not null then x.p else va.price + case when x.g then lp else 0 end end
    from (select v, g, sum(q)::int q, max(p) p, min(o) o, (array_agg(lv order by o))[1] lv from (select (e->>'v')::bigint v, (e->>'q')::int q, (e->>'p')::int p, (e->>'l')::bigint lv, coalesce((e->>'g')::boolean, false) g, o from jsonb_array_elements(p_lines) with ordinality t(e, o)) y group by v, g) x
    join variants va on va.id = x.v join items i on i.id = va.item_id
    join levels l on l.id = coalesce((select il.level_id from item_levels il where il.item_id = i.id and il.level_id = x.lv), i.level_id)   -- the school it was sold for
    join groups g on g.id = l.group_id order by x.o;
  update variants va set stock = stock - case when p_installment then 0 else l.qty end, held = held + case when p_installment then l.qty else 0 end
    from (select variant_id, sum(qty)::int qty from sale_lines where sale_id = sid group by 1) l where l.variant_id = va.id;
  perform take_payment(m, p_key, sid, pay, p_method, p_code);
  if flags is not null then perform note(m, 'CHECK sale SD-' || lpad(sid::text, 4, '0') || ', made offline: ' || flags); end if;
  return sale_json(sid);
end $$;

-- Records an installment. The last one hands the goods over: they leave the held pieces and the stock.
create or replace function public.pos_pay(p_token text, p_key uuid, p_sale bigint, p_amount int, p_method text, p_code text) returns jsonb
language plpgsql security definer set search_path = pos as $$
declare m pos.staff := pos.me(p_token); s pos.sales; bal int;
begin
  select * into s from sales where id = p_sale for update;
  if exists (select 1 from payments where client_key = p_key) then return sale_json(p_sale); end if;
  if s.id is null or s.status <> 'held' then raise exception 'This sale has no balance to pay.'; end if;
  bal := s.due - (select coalesce(sum(amount), 0) from payments where sale_id = s.id and not cancelled);
  if coalesce(p_amount, 0) < 1 then raise exception 'Type the amount.'; end if;
  if p_amount > bal then raise exception 'The balance is only KES %.', bal; end if;
  perform take_payment(m, p_key, s.id, p_amount, p_method, p_code);
  if p_amount = bal then
    perform 1 from variants where id in (select variant_id from sale_lines where sale_id = s.id) order by id for update;
    update variants v set stock = stock - l.qty, held = held - l.qty from (select variant_id, sum(qty)::int qty from sale_lines where sale_id = s.id group by 1) l where l.variant_id = v.id;
    update sales set status = 'given', given_at = clock(), given_by = m.id where id = s.id;
  end if;
  return sale_json(s.id);
end $$;

create or replace function public.pos_cancel(p_token text, p_sale bigint, p_reason text) returns jsonb
language plpgsql security definer set search_path = pos as $$
declare m pos.staff := pos.me(p_token, true); s pos.sales;
begin
  select * into s from sales where id = p_sale for update;
  if s.id is null or s.status = 'cancelled' then raise exception 'This sale is already cancelled.'; end if;
  if trim(coalesce(p_reason, '')) = '' then raise exception 'Say why the sale is cancelled.'; end if;
  perform 1 from variants where id in (select variant_id from sale_lines where sale_id = s.id) order by id for update;
  update variants v set stock = stock + case when s.status = 'given' then l.qty else 0 end, held = held - case when s.status = 'held' then l.qty else 0 end
    from (select variant_id, sum(qty)::int qty from sale_lines where sale_id = s.id group by 1) l where l.variant_id = v.id;
  update payments set cancelled = true where sale_id = s.id;
  update sales set status = 'cancelled', cancelled_at = clock(), cancelled_by = m.id, cancel_reason = trim(p_reason) where id = s.id;
  perform note(m, 'Cancelled sale SD-' || lpad(s.id::text, 4, '0') || ' of KES ' || s.due || ': ' || trim(p_reason));
  return sale_json(s.id);
end $$;

-- ---------- stock ----------
create or replace function public.pos_add_stock(p_token text, p_key uuid, p_lines jsonb) returns void
language plpgsql security definer set search_path = pos as $$
declare m pos.staff := pos.me(p_token); r record; t text;
begin
  if exists (select 1 from jsonb_to_recordset(p_lines) x(v bigint, q int) where q is null or q < 1 or q > 100000) then raise exception 'Check the numbers.'; end if;
  p_lines := cur_lines(p_lines);
  perform pg_advisory_xact_lock(hashtext(p_key::text));
  if exists (select 1 from log where what like '%[' || p_key || ']') then return; end if;
  for r in select v, sum(q)::int q from jsonb_to_recordset(p_lines) x(v bigint, q int) group by v order by v loop
    update variants set stock = stock + r.q where id = r.v;
    if not found then raise exception 'That size no longer exists.'; end if;
    select concat_ws(', ', t, i.name || ' ' || v.label || ' (' || g.short || ') +' || r.q) into t from variants v join items i on i.id = v.item_id join levels l on l.id = i.level_id join groups g on g.id = l.group_id where v.id = r.v;
  end loop;
  if t is null then raise exception 'Type the pieces received.'; end if;
  perform note(m, 'Added stock: ' || t || ' [' || p_key || ']');
end $$;

create or replace function public.pos_correct_stock(p_token text, p_variant bigint, p_count int, p_reason text) returns void
language plpgsql security definer set search_path = pos as $$
declare m pos.staff := pos.me(p_token, true); v record;
begin
  select va.*, i.name item, g.short grp into v from variants va join items i on i.id = va.item_id join levels l on l.id = i.level_id join groups g on g.id = l.group_id where va.id = p_variant for update of va;
  if v.id is null then raise exception 'That size no longer exists.'; end if;
  if p_count is null or p_count < 0 then raise exception 'Type the number you counted.'; end if;
  if p_count < v.held then raise exception '% pieces are held for installment customers, so the count cannot be lower.', v.held; end if;
  if trim(coalesce(p_reason, '')) = '' then raise exception 'Say why the count changed.'; end if;
  update variants set stock = p_count where id = p_variant;
  perform note(m, 'Corrected stock: ' || v.item || ' ' || v.label || ' (' || v.grp || ') from ' || v.stock || ' to ' || p_count || ': ' || trim(p_reason));
end $$;

-- ---------- products and prices (admin) ----------
create or replace function public.pos_save_group(p_token text, p_id bigint, p_name text, p_short text, p_c1 text, p_c2 text, p_active boolean) returns bigint
language plpgsql security definer set search_path = pos as $$
declare m pos.staff := pos.me(p_token, true); i bigint := p_id; n text := trim(coalesce(p_name, ''));
begin
  if n = '' then raise exception 'Type a name.'; end if;
  if not p_active then   -- items that other schools also use stay with them
    update items it set level_id = (select min(il.level_id) from item_levels il join levels l on l.id = il.level_id join groups g on g.id = l.group_id where il.item_id = it.id and l.group_id <> p_id and l.active and g.active)
      where level_id in (select id from levels where group_id = p_id) and exists (select 1 from item_levels il join levels l on l.id = il.level_id join groups g on g.id = l.group_id where il.item_id = it.id and l.group_id <> p_id and l.active and g.active);
    delete from item_levels il using items it where it.id = il.item_id and (il.level_id = it.level_id or il.level_id in (select id from levels where group_id = p_id));
  end if;
  if not p_active and exists (select 1 from variants v join items it on it.id = v.item_id join levels l on l.id = it.level_id where l.group_id = p_id and v.held > 0) then raise exception 'Some of its pieces are held for installment customers.'; end if;
  if i is null then
    insert into groups(name, short, c1, c2, sort) values (n, coalesce(nullif(trim(p_short), ''), n), coalesce(p_c1, '#4a4450'), coalesce(p_c2, '#d9d2d6'), (select coalesce(max(sort), 0) + 1 from groups)) returning id into i;
    insert into levels(group_id, name) values (i, 'All');
  else update groups set name = n, short = coalesce(nullif(trim(p_short), ''), n), c1 = p_c1, c2 = p_c2, active = p_active where id = i; end if;
  perform note(m, case when p_active then 'Saved ' else 'Removed ' end || n);
  return i;
end $$;

create or replace function public.pos_save_level(p_token text, p_id bigint, p_group bigint, p_name text, p_active boolean) returns bigint
language plpgsql security definer set search_path = pos as $$
declare m pos.staff := pos.me(p_token, true); i bigint := p_id; n text := trim(coalesce(p_name, ''));
begin
  if n = '' then raise exception 'Type a name.'; end if;
  if i is null then insert into levels(group_id, name, sort) values (p_group, n, (select coalesce(max(sort), 0) + 1 from levels where group_id = p_group)) returning id into i;
  else
    if not p_active and (exists (select 1 from items where level_id = i and active) or exists (select 1 from item_levels il join items it on it.id = il.item_id where il.level_id = i and it.active)) then raise exception 'Remove its items first.'; end if;
    if not p_active and (select count(*) from levels where group_id = (select group_id from levels where id = i) and active) < 2 then raise exception 'Keep at least one level.'; end if;
    update levels set name = n, active = p_active where id = i; end if;
  perform note(m, case when p_active then 'Saved level ' else 'Removed level ' end || n);
  return i;
end $$;

-- p_sizes: [{id|null, label, price, logo_ok: may be sold with a school logo}] in order. Sizes left out are removed.
create or replace function public.pos_save_item(p_token text, p_id bigint, p_level bigint, p_name text, p_kind text, p_sizes jsonb, p_active boolean) returns bigint
language plpgsql security definer set search_path = pos as $$
declare m pos.staff := pos.me(p_token, true); i bigint := p_id; n text := trim(coalesce(p_name, '')); r record; keep bigint[] := '{}'; vid bigint; ch text; old int;
begin
  if n = '' then raise exception 'Type the item name.'; end if;
  if exists (select 1 from jsonb_to_recordset(p_sizes) x(id bigint, label text, price int) where trim(coalesce(label, '')) = '') then raise exception 'Every size needs a name, for example 32 or One size.'; end if;
  if exists (select 1 from jsonb_to_recordset(p_sizes) x(id bigint, label text, price int) where price is null or price < 0) then raise exception 'Every size needs a price.'; end if;
  if exists (select 1 from jsonb_to_recordset(p_sizes) x(id bigint, label text, price int) group by lower(trim(label)) having count(*) > 1) then raise exception 'Two sizes have the same name.'; end if;
  if i is null then insert into items(level_id, name, kind, sort) values (p_level, n, p_kind, (select coalesce(max(sort), 0) + 1 from items where level_id = p_level)) returning id into i;
  else update items set name = n, kind = p_kind, active = p_active where id = i;
    if not found then raise exception 'That item no longer exists.'; end if; end if;
  for r in select (e->>'id')::bigint id, trim(e->>'label') label, (e->>'price')::int price, (e->>'logo_ok')::boolean logo_ok, o from jsonb_array_elements(p_sizes) with ordinality t(e, o) loop
    if r.id is null then insert into variants(item_id, label, price, sort, logo_ok) values (i, r.label, r.price, r.o, coalesce(r.logo_ok, false)) returning id into vid;
    else
      select price into old from variants where id = r.id and item_id = i and merged_into is null;
      if old is null then raise exception 'That size no longer exists. Open the item again.'; end if;
      if old <> r.price then ch := concat_ws(', ', ch, r.label || ' from ' || old || ' to ' || r.price); end if;
      update variants set label = r.label, price = r.price, sort = r.o, logo_ok = coalesce(r.logo_ok, logo_ok), active = true where id = r.id; vid := r.id;
    end if;
    keep := keep || vid;
  end loop;
  if exists (select 1 from variants where item_id = i and active and (not p_active or not id = any(keep)) and held > 0) then raise exception 'A size you removed is held for an installment customer.'; end if;
  update variants set active = false where item_id = i and not id = any(keep);
  perform note(m, case when p_active then 'Saved ' else 'Removed ' end || n || coalesce(', price changed: ' || ch, ''));
  return i;
end $$;

-- Shows one item in all the places in p_levels, with one stock. p_join lists items that were entered separately and are really
-- the same thing: [{"item": 12, "add": true}]. add = their pieces are counted on top; false = it was the same pile, counted twice.
create or replace function public.pos_share_item(p_token text, p_item bigint, p_levels jsonb, p_join jsonb) returns void
language plpgsql security definer set search_path = pos as $$
declare m pos.staff := pos.me(p_token, true); it pos.items; o pos.items; j record; w record; t bigint; lv bigint[]; ch text;
begin
  perform 1 from items where id = p_item or id in (select (e->>'item')::bigint from jsonb_array_elements(coalesce(p_join, '[]')) e) order by id for update;
  select * into it from items where id = p_item and active;
  if it.id is null then raise exception 'That item no longer exists.'; end if;
  select array_agg(l.id order by l.id) into lv from levels l join groups g on g.id = l.group_id where l.active and g.active and l.id in (select x::bigint from jsonb_array_elements_text(p_levels) x);
  if lv is null then raise exception 'Choose at least one school.'; end if;
  for j in select distinct on (1) (e->>'item')::bigint id, coalesce((e->>'add')::boolean, false) plus from jsonb_array_elements(coalesce(p_join, '[]')) e loop
    select * into o from items where id = j.id and active;
    if o.id is null or o.id = it.id then raise exception 'The item to join no longer exists. Open the item again.'; end if;
    perform 1 from variants where item_id in (it.id, o.id) order by id for update;
    for w in select * from variants where item_id = o.id and active loop
      select id into t from variants where item_id = it.id and active and lower(trim(label)) = lower(trim(w.label));
      if t is null then update variants set item_id = it.id, sort = sort + 1000 where id = w.id;   -- a size only the other one had
      else
        update variants set stock = stock + case when j.plus then w.stock else 0 end, held = held + w.held, logo_ok = logo_ok or w.logo_ok where id = t;
        update sale_lines set variant_id = t where variant_id = w.id;
        update variants set merged_into = t where merged_into = w.id;
        update variants set active = false, stock = 0, held = 0, merged_into = t where id = w.id;
      end if;
    end loop;
    if exists (select 1 from photos where item_id = it.id) then delete from photos where item_id = o.id; else update photos set item_id = it.id where item_id = o.id; end if;
    delete from item_levels where item_id = o.id; update items set active = false where id = o.id;
    ch := concat_ws(', ', ch, 'joined with ' || o.name || ' of ' || (select g.short from levels l join groups g on g.id = l.group_id where l.id = o.level_id) || case when j.plus then ' (pieces added)' else ' (same pieces)' end);
  end loop;
  if ch is not null and not exists (select 1 from variants where item_id = it.id and active and trim(label) !~ '^\d{1,6}$') then   -- keep number sizes in order
    update variants v set sort = x.o from (select id, row_number() over (order by trim(label)::int) o from variants where item_id = it.id and active) x where x.id = v.id; end if;
  if not it.level_id = any(lv) then update items set level_id = lv[1] where id = it.id returning * into it; end if;
  delete from item_levels where item_id = it.id;
  insert into item_levels select it.id, x from unnest(lv) x where x <> it.level_id;
  perform note(m, it.name || ' is now sold for ' || (select string_agg(g.short || case when (select count(*) from levels l2 where l2.group_id = g.id and l2.active) > 1 then ' ' || l.name else '' end, ', ' order by g.sort, l.sort, l.id) from levels l join groups g on g.id = l.group_id where l.id = any(lv)) || coalesce('; ' || ch, ''));
end $$;

-- p_photo null takes the photo away.
create or replace function public.pos_save_photo(p_token text, p_item bigint, p_photo uuid, p_thumb text, p_full text) returns void
language plpgsql security definer set search_path = pos as $$
declare m pos.staff := pos.me(p_token, true); n text;
begin
  select name into n from items where id = p_item for update;
  if n is null then raise exception 'That item no longer exists.'; end if;
  if p_photo is not null and (coalesce(p_thumb, '') !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$' or coalesce(p_full, '') !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$') then raise exception 'That is not a photo the app can use.'; end if;
  if length(p_thumb) > 60000 or length(p_full) > 300000 then raise exception 'That photo is too big.'; end if;
  delete from photos where item_id = p_item;
  if p_photo is not null then insert into photos(id, item_id, thumb, photo) values (p_photo, p_item, p_thumb, p_full); end if;
  perform note(m, case when p_photo is null then 'Removed the photo of ' else 'Changed the photo of ' end || n);
end $$;

create or replace function public.pos_photos(p_token text, p_ids jsonb, p_full boolean) returns jsonb
language plpgsql stable security definer set search_path = pos as $$
begin
  perform pos.me(p_token);
  return coalesce((select jsonb_object_agg(id, case when p_full then photo else thumb end) from
    (select * from photos where id in (select x::uuid from jsonb_array_elements_text(p_ids) x) limit 30) p), '{}');
end $$;

-- ---------- settings and people (admin) ----------
create or replace function public.pos_save_settings(p_token text, p jsonb) returns void
language plpgsql security definer set search_path = pos as $$
declare m pos.staff := pos.me(p_token, true); a pos.settings; b pos.settings;
begin
  select * into a from settings;
  if trim(coalesce(p->>'shop_name', a.shop_name)) = '' then raise exception 'Type the shop name.'; end if;
  if coalesce((p->>'discount_pct')::numeric, 0) not between 0 and 50 then raise exception 'The discount must be between 0 and 50 percent.'; end if;
  if coalesce((p->>'logo_price')::int, 0) not between 0 and 100000 then raise exception 'Check the price of a logo.'; end if;
  update settings set logo_price = coalesce((p->>'logo_price')::int, logo_price), shop_name = trim(coalesce(p->>'shop_name', shop_name)), shop_phone = trim(coalesce(p->>'shop_phone', shop_phone)), till = trim(coalesce(p->>'till', till)),
    discount_pct = coalesce((p->>'discount_pct')::numeric, discount_pct), discount_step = coalesce((p->>'discount_step')::int, discount_step), low_stock = coalesce((p->>'low_stock')::int, low_stock) returning * into b;
  perform note(m, 'Saved settings' || case when (a.discount_pct, a.discount_step) is distinct from (b.discount_pct, b.discount_step) then ', discount limit from ' || a.discount_pct || '% to ' || b.discount_pct || '%, nearest ' || b.discount_step else '' end || case when a.logo_price <> b.logo_price then ', logo price from ' || a.logo_price || ' to ' || b.logo_price else '' end);
end $$;

create or replace function public.pos_new_code(p_token text) returns text
language plpgsql security definer set search_path = pos, extensions as $$
declare m pos.staff := pos.me(p_token, true); c text := upper(substr(encode(gen_random_bytes(8), 'hex'), 1, 12));
begin
  update settings set shop_code = c; delete from sessions where staff_id <> m.id;
  perform note(m, 'Changed the shop code'); return c;
end $$;

create or replace function public.pos_save_staff(p_token text, p_id bigint, p_name text, p_role text, p_pin text, p_active boolean) returns void
language plpgsql security definer set search_path = pos, extensions as $$
declare m pos.staff := pos.me(p_token, true); n text := trim(coalesce(p_name, '')); i bigint := p_id;
begin
  if n = '' then raise exception 'Type the name.'; end if;
  if exists (select 1 from staff where lower(name) = lower(n) and id is distinct from p_id) then raise exception 'Someone already has that name.'; end if;
  if p_id = m.id and (p_role <> 'admin' or not p_active) then raise exception 'You cannot switch off your own admin login.'; end if;
  if i is null then perform check_pin(p_pin); insert into staff(name, role, pin_hash) values (n, p_role, crypt(p_pin, gen_salt('bf', 10)));
  else
    update staff set name = n, role = p_role, active = p_active where id = i;
    if nullif(p_pin, '') is not null then perform check_pin(p_pin); update staff set pin_hash = crypt(p_pin, gen_salt('bf', 10)), fails = 0, locked_until = null where id = i; end if;
    if i <> m.id then delete from sessions where staff_id = i; end if;
  end if;
  perform note(m, 'Saved login for ' || n || ' (' || p_role || case when p_active then '' else ', switched off' end || ')' || case when nullif(p_pin, '') is not null then ', new PIN' else '' end);
end $$;

-- ---------- reports (admin) ----------
create or replace function public.pos_report(p_token text, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = pos as $$
declare a timestamptz := p_from::timestamp at time zone 'Africa/Nairobi'; b timestamptz := (p_to + 1)::timestamp at time zone 'Africa/Nairobi';
begin
  perform pos.me(p_token, true);
  return jsonb_build_object(
    'sold', (select coalesce(sum(due), 0) from sales where status <> 'cancelled' and created_at >= a and created_at < b),
    'count', (select count(*) from sales where status <> 'cancelled' and created_at >= a and created_at < b),
    'discounts', (select coalesce(sum(discount), 0) from sales where status <> 'cancelled' and created_at >= a and created_at < b),
    'cash', (select coalesce(sum(amount), 0) from payments where not cancelled and method = 'Cash' and at >= a and at < b),
    'mpesa', (select coalesce(sum(amount), 0) from payments where not cancelled and method = 'M-Pesa' and at >= a and at < b),
    'owed', (select coalesce(sum(s.due - (select coalesce(sum(p.amount), 0) from payments p where p.sale_id = s.id and not p.cancelled)), 0) from sales s where s.status = 'held'),
    'hours', coalesce((select jsonb_object_agg(h, t) from (select extract(hour from created_at at time zone 'Africa/Nairobi')::int h, sum(due) t from sales where status <> 'cancelled' and created_at >= a and created_at < b group by 1) x), '{}'),
    'days', coalesce((select jsonb_object_agg(d, t) from (select (created_at at time zone 'Africa/Nairobi')::date d, sum(due) t from sales where status <> 'cancelled' and created_at >= a and created_at < b group by 1) x), '{}'),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('name', n, 'total', t) order by t desc) from (select g.short n, sum(l.qty * l.price) t from sale_lines l join sales s on s.id = l.sale_id join groups g on g.id = l.group_id where s.status <> 'cancelled' and s.created_at >= a and s.created_at < b group by g.id) x), '[]'),
    'best', coalesce((select jsonb_agg(jsonb_build_object('name', n, 'qty', q) order by q desc) from (select g.short || ': ' || l.item_name n, sum(l.qty) q from sale_lines l join sales s on s.id = l.sale_id join groups g on g.id = l.group_id where s.status <> 'cancelled' and s.created_at >= a and s.created_at < b group by 1 order by 2 desc limit 5) x), '[]'),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('name', n, 'cash', c, 'mpesa', mp) order by n) from (select st.name n, coalesce(sum(p.amount) filter (where p.method = 'Cash'), 0) c, coalesce(sum(p.amount) filter (where p.method = 'M-Pesa'), 0) mp from payments p join staff st on st.id = p.staff_id where not p.cancelled and p.at >= a and p.at < b group by st.id) x), '[]'));
end $$;

create or replace function public.pos_log(p_token text) returns jsonb
language plpgsql stable security definer set search_path = pos as $$
begin
  perform pos.me(p_token, true);
  return coalesce((select jsonb_agg(jsonb_build_object('at', at, 'who', who, 'what', regexp_replace(what, ' \[[0-9a-f-]{36}\]$', '')) order by id desc) from (select * from log order by id desc limit 100) x), '[]');
end $$;

-- ---------- one door for every change ----------
-- p_at is null for a change made online: every rule applies and a refusal goes back to the person.
-- With p_at the change was made offline at that time, and is recorded as it happened.
create or replace function public.pos_sync(p_token text, p_key uuid, p_fn text, p_args jsonb, p_at timestamptz default null) returns jsonb
language plpgsql security definer set search_path = pos, extensions as $$
declare m pos.staff; a jsonb := coalesce(p_args, '{}'); res jsonb; i bigint; since timestamptz; n int;
begin
  if p_key is null then raise exception 'Nothing to save.'; end if;
  if p_at is not null then
    select created_at into since from sessions where token_hash = digest(coalesce(p_token, ''), 'sha256');
    perform set_config('pos.at', least(now(), greatest(p_at, coalesce(since, now())))::text, true);
  else perform set_config('pos.at', '', true); end if;
  m := me(p_token);
  perform pg_advisory_xact_lock(hashtext('sync' || p_key::text));
  if exists (select 1 from synced where key = p_key) then return (select result from synced where key = p_key); end if;
  if p_fn = 'pos_sell' then res := public.pos_sell(p_token, p_key, a->'p_lines', (a->>'p_discount')::int, (a->>'p_installment')::boolean, (a->>'p_paid')::int, a->>'p_method', a->>'p_code', a->>'p_name', a->>'p_phone');
  elsif p_fn = 'pos_pay' then res := public.pos_pay(p_token, p_key, (a->>'p_sale')::bigint, (a->>'p_amount')::int, a->>'p_method', a->>'p_code');
  elsif p_fn = 'pos_cancel' then res := public.pos_cancel(p_token, (a->>'p_sale')::bigint, a->>'p_reason');
  elsif p_fn = 'pos_add_stock' then perform public.pos_add_stock(p_token, p_key, a->'p_lines');
  elsif p_fn = 'pos_correct_stock' then
    a := a || jsonb_build_object('p_variant', (select coalesce(merged_into, id) from variants where id = (a->>'p_variant')::bigint));
    n := (a->>'p_count')::int;
    -- Offline, other devices may have sold since the count: apply the difference that was found, not the old number.
    if p_at is not null then select greatest(held, stock + n - (a->>'p_was')::int) into n from variants where id = (a->>'p_variant')::bigint for update; end if;
    perform public.pos_correct_stock(p_token, (a->>'p_variant')::bigint, n, a->>'p_reason');
  elsif p_fn = 'pos_save_group' then
    i := public.pos_save_group(p_token, (a->>'p_id')::bigint, a->>'p_name', a->>'p_short', a->>'p_c1', a->>'p_c2', (a->>'p_active')::boolean);
    res := jsonb_build_object('id', i, 'level', (select min(id) from levels where group_id = i and active));
  elsif p_fn = 'pos_save_level' then res := jsonb_build_object('id', public.pos_save_level(p_token, (a->>'p_id')::bigint, (a->>'p_group')::bigint, a->>'p_name', (a->>'p_active')::boolean));
  elsif p_fn = 'pos_save_item' then
    i := public.pos_save_item(p_token, (a->>'p_id')::bigint, (a->>'p_level')::bigint, a->>'p_name', a->>'p_kind', a->'p_sizes', (a->>'p_active')::boolean);
    res := jsonb_build_object('id', i, 'sizes', (select jsonb_agg(id order by sort, id) from variants where item_id = i and active));
  elsif p_fn = 'pos_share_item' then perform public.pos_share_item(p_token, (a->>'p_item')::bigint, a->'p_levels', a->'p_join');
  elsif p_fn = 'pos_save_photo' then perform public.pos_save_photo(p_token, (a->>'p_item')::bigint, (a->>'p_photo')::uuid, a->>'p_thumb', a->>'p_full');
  elsif p_fn = 'pos_save_settings' then perform public.pos_save_settings(p_token, a->'p');
  else raise exception 'Unknown change.'; end if;
  insert into synced(key, result) values (p_key, res);
  return res;
end $$;

create or replace function public.pos_ping() returns int language sql stable as $$ select 1 $$;

-- Only the pos_* functions can be called from outside.
revoke all on all functions in schema pos from public;
revoke all on all tables in schema pos from public;
do $$ declare f record; begin
  for f in select p.oid::regprocedure s from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'pos\_%' loop
    execute 'revoke all on function ' || f.s || ' from public'; execute 'grant execute on function ' || f.s || ' to anon, authenticated';
  end loop; end $$;
