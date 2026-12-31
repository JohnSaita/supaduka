-- Schools and items to start from. Prices are 0 until the admin types them, and an item cannot be sold at 0.
-- Runs only on an empty shop.
do $$
declare g bigint; l bigint; i bigint; r record; z text; n int;
begin
  if exists (select 1 from pos.groups) then return; end if;
  for r in select * from (values
    ('Kisiriri Senior School','Senior School','#22386f','#d9a92b','All','Sweater','sweater','32,34,36,38,40,42'),
    ('Kisiriri Senior School','Senior School','#22386f','#d9a92b','All','Shirt','shirt','32,34,36,38,40,42'),
    ('Kisiriri Senior School','Senior School','#22386f','#d9a92b','All','T-shirt','tshirt','32,34,36,38,40,42'),
    ('Kisiriri Senior School','Senior School','#22386f','#d9a92b','All','Trousers','trousers','28,30,32,34,36,38'),
    ('Kisiriri Junior School','Junior School','#1d6146','#e9e4d2','All','Sweater','sweater','28,30,32,34,36,38'),
    ('Kisiriri Junior School','Junior School','#1d6146','#e9e4d2','All','Shirt','shirt','28,30,32,34,36,38'),
    ('Kisiriri Junior School','Junior School','#1d6146','#e9e4d2','All','Trousers','trousers','24,26,28,30,32,34'),
    ('Kisiriri Outreach Academy','Outreach Academy','#a3322b','#22386f','Primary','Sweater','sweater','22,24,26,28,30,32'),
    ('Kisiriri Outreach Academy','Outreach Academy','#a3322b','#22386f','Primary','Shirt','shirt','22,24,26,28,30,32'),
    ('Kisiriri Outreach Academy','Outreach Academy','#a3322b','#22386f','Primary','Shorts','shorts','20,22,24,26,28,30'),
    ('Kisiriri Outreach Academy','Outreach Academy','#a3322b','#22386f','Primary','Dress','dress','22,24,26,28,30,32'),
    ('Kisiriri Outreach Academy','Outreach Academy','#a3322b','#22386f','Junior','Skirt','skirt','24,26,28,30,32,34'),
    ('Kisiriri Outreach Academy','Outreach Academy','#a3322b','#22386f','Junior','Shirt','shirt','28,30,32,34,36,38'),
    ('Kisiriri Outreach Academy','Outreach Academy','#a3322b','#22386f','Junior','Sweater','sweater','28,30,32,34,36,38'),
    ('Books','Books','#2f6f8f','#ffffff','All','Exercise book A4','book','96 pages,120 pages,200 pages'),
    ('Books','Books','#2f6f8f','#ffffff','All','Exercise book A5','book','48 pages,96 pages,120 pages'),
    ('Accessories','Accessories','#5b4a7d','#d9d2e6','All','School tie','tie','One size'),
    ('Accessories','Accessories','#5b4a7d','#d9d2e6','All','Socks','socks','Small,Medium,Large'),
    ('Accessories','Accessories','#5b4a7d','#d9d2e6','All','School bag','bag','Medium,Large')
  ) v(gn,gs,c1,c2,ln,item,kind,sizes) loop
    select id into g from pos.groups where name = r.gn;
    if g is null then insert into pos.groups(name,short,c1,c2,sort) values (r.gn,r.gs,r.c1,r.c2,(select count(*) from pos.groups)) returning id into g; end if;
    l := null; select id into l from pos.levels where group_id = g and name = r.ln;
    if l is null then insert into pos.levels(group_id,name,sort) values (g,r.ln,(select count(*) from pos.levels where group_id=g)) returning id into l; end if;
    insert into pos.items(level_id,name,kind,sort) values (l,r.item,r.kind,(select count(*) from pos.items where level_id=l)) returning id into i;
    n := 0;
    foreach z in array string_to_array(r.sizes, ',') loop n := n + 1; insert into pos.variants(item_id,label,price,sort) values (i,z,0,n); end loop;
  end loop;
end $$;
