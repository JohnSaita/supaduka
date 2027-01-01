\set ON_ERROR_STOP 1
create temp table t(k text primary key, v text); grant all on t to anon;
create function pg_temp.fails(q text, want text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm not ilike '%' || want || '%' then raise exception 'wrong error for %: %', q, sqlerrm; end if; return; end;
  raise exception 'should have failed: %', q; end $$;
create function pg_temp.g(x text) returns text language sql as $$ select v from t where k = x $$;
create function pg_temp.is(a anyelement, b anyelement, what text) returns void language plpgsql as $$ begin if a is distinct from b then raise exception '%: got %, wanted %', what, a, b; end if; end $$;
insert into t select 'code', shop_code from pos.settings;
-- fixed catalogue for the test: prices and stock
update pos.variants set price = 1000, stock = 10;
insert into t select 'v1', min(id)::text from pos.variants; insert into t select 'v2', (min(id)+1)::text from pos.variants;
insert into t select 'item', min(id)::text from pos.items;
set role anon;
select pg_temp.fails('select * from pos.sales', 'permission denied');
select pg_temp.fails('select pos.new_session(1)', 'permission denied');
select pg_temp.fails($$select pos_start('nope')$$, 'shop code');
select pg_temp.fails(format('select pos_setup(%L,%L,%L)', pg_temp.g('code'), 'John', '1111'), 'easy');
insert into t select 'adm', pos_setup(pg_temp.g('code'), 'John', '5830');
select pg_temp.fails(format('select pos_setup(%L,%L,%L)', pg_temp.g('code'), 'X', '5831'), 'already');
select pos_save_staff(pg_temp.g('adm'), null, 'Mercy', 'cashier', '7391', true);
insert into t select 'mid', s->>'id' from jsonb_array_elements(pos_start(pg_temp.g('code'))->'staff') s where s->>'name' = 'Mercy';
insert into t select 'cash', pos_login(pg_temp.g('code'), pg_temp.g('mid')::bigint, '7391')->>'token';
select pg_temp.fails('select pos_boot(null)', 'LOGIN'); select pg_temp.fails($$select pos_boot('zz')$$, 'LOGIN');
-- cashier cannot do admin work or see the shop code
select pg_temp.fails(format('select pos_report(%L, current_date, current_date)', pg_temp.g('cash')), 'admin');
select pg_temp.fails(format('select pos_save_settings(%L, ''{}'')', pg_temp.g('cash')), 'admin');
select pg_temp.fails(format('select pos_cancel(%L, 1, ''x'')', pg_temp.g('cash')), 'admin');
select pg_temp.fails(format('select pos_correct_stock(%L, 1, 1, ''x'')', pg_temp.g('cash')), 'admin');
select pg_temp.is(pos_boot(pg_temp.g('cash'))->'settings' ? 'shop_code', false, 'code hidden');
select pg_temp.is(pos_boot(pg_temp.g('cash'))->'staff', 'null'::jsonb, 'staff hidden');
-- discount rule
reset role;
select pg_temp.is(array[pos.discount_cap(1250),pos.discount_cap(2499),pos.discount_cap(2500),pos.discount_cap(4500),pos.discount_cap(4670),pos.discount_cap(5000),pos.discount_cap(10000)], array[0,0,50,100,100,100,200], 'cap nearest 50');
update pos.settings set discount_step = 100;
select pg_temp.is(array[pos.discount_cap(2400),pos.discount_cap(2500),pos.discount_cap(4600),pos.discount_cap(7000),pos.discount_cap(8000)], array[0,100,100,100,200], 'cap nearest 100');
update pos.settings set discount_step = 50, discount_pct = 0; select pg_temp.is(pos.discount_cap(90000), 0, 'zero pct');
update pos.settings set discount_pct = 2;
create function pg_temp.st(k text) returns text language sql security definer as $$ select stock || '/' || held from pos.variants where id = (select v::bigint from t where t.k = st.k) $$;
create function pg_temp.sell(tok text, key text, q int, d int, inst boolean, paid int, meth text, code text, nm text, ph text) returns jsonb language sql as $$
  select pos_sell(pg_temp.g(tok), key::uuid, jsonb_build_array(jsonb_build_object('v', pg_temp.g('v1')::bigint, 'q', q)), d, inst, paid, meth, code, nm, ph) $$;
set role anon;
-- full cash sale: stock leaves at once; sent twice counts once
select pg_temp.is(pg_temp.sell('cash','00000000-0000-0000-0000-000000000001',3,50,false,null,'Cash',null,null,null)->>'due', '2950', 'cash sale');
select pg_temp.sell('cash','00000000-0000-0000-0000-000000000001',3,50,false,null,'Cash',null,null,null);
select pg_temp.is(pg_temp.st('v1'), '7/0', 'stock after cash sale');
select pg_temp.fails($$select pg_temp.sell('cash',gen_random_uuid()::text,3,51,false,null,'Cash',null,null,null)$$, 'most you can take off this sale is KES 50');
select pg_temp.fails($$select pg_temp.sell('adm',gen_random_uuid()::text,1,1,false,null,'Cash',null,null,null)$$, 'too small');
select pg_temp.fails($$select pg_temp.sell('cash',gen_random_uuid()::text,3,-5,false,null,'Cash',null,null,null)$$, 'most');
select pg_temp.fails($$select pg_temp.sell('cash',gen_random_uuid()::text,8,0,false,null,'Cash',null,null,null)$$, 'Only 7 left');
select pg_temp.fails($$select pg_temp.sell('cash',gen_random_uuid()::text,-1,0,false,null,'Cash',null,null,null)$$, 'quantities');
select pg_temp.fails($$select pg_temp.sell('cash',gen_random_uuid()::text,1,0,false,null,'M-Pesa','',null,null)$$, 'M-Pesa code');
-- installment: pieces are held, not sold
select pg_temp.fails($$select pg_temp.sell('cash',gen_random_uuid()::text,5,0,true,1000,'Cash',null,'Mary',null)$$, 'name and phone');
select pg_temp.fails($$select pg_temp.sell('cash',gen_random_uuid()::text,5,0,true,5000,'Cash',null,'Mary','0700000412')$$, 'pays in full');
insert into t select 'sale', pg_temp.sell('cash','00000000-0000-0000-0000-000000000002',5,100,true,2000,'M-Pesa','uab1cd2ef3','Mary','0700 000 412')->>'id';
select pg_temp.is(pg_temp.st('v1'), '7/5', 'held');
select pg_temp.is(pos_sale(pg_temp.g('cash'), pg_temp.g('sale')::bigint)->>'status', 'held', 'status held');
select pg_temp.fails($$select pg_temp.sell('cash',gen_random_uuid()::text,3,0,false,null,'Cash',null,null,null)$$, 'Only 2 left');
select pg_temp.fails(format($$select pos_pay(%L, gen_random_uuid(), %s, 500, 'M-Pesa', 'UAB1CD2EF3')$$, pg_temp.g('cash'), pg_temp.g('sale')), 'already used');
select pg_temp.fails(format($$select pos_pay(%L, gen_random_uuid(), %s, 2901, 'Cash', null)$$, pg_temp.g('cash'), pg_temp.g('sale')), 'only KES 2900');
select pos_pay(pg_temp.g('cash'), '00000000-0000-0000-0000-000000000003', pg_temp.g('sale')::bigint, 1900, 'Cash', null);
select pos_pay(pg_temp.g('cash'), '00000000-0000-0000-0000-000000000003', pg_temp.g('sale')::bigint, 1900, 'Cash', null);
select pg_temp.is(pos_customers(pg_temp.g('cash'))->0->>'balance', '1000', 'balance once');
select pg_temp.is(pg_temp.st('v1'), '7/5', 'still held');
select pg_temp.fails(format($$select pos_correct_stock(%L, %s, 4, 'count')$$, pg_temp.g('adm'), pg_temp.g('v1')), 'held');
select pg_temp.fails(format($$select pos_save_item(%L, %s, null, 'Sweater', 'sweater', '[]', true)$$, pg_temp.g('adm'), pg_temp.g('item')), 'held');
select pg_temp.is(pos_pay(pg_temp.g('cash'), gen_random_uuid(), pg_temp.g('sale')::bigint, 1000, 'Cash', null)->>'status', 'given', 'released');
select pg_temp.is(pg_temp.st('v1'), '2/0', 'left the shop');
select pg_temp.fails(format($$select pos_pay(%L, gen_random_uuid(), %s, 1, 'Cash', null)$$, pg_temp.g('cash'), pg_temp.g('sale')), 'no balance');
-- report: 2950 + 4900 sold; cash 2950+1900+1000, mpesa 2000
select pg_temp.is((select concat_ws(' ', r->>'sold', r->>'cash', r->>'mpesa', r->>'owed', r->>'discounts') from pos_report(pg_temp.g('adm'), (now() at time zone 'Africa/Nairobi')::date, (now() at time zone 'Africa/Nairobi')::date) r), '7850 5850 2000 0 150', 'report');
-- cancelling puts stock back (given) or frees held pieces (held)
select pos_cancel(pg_temp.g('adm'), pg_temp.g('sale')::bigint, 'wrong size'); select pg_temp.is(pg_temp.st('v1'), '7/0', 'cancel given');
insert into t select 'sale2', pg_temp.sell('cash',gen_random_uuid()::text,4,0,true,500,'M-Pesa','UAB1CD2EF3','Mary','0700000412')->>'id';
select pg_temp.is(pg_temp.st('v1'), '7/4', 'held again'); select pos_cancel(pg_temp.g('adm'), pg_temp.g('sale2')::bigint, 'changed mind'); select pg_temp.is(pg_temp.st('v1'), '7/0', 'cancel held');
select pg_temp.fails(format('select pos_cancel(%L, %s, ''x'')', pg_temp.g('adm'), pg_temp.g('sale2')), 'already cancelled');
-- stock in, once per key
select pos_add_stock(pg_temp.g('cash'), '00000000-0000-0000-0000-000000000009', jsonb_build_array(jsonb_build_object('v', pg_temp.g('v1')::bigint, 'q', 5)));
select pos_add_stock(pg_temp.g('cash'), '00000000-0000-0000-0000-000000000009', jsonb_build_array(jsonb_build_object('v', pg_temp.g('v1')::bigint, 'q', 5)));
select pg_temp.is(pg_temp.st('v1'), '12/0', 'added once');
-- no price, no sale
reset role; update pos.variants set price = 0 where id = pg_temp.g('v1')::bigint; set role anon;
select pg_temp.fails($$select pg_temp.sell('cash',gen_random_uuid()::text,1,0,false,null,'Cash',null,null,null)$$, 'no price');
-- a price change keeps the stock
select pos_save_item(pg_temp.g('adm'), pg_temp.g('item')::bigint, null, 'Sweater', 'sweater', jsonb_build_array(jsonb_build_object('id', pg_temp.g('v1')::bigint, 'label', '32', 'price', 1350), jsonb_build_object('label', '44', 'price', 1500)), true);
select pg_temp.is(pg_temp.st('v1'), '12/0', 'stock kept');
select pg_temp.fails(format('select pos_sell(%L, gen_random_uuid(), %L, 0, false, null, ''Cash'', null, null, null)', pg_temp.g('cash'), format('[{"v":%s,"q":1}]', pg_temp.g('v2'))), 'no longer sold');
-- changes made offline: recorded once, at the time and price they happened, odd ones flagged
create function pg_temp.sy(tok text, key text, fn text, a jsonb, at timestamptz) returns jsonb language sql as $$ select pos_sync(pg_temp.g(tok), key::uuid, fn, a, at) $$;
create function pg_temp.sl(q int, p int, d int, code text) returns jsonb language sql as $$ select jsonb_build_object('p_lines', jsonb_build_array(jsonb_build_object('v', pg_temp.g('v1')::bigint, 'q', q, 'p', p)), 'p_discount', d, 'p_installment', false, 'p_method', case when code is null then 'Cash' else 'M-Pesa' end, 'p_code', code) $$;
select pg_temp.fails($$select pg_temp.sy('cash','00000000-0000-0000-0000-0000000000a0','pos_sell',pg_temp.sl(13,1350,0,null),null)$$, 'Only 12 left');
select pg_temp.is(pg_temp.sy('cash','00000000-0000-0000-0000-0000000000a1','pos_sell',pg_temp.sl(2,1,0,null),null)->>'due', '2700', 'online price comes from the shop');
select pg_temp.is(pg_temp.sy('cash','00000000-0000-0000-0000-0000000000a2','pos_sell',pg_temp.sl(11,1300,0,'OFF1CODE99'),now())->>'ref', 'T-000000', 'offline ref');
select pg_temp.sy('cash','00000000-0000-0000-0000-0000000000a2','pos_sell',pg_temp.sl(11,1300,0,'OFF1CODE99'),now());
select pg_temp.is(pg_temp.st('v1'), '-1/0', 'offline oversell once');
select pg_temp.is(pg_temp.sy('cash','00000000-0000-0000-0000-0000000000a3','pos_sell',pg_temp.sl(1,1350,300,'OFF1CODE99'),now())->>'due', '1050', 'used code and high discount kept');
select pg_temp.is((select count(*)::int from jsonb_array_elements(pos_log(pg_temp.g('adm'))) l where l->>'what' like 'CHECK sale%'), 3, 'three flags');
select pg_temp.fails($$select pg_temp.sy('cash',gen_random_uuid()::text,'pos_cancel','{"p_sale":1,"p_reason":"x"}',now())$$, 'admin');
select pg_temp.fails($$select pg_temp.sy('cash',gen_random_uuid()::text,'pos_new_code','{}',now())$$, 'Unknown');
select pg_temp.sy('adm','00000000-0000-0000-0000-0000000000a4','pos_correct_stock',jsonb_build_object('p_variant',pg_temp.g('v1')::bigint,'p_was',5,'p_count',9,'p_reason','count'),now());
select pg_temp.is(pg_temp.st('v1'), '2/0', 'offline count applies the difference');
insert into t select 'newg', pg_temp.sy('adm','00000000-0000-0000-0000-0000000000a5','pos_save_group','{"p_name":"Offline School","p_c1":"#111111","p_c2":"#222222","p_active":true}',now())::text;
select pg_temp.is(pg_temp.sy('adm','00000000-0000-0000-0000-0000000000a5','pos_save_group','{"p_name":"Offline School","p_c1":"#111111","p_c2":"#222222","p_active":true}',now())::text, pg_temp.g('newg'), 'same school back');
select pg_temp.is(jsonb_array_length(pg_temp.sy('adm','00000000-0000-0000-0000-0000000000a6','pos_save_item',jsonb_build_object('p_level',(pg_temp.g('newg')::jsonb->>'level')::bigint,'p_name','Tie','p_kind','tie','p_sizes','[{"label":"A","price":10},{"label":"B","price":20}]'::jsonb,'p_active',true),now())->'sizes'), 2, 'new size ids');
-- photos
select pg_temp.sy('adm','00000000-0000-0000-0000-0000000000b1','pos_save_photo',jsonb_build_object('p_item',pg_temp.g('item')::bigint,'p_photo','00000000-0000-0000-0000-00000000f001','p_thumb','data:image/jpeg;base64,AAAA','p_full','data:image/jpeg;base64,BBBB'),now());
select pg_temp.is(pos_boot(pg_temp.g('cash'))::text like '%00000000-0000-0000-0000-00000000f001%', true, 'photo id in the shop');
select pg_temp.is(pos_photos(pg_temp.g('cash'), '["00000000-0000-0000-0000-00000000f001"]', false)->>'00000000-0000-0000-0000-00000000f001', 'data:image/jpeg;base64,AAAA', 'small photo');
select pg_temp.fails(format($$select pos_save_photo(%L, %s, '00000000-0000-0000-0000-00000000f002', 'x" onerror="1', 'data:image/jpeg;base64,BBBB')$$, pg_temp.g('adm'), pg_temp.g('item')), 'not a photo');
select pg_temp.fails(format($$select pos_save_photo(%L, %s, null, null, null)$$, pg_temp.g('cash'), pg_temp.g('item')), 'admin');
select pg_temp.fails($$select pos_photos('zz', '[]', false)$$, 'LOGIN');
select pos_save_photo(pg_temp.g('adm'), pg_temp.g('item')::bigint, null, null, null);
select pg_temp.is(pos_boot(pg_temp.g('cash'))::text like '%00000000f001%', false, 'photo removed');
-- one item for two schools. Two separate items are joined; the old size still reaches the right stock.
reset role;
insert into t select 'lv1', level_id::text from pos.items where id = pg_temp.g('item')::bigint;
insert into t select 'lv2', (pg_temp.g('newg')::jsonb->>'level');
insert into t select 'twin', pg_temp.sy('adm','00000000-0000-0000-0000-0000000000c1','pos_save_item',jsonb_build_object('p_level',pg_temp.g('lv2')::bigint,'p_name','Sweater','p_kind','sweater','p_sizes','[{"label":"32","price":1400},{"label":"XXL","price":1900}]'::jsonb,'p_active',true),now())::text;
insert into t select 'tv', pg_temp.g('twin')::jsonb->'sizes'->>0;
select pg_temp.sy('adm','00000000-0000-0000-0000-0000000000c2','pos_add_stock',jsonb_build_object('p_lines',jsonb_build_array(jsonb_build_object('v',pg_temp.g('tv')::bigint,'q',10))),null);
insert into t select 'tsale', pg_temp.sy('cash','00000000-0000-0000-0000-0000000000c3','pos_sell',jsonb_build_object('p_lines',jsonb_build_array(jsonb_build_object('v',pg_temp.g('tv')::bigint,'q',2)),'p_discount',0,'p_installment',true,'p_paid',100,'p_method','Cash','p_name','Jo','p_phone','0711000111'),null)->>'id';
select pg_temp.fails(format($$select pos_share_item(%L, %s, '[]', '[]')$$, pg_temp.g('adm'), pg_temp.g('item')), 'at least one');
select pg_temp.fails(format($$select pos_share_item(%L, %s, '[1]', '[]')$$, pg_temp.g('cash'), pg_temp.g('item')), 'admin');
select pg_temp.sy('adm','00000000-0000-0000-0000-0000000000c4','pos_share_item',jsonb_build_object('p_item',pg_temp.g('item')::bigint,'p_levels',jsonb_build_array(pg_temp.g('lv1')::bigint,pg_temp.g('lv2')::bigint),'p_join',jsonb_build_array(jsonb_build_object('item',(pg_temp.g('twin')::jsonb->>'id')::bigint,'add',true))),null);
select pg_temp.is(pg_temp.st('v1'), '12/2', 'joined stock and held pieces');
select pg_temp.is((select count(*)::int from jsonb_path_query(pos_boot(pg_temp.g('cash')), '$.groups[*].levels[*].items[*].id') x where x::text = pg_temp.g('item')), 2, 'shows in both schools');
select pg_temp.is((select count(*)::int from pos.variants where item_id = pg_temp.g('item')::bigint and active and label = 'XXL'), 1, 'extra size moved');
select pg_temp.is(pg_temp.sy('cash','00000000-0000-0000-0000-0000000000c5','pos_sell',jsonb_build_object('p_lines',jsonb_build_array(jsonb_build_object('v',pg_temp.g('tv')::bigint,'q',3,'p',1350,'l',pg_temp.g('lv2')::bigint)),'p_discount',0,'p_installment',false,'p_method','Cash'),now())->'lines'->0->>'detail', 'Offline School, size 32', 'sold for the second school');
select pg_temp.is(pg_temp.st('v1'), '9/2', 'one stock');
select pg_temp.sy('cash','00000000-0000-0000-0000-0000000000c6','pos_pay',jsonb_build_object('p_sale',pg_temp.g('tsale')::bigint,'p_amount',2700,'p_method','Cash'),null);
select pg_temp.is(pg_temp.st('v1'), '7/0', 'installment from before joining is handed over from the one stock');
select pg_temp.sy('adm','00000000-0000-0000-0000-0000000000c7','pos_cancel',jsonb_build_object('p_sale',pg_temp.g('tsale')::bigint,'p_reason','test'),null);
select pg_temp.is(pg_temp.st('v1'), '9/0', 'cancelled goes back to the one stock');
select pg_temp.fails(format($$select pos_save_level(%L, %s, null, 'All', false)$$, pg_temp.g('adm'), pg_temp.g('lv2')), 'items first');
select pos_save_group(pg_temp.g('adm'), (select group_id from pos.levels where id = pg_temp.g('lv2')::bigint), 'Offline School', null, '#111111', '#222222', false);
select pg_temp.is((select count(*)::int from jsonb_path_query(pos_boot(pg_temp.g('cash')), '$.groups[*].levels[*].items[*].id') x where x::text = pg_temp.g('item')), 1, 'stays with the other school');
select pg_temp.is((select count(*)::int from pos.item_levels), 0, 'no loose ends');
-- the logo is added when selling: KES 100 more, off the same stock
insert into t select 'lshirt', pg_temp.sy('adm','00000000-0000-0000-0000-0000000000d1','pos_save_item',jsonb_build_object('p_level',pg_temp.g('lv1')::bigint,'p_name','Logo Shirt','p_kind','shirt','p_sizes',jsonb_build_array(jsonb_build_object('label','32','price',500,'logo_ok',true),jsonb_build_object('label','34','price',500)),'p_active',true),null)::text;
insert into t select 'z32', pg_temp.g('lshirt')::jsonb->'sizes'->>0; insert into t select 'z34', pg_temp.g('lshirt')::jsonb->'sizes'->>1;
select pg_temp.sy('adm','00000000-0000-0000-0000-0000000000d2','pos_add_stock',jsonb_build_object('p_lines',jsonb_build_array(jsonb_build_object('v',pg_temp.g('z32')::bigint,'q',5),jsonb_build_object('v',pg_temp.g('z34')::bigint,'q',5))),null);
create function pg_temp.two(a int, b int) returns jsonb language sql as $$ select jsonb_build_array(jsonb_build_object('v',pg_temp.g('z32')::bigint,'q',a,'g',true),jsonb_build_object('v',pg_temp.g('z32')::bigint,'q',b)) $$;
create function pg_temp.zst() returns text language sql as $$ select stock || '/' || held from pos.variants where id = pg_temp.g('z32')::bigint $$;
insert into t select 'ls', pos_sell(pg_temp.g('cash'),'00000000-0000-0000-0000-0000000000d3',pg_temp.two(2,1),0,false,null,'Cash',null,null,null)::text;
select pg_temp.is(pg_temp.g('ls')::jsonb->>'due', '1700', 'logo price charged');
select pg_temp.is(pg_temp.g('ls')::jsonb->'lines'->0->>'detail' like '%size 32, with logo', true, 'receipt says with logo');
select pg_temp.is(pg_temp.g('ls')::jsonb->'lines'->1->>'detail' like '%size 32', true, 'and without on the other line');
select pg_temp.is(pg_temp.zst(), '2/0', 'one stock');
select pg_temp.fails(format($$select pos_sell(%L,'00000000-0000-0000-0000-0000000000d4',%L,0,false,null,'Cash',null,null,null)$$, pg_temp.g('cash'), pg_temp.two(2,1)), 'Only 2 left');
select pg_temp.fails(format($$select pos_sell(%L,'00000000-0000-0000-0000-0000000000d5',%L,0,false,null,'Cash',null,null,null)$$, pg_temp.g('cash'), jsonb_build_array(jsonb_build_object('v',pg_temp.g('z34')::bigint,'q',1,'g',true))), 'not sold with a logo');
insert into t select 'lh', pos_sell(pg_temp.g('cash'),'00000000-0000-0000-0000-0000000000d6',pg_temp.two(1,1),0,true,200,'Cash',null,'Logo Customer','0711222333')::text;
select pg_temp.is(pg_temp.zst(), '2/2', 'both held');
select pos_pay(pg_temp.g('cash'),'00000000-0000-0000-0000-0000000000d7',(pg_temp.g('lh')::jsonb->>'id')::bigint,900,'Cash',null);
select pg_temp.is(pg_temp.zst(), '0/0', 'both handed over');
select pos_cancel(pg_temp.g('adm'),(pg_temp.g('ls')::jsonb->>'id')::bigint,'test');
select pg_temp.is(pg_temp.zst(), '3/0', 'both lines come back when cancelled');
select pos_save_settings(pg_temp.g('adm'), '{"logo_price":150}');
select pg_temp.is(pos_sell(pg_temp.g('cash'),'00000000-0000-0000-0000-0000000000d8',pg_temp.two(1,0) - 1,0,false,null,'Cash',null,null,null)->>'due', '650', 'logo price follows the setting');
select pos_save_settings(pg_temp.g('adm'), '{"logo_price":100}');
-- logo pieces made by the first version, with their own stock, move into the plain size when schema.sql runs again
insert into pos.variants(item_id, label, price, stock, logo_group) select item_id, '34', 600, 4, (select id from pos.groups limit 1) from pos.variants where id = pg_temp.g('z34')::bigint;
insert into pos.variants(item_id, label, price, stock, logo_group) select item_id, '40', 600, 2, (select id from pos.groups limit 1) from pos.variants where id = pg_temp.g('z34')::bigint;
\ir ../supabase/schema.sql
\ir ../supabase/schema.sql
select pg_temp.is((select string_agg(label || ':' || price || ':' || stock || ':' || logo_ok, ',' order by label) from pos.variants where active and item_id = (pg_temp.g('lshirt')::jsonb->>'id')::bigint), '32:500:2:true,34:500:9:true,40:500:2:true', 'old logo sizes moved over');
set role anon;

-- an ended login may send offline work for a week, but not work online
reset role; update pos.sessions set created_at = now() - interval '3 days', expires_at = now() - interval '2 days' where staff_id = pg_temp.g('mid')::bigint;
set role anon;
select pg_temp.fails($$select pg_temp.sy('cash',gen_random_uuid()::text,'pos_sell',pg_temp.sl(1,1350,0,null),null)$$, 'LOGIN');
select pg_temp.is((pg_temp.sy('cash','00000000-0000-0000-0000-0000000000a7','pos_sell',pg_temp.sl(1,1350,0,null),now() - interval '60 hours')->>'at')::date, (now() - interval '60 hours')::date, 'kept its own time');
reset role; update pos.sessions set expires_at = now() + interval '1 hour' where staff_id = pg_temp.g('mid')::bigint; set role anon;
-- wrong PINs lock the login; switching off ends the session
select pos_login(pg_temp.g('code'), pg_temp.g('mid')::bigint, '0000') from generate_series(1,5);
select pg_temp.is(pos_login(pg_temp.g('code'), pg_temp.g('mid')::bigint, '7391')->>'error' like 'Too many%', true, 'locked');
select pos_save_staff(pg_temp.g('adm'), pg_temp.g('mid')::bigint, 'Mercy', 'cashier', null, false);
select pg_temp.fails(format('select pos_boot(%L)', pg_temp.g('cash')), 'LOGIN');
reset role;
\echo ALL DATABASE CHECKS PASSED
