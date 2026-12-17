-- Behavior and security tests for the SubSafe schema. Run with supabase/tests/run.sh.
\set ON_ERROR_STOP 1
SET client_min_messages = notice;

-- Test helpers (pg_temp lives only for this session).
CREATE FUNCTION pg_temp.ok(cond boolean, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', label; END IF; RAISE NOTICE 'ok - %', label; END $$;
CREATE FUNCTION pg_temp.fails(stmt text, expected text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE stmt;
  EXCEPTION WHEN others THEN
    IF SQLERRM NOT ILIKE '%' || expected || '%' THEN RAISE EXCEPTION 'FAILED: % (wrong error: %)', label, SQLERRM; END IF;
    RAISE NOTICE 'ok - %', label; RETURN;
  END;
  RAISE EXCEPTION 'FAILED: % (no error)', label;
END $$;
CREATE FUNCTION pg_temp.act_as(uid uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', CASE WHEN uid IS NULL THEN '{"role":"service_role"}' ELSE json_build_object('sub', uid, 'role', 'authenticated')::text END, false)
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pg_temp TO anon, authenticated, service_role;

INSERT INTO auth.users(id, email) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'owner.a@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner.b@example.com'),
  ('00000000-0000-0000-0000-0000000000a2', 'cook.a@example.com'),
  ('00000000-0000-0000-0000-0000000000ee', 'stranger@example.com'),
  ('00000000-0000-0000-0000-0000000000d0', 'demo.staff@subsafe.demo');
INSERT INTO auth.users(id, email, email_confirmed_at) VALUES ('00000000-0000-0000-0000-0000000000a3', 'late.cook@example.com', NULL);

-- ── Onboarding ──────────────────────────────────────────────────────────────
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1'); SET ROLE authenticated;
SELECT public.create_restaurant('Taqueria Alpha', 'taqueria-alpha', 'Tempe, AZ', 'US Foods Tempe', 'America/Phoenix') AS a \gset
SELECT pg_temp.fails($$SELECT public.create_restaurant('Copycat', 'taqueria-alpha')$$, 'already taken', 'slugs are unique');
SELECT pg_temp.fails($$SELECT public.create_restaurant('Bad', 'Bad Slug!')$$, 'slug_check', 'slug format is enforced');
RESET ROLE;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000b1'); SET ROLE authenticated;
SELECT public.create_restaurant('Bistro Bravo', 'bistro-bravo', 'Mesa, AZ', 'US Foods Tempe') AS b \gset
SELECT public.create_restaurant('Cafe Charlie', 'cafe-charlie', 'Tucson, AZ', 'Sysco Tucson') AS c \gset
RESET ROLE;

-- ── Menu import ─────────────────────────────────────────────────────────────
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1'); SET ROLE authenticated;
SELECT public.import_menu(:'a', '{
  "ingredients": [
    {"name": "Salsa Roja", "category": "Sauces", "brand": "Casa Roja", "allergens": [], "barcode": "07500000000011"},
    {"name": "Flour Tortilla", "category": "Bakery", "brand": "Sonora Tortillas", "allergens": ["Wheat"]},
    {"name": "Crema", "category": "Dairy", "brand": "Lala", "allergens": ["Milk"]},
    {"name": "Mystery Mole", "category": "Sauces", "brand": "Abuela"}
  ],
  "dishes": [
    {"name": "Carne Asada Taco", "category": "Tacos", "description": "Grilled steak", "price": "4.50", "ingredients": ["Salsa Roja", "Flour Tortilla"]},
    {"name": "Quesadilla", "category": "Plates", "price": 9, "allergens": ["Milk"], "ingredients": ["Flour Tortilla", "Crema"]},
    {"name": "Enmoladas", "category": "Plates", "price": 12, "ingredients": ["Mystery Mole"]}
  ]}'::jsonb) AS import_result \gset
SELECT pg_temp.ok((:'import_result'::jsonb->>'links')::int = 5, 'import links dishes to ingredients');
SELECT pg_temp.ok((SELECT allergens_unverified FROM public.ingredients WHERE name = 'Mystery Mole'), 'import flags ingredients with unknown allergens');
SELECT pg_temp.fails(format($$SELECT public.import_menu(%L, '{"ingredients":[],"dishes":[{"name":"Ghost","ingredients":["Nope"]}]}')$$, :'a'), 'not in the ingredient list', 'import rejects unknown ingredients');
SELECT pg_temp.ok(NOT EXISTS (SELECT 1 FROM public.menu_items WHERE name = 'Ghost'), 'failed import changes nothing');
SELECT pg_temp.fails(format($$SELECT public.import_menu(%L, '{"ingredients":[{"name":"X","brand":"Y","allergens":["Gluten"]}],"dishes":[]}')$$, :'a'), 'Unsupported allergen', 'import rejects unknown allergens');
RESET ROLE;

SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000b1'); SET ROLE authenticated;
SELECT public.import_menu(:'b', '{"ingredients":[{"name":"Salsa Roja","brand":"Casa Roja","allergens":[]},{"name":"Bolillo","brand":"Panaderia","allergens":["Wheat"]}],
  "dishes":[{"name":"Torta","price":11,"ingredients":["Salsa Roja","Bolillo"]}]}'::jsonb);
SELECT public.import_menu(:'c', '{"ingredients":[{"name":"Salsa Roja","brand":"Casa Roja","allergens":[]}],"dishes":[{"name":"Chips","ingredients":["Salsa Roja"]}]}'::jsonb);
RESET ROLE;

SELECT id AS a_salsa FROM public.ingredients WHERE restaurant_id = :'a' AND name = 'Salsa Roja' \gset
SELECT id AS a_tortilla FROM public.ingredients WHERE restaurant_id = :'a' AND name = 'Flour Tortilla' \gset
SELECT id AS b_salsa FROM public.ingredients WHERE restaurant_id = :'b' AND name = 'Salsa Roja' \gset
SELECT id AS b_bolillo FROM public.ingredients WHERE restaurant_id = :'b' AND name = 'Bolillo' \gset
SELECT id AS a_taco FROM public.menu_items WHERE restaurant_id = :'a' AND name = 'Carne Asada Taco' \gset

-- ── Isolation between restaurants ───────────────────────────────────────────
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000ee'); SET ROLE authenticated;
SELECT pg_temp.ok((SELECT count(*) FROM public.ingredients) = 0, 'a stranger sees no ingredients');
SELECT pg_temp.ok((SELECT count(*) FROM public.restaurants) = 0, 'a stranger sees no restaurants');
SELECT pg_temp.fails(format($$SELECT public.import_menu(%L, '{"ingredients":[],"dishes":[]}')$$, :'a'), 'do not have access', 'a stranger cannot import');
SELECT pg_temp.fails(format($$SELECT public.publish_substitution('{"ingredientId":"%s","logId":"%s","source":"BARCODE","barcode":"12345678","brand":"X","ingredientText":"x","detectedAllergens":[],"mayContainAllergens":[],"checked":true}')$$, :'a_salsa', gen_random_uuid()), 'do not have access', 'a stranger cannot publish');
SELECT pg_temp.fails($$UPDATE public.ingredients SET active_brand = 'hacked'$$, 'permission denied', 'tables cannot be written directly');
SELECT pg_temp.fails($$INSERT INTO public.restaurant_members VALUES ('00000000-0000-0000-0000-000000000000', auth.uid(), 'owner')$$, 'permission denied', 'nobody can add themselves to a team');
RESET ROLE;

SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1'); SET ROLE authenticated;
SELECT pg_temp.ok((SELECT count(*) FROM public.ingredients) = 4, 'owner A sees only their 4 ingredients');
SELECT pg_temp.ok((SELECT array_agg(slug ORDER BY slug) FROM public.restaurants) = ARRAY['bistro-bravo','taqueria-alpha'], 'owner A sees their restaurant and same-route neighbors only');
SELECT pg_temp.fails(format($$SELECT public.save_menu_item(%L, NULL, 'Sneaky', 'Menu', '', 1, '{}', ARRAY[%L]::uuid[])$$, :'a', :'b_salsa'), 'foreign key', 'dishes cannot use another restaurant''s ingredients');
RESET ROLE;

-- ── Team invites and roles ──────────────────────────────────────────────────
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1'); SET ROLE authenticated;
SELECT public.invite_member(:'a', 'Cook.A@Example.com ', 'staff');
SELECT public.invite_member(:'a', 'late.cook@example.com', 'staff');
RESET ROLE;
SELECT pg_temp.ok((SELECT role FROM public.restaurant_members WHERE restaurant_id = :'a' AND user_id = '00000000-0000-0000-0000-0000000000a2') = 'staff', 'existing confirmed users join on invite');
SELECT pg_temp.ok(NOT EXISTS (SELECT 1 FROM public.restaurant_members WHERE user_id = '00000000-0000-0000-0000-0000000000a3'), 'unconfirmed emails do not join');
UPDATE auth.users SET email_confirmed_at = now() WHERE id = '00000000-0000-0000-0000-0000000000a3';
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a3'); SET ROLE authenticated;
SELECT pg_temp.ok(public.accept_my_invites() = 1, 'invites are accepted after confirming email');
RESET ROLE;

SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a2'); SET ROLE authenticated;
SELECT pg_temp.fails(format($$SELECT public.invite_member(%L, 'x@example.com', 'staff')$$, :'a'), 'do not have access', 'staff cannot invite');
SELECT pg_temp.fails(format($$SELECT public.import_menu(%L, '{"ingredients":[],"dishes":[]}')$$, :'a'), 'do not have access', 'staff cannot edit the menu');
SELECT pg_temp.ok((SELECT count(*) FROM public.restaurant_invites) = 0, 'staff cannot see invites');
RESET ROLE;

-- ── Publishing, the shared library and chain alerts ─────────────────────────
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a2'); SET ROLE authenticated;
SELECT public.publish_substitution(jsonb_build_object('ingredientId', :'a_salsa', 'logId', gen_random_uuid(), 'source', 'BARCODE', 'barcode', '07501234567890',
  'brand', 'Brand B Salsa', 'product', 'Salsa Roja', 'ingredientText', 'Tomato, chile, sesame seeds', 'detectedAllergens', '["Sesame"]'::jsonb, 'mayContainAllergens', '["Peanuts"]'::jsonb, 'checked', true)) AS a_log \gset
SELECT pg_temp.ok((SELECT is_substituted AND active_allergens = ARRAY['Sesame'] FROM public.ingredients WHERE id = :'a_salsa'), 'publishing swaps the active brand');
SELECT pg_temp.ok((SELECT newly_added_allergens FROM public.substitution_logs WHERE id = :'a_log') = ARRAY['Sesame'], 'new allergens are computed against the standard brand');
SELECT pg_temp.ok((SELECT expected_end_date FROM public.substitution_logs WHERE id = :'a_log') = public.restaurant_today(:'a') + 7, 'swaps default to a one-week end date');
SELECT pg_temp.ok((SELECT confirmed_kitchens FROM public.known_products WHERE barcode = '07501234567890') = 1, 'a confirmed swap adds the product to the library');
SELECT pg_temp.fails(format($$SELECT public.publish_substitution('{"ingredientId":"%s","logId":"%s","source":"BARCODE","barcode":"07501234567890","brand":"Other","ingredientText":"x","detectedAllergens":[],"mayContainAllergens":[],"checked":true}')$$, :'a_salsa', gen_random_uuid()), 'existing active swap', 'an active swap is never overwritten');
SELECT pg_temp.fails(format($$SELECT public.publish_substitution('{"ingredientId":"%s","logId":"%s","source":"BARCODE","barcode":"07501234567890","brand":"Other","ingredientText":"x","detectedAllergens":[],"mayContainAllergens":[],"checked":false}')$$, :'a_tortilla', gen_random_uuid()), 'Check the label', 'publishing requires the label check');
SELECT pg_temp.fails(format($$SELECT public.publish_substitution('{"ingredientId":"%s","logId":"%s","source":"BARCODE","barcode":"12345678","brand":"X","ingredientText":"x","detectedAllergens":"[\"Milk\"]","mayContainAllergens":[],"checked":true}')$$, :'a_tortilla', gen_random_uuid()), 'Allergen lists are required', 'malformed allergen lists are rejected, never read as none');
SELECT pg_temp.fails(format($$SELECT public.publish_substitution('{"ingredientId":"%s","logId":"%s","source":"PHOTO","photoPath":"%s/00000000-0000-0000-0000-0000000000a2/nope.jpg","brand":"X","ingredientText":"x","detectedAllergens":[],"mayContainAllergens":[],"checked":true}')$$, :'a_tortilla', gen_random_uuid(), :'a'), 'photo was not saved', 'photo swaps need a saved photo');
SELECT pg_temp.ok((SELECT count(*) FROM public.network_alerts) = 1, 'a swap that adds allergens alerts the delivery route');
RESET ROLE;

SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000b1'); SET ROLE authenticated;
SELECT pg_temp.ok((SELECT count(*) FROM public.network_alerts) = 1, 'restaurants on the same route see the alert');
SELECT id AS alert FROM public.network_alerts \gset
SELECT public.acknowledge_network_alert(:'alert', :'b');
SELECT pg_temp.fails(format($$SELECT public.acknowledge_network_alert(%L, %L)$$, :'alert', :'c'), 'not on that delivery route', 'restaurants on other routes cannot acknowledge');
SELECT public.publish_substitution(jsonb_build_object('ingredientId', :'b_salsa', 'logId', gen_random_uuid(), 'source', 'BARCODE', 'barcode', '07501234567890',
  'brand', 'Brand B Salsa', 'product', 'Salsa Roja', 'ingredientText', 'Tomato, chile, sesame seeds', 'detectedAllergens', '["Sesame"]'::jsonb, 'mayContainAllergens', '["Peanuts"]'::jsonb, 'checked', true));
SELECT pg_temp.ok((SELECT confirmed_kitchens FROM public.known_products WHERE barcode = '07501234567890') = 2, 'a second kitchen confirming the same label raises the count');
SELECT public.publish_substitution(jsonb_build_object('ingredientId', :'b_bolillo', 'logId', gen_random_uuid(), 'source', 'BARCODE', 'barcode', '07501234567890',
  'brand', 'Brand B Salsa', 'product', 'Salsa Roja', 'ingredientText', 'Tomato, chile, peanuts', 'detectedAllergens', '["Peanuts"]'::jsonb, 'mayContainAllergens', '[]'::jsonb, 'checked', true));
SELECT pg_temp.ok((SELECT confirmed_kitchens = 1 AND previous_detected_allergens = ARRAY['Sesame'] AND label_changed_at IS NOT NULL FROM public.known_products WHERE barcode = '07501234567890'),
  'a different label resets the count and flags the change');
RESET ROLE;

SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000ee'); SET ROLE authenticated;
SELECT pg_temp.ok((SELECT count(*) FROM public.network_alerts) = 0, 'people outside the route see no alerts');
SELECT pg_temp.ok((SELECT count(*) FROM public.known_products) = 0, 'people with no restaurant cannot read the library');
RESET ROLE;

-- ── Guest menu (public) ─────────────────────────────────────────────────────
SET ROLE anon;
SELECT pg_temp.ok((SELECT current_allergens FROM public.guest_menu_live('taqueria-alpha') WHERE name = 'Carne Asada Taco') = ARRAY['Sesame','Wheat'], 'guest menu shows the swapped allergens');
SELECT pg_temp.ok((SELECT has_substitution AND added_allergens = ARRAY['Sesame'] AND may_contain_allergens = ARRAY['Peanuts'] FROM public.guest_menu_live('taqueria-alpha') WHERE name = 'Carne Asada Taco'), 'guest menu flags what changed');
SELECT pg_temp.ok((SELECT count(*) FROM public.guest_menu_live('bistro-bravo')) = 1, 'each guest menu only lists its own dishes');
SELECT pg_temp.ok((SELECT count(*) FROM public.guest_menu_live('no-such-place')) = 0, 'unknown restaurants return nothing');
SELECT pg_temp.fails($$SELECT * FROM public.ingredients$$, 'permission denied', 'guests cannot read kitchen records');
SELECT pg_temp.fails($$SELECT public.expire_due_swaps()$$, 'permission denied', 'guests cannot run the daily job');
RESET ROLE;
SELECT pg_temp.ok(EXISTS (SELECT 1 FROM realtime.sent WHERE topic = 'guest-menu:' || :'a'), 'changes notify that restaurant''s guest-menu channel');

-- ── Ending swaps and the daily job ──────────────────────────────────────────
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a2'); SET ROLE authenticated;
SELECT public.confirm_still_using(:'a_log');
SELECT pg_temp.fails(format($$SELECT public.end_swap(%L, 'AUTO_EXPIRED')$$, :'a_log'), 'Only the daily job', 'people cannot fake an auto-expiry');
SELECT public.end_swap(:'a_log', 'RAN_OUT');
SELECT pg_temp.ok((SELECT NOT is_substituted AND active_allergens = '{}' FROM public.ingredients WHERE id = :'a_salsa'), 'ending a swap restores the standard brand');
SELECT pg_temp.ok((SELECT resolved_at IS NOT NULL FROM public.network_alerts WHERE substitution_log_id = :'a_log'), 'ending a swap resolves its chain alert');
SELECT public.publish_substitution(jsonb_build_object('ingredientId', :'a_salsa', 'logId', gen_random_uuid(), 'source', 'KNOWN_PRODUCT',
  'knownProductId', (SELECT id FROM public.known_products WHERE barcode = '000000100031'), 'brand', 'Demo Brand B', 'ingredientText', 'Canola oil.', 'detectedAllergens', '[]'::jsonb, 'mayContainAllergens', '[]'::jsonb, 'checked', true)) AS harmless \gset
SELECT public.publish_substitution(jsonb_build_object('ingredientId', :'a_tortilla', 'logId', gen_random_uuid(), 'source', 'BARCODE', 'barcode', '07509999999999',
  'brand', 'Tortilla B', 'ingredientText', 'Wheat flour, milk', 'detectedAllergens', '["Milk","Wheat"]'::jsonb, 'mayContainAllergens', '[]'::jsonb, 'checked', true)) AS risky \gset
RESET ROLE;
UPDATE public.substitution_logs SET expected_end_date = current_date - 3 WHERE id IN (:'harmless', :'risky');
SELECT pg_temp.act_as(NULL); SET ROLE service_role;
SELECT public.expire_due_swaps() AS expiry \gset
RESET ROLE;
SELECT pg_temp.ok(:'expiry'::jsonb = '{"autoExpired": 1, "overdueNeedingStaff": 1}'::jsonb, 'the daily job reports what it did');
SELECT pg_temp.ok((SELECT ended_reason FROM public.substitution_logs WHERE id = :'harmless') = 'AUTO_EXPIRED', 'overdue swaps that added nothing end on their own');
SELECT pg_temp.ok((SELECT status FROM public.substitution_logs WHERE id = :'risky') = 'ACTIVE', 'overdue swaps that added allergens wait for a person');

-- ── AI cost limits ──────────────────────────────────────────────────────────
SET ROLE service_role;
SELECT pg_temp.ok(public.claim_ai_scan(:'a', '00000000-0000-0000-0000-0000000000a2', gen_random_uuid(), 'AI_SCAN', 2), 'first AI scan is allowed');
SELECT pg_temp.ok(public.claim_ai_scan(:'a', '00000000-0000-0000-0000-0000000000a2', gen_random_uuid(), 'AI_SCAN', 2), 'second AI scan is allowed');
SELECT pg_temp.ok(NOT public.claim_ai_scan(:'a', '00000000-0000-0000-0000-0000000000a2', gen_random_uuid(), 'AI_SCAN', 2), 'the daily AI limit is enforced');
SELECT pg_temp.ok(NOT public.claim_ai_scan(:'a', '00000000-0000-0000-0000-0000000000ee', gen_random_uuid()), 'non-members cannot spend a restaurant''s AI budget');
RESET ROLE;

-- ── Storage ─────────────────────────────────────────────────────────────────
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a2'); SET ROLE authenticated;
INSERT INTO storage.objects(bucket_id, name) VALUES ('label-photos', :'a' || '/00000000-0000-0000-0000-0000000000a2/label.jpg');
SELECT pg_temp.fails(format($$INSERT INTO storage.objects(bucket_id, name) VALUES ('label-photos', '%s/00000000-0000-0000-0000-0000000000a2/x.jpg')$$, :'b'), 'row-level security', 'staff cannot upload into another restaurant');
SELECT pg_temp.fails(format($$INSERT INTO storage.objects(bucket_id, name) VALUES ('label-photos', '%s/00000000-0000-0000-0000-0000000000a1/x.jpg')$$, :'a'), 'row-level security', 'staff cannot upload into a teammate''s folder');
SELECT pg_temp.fails($$INSERT INTO storage.objects(bucket_id, name) VALUES ('label-photos', 'not-a-uuid/x/y.jpg')$$, 'row-level security', 'malformed paths are refused');
RESET ROLE;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000b1'); SET ROLE authenticated;
SELECT pg_temp.ok((SELECT count(*) FROM storage.objects) = 0, 'other restaurants cannot see label photos');
RESET ROLE;

-- ── Demo sandbox ────────────────────────────────────────────────────────────
SET ROLE service_role;
SELECT pg_temp.ok(public.setup_demo_user('00000000-0000-0000-0000-0000000000d0') = 4, 'the demo user joins all four demo restaurants');
RESET ROLE;
SELECT id AS demo FROM public.restaurants WHERE slug = 'mesa-street-kitchen' \gset
SELECT id AS demo_teriyaki FROM public.ingredients WHERE restaurant_id = :'demo' AND name = 'House Teriyaki Glaze' \gset
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000d0'); SET ROLE authenticated;
SELECT pg_temp.ok((SELECT count(*) FROM public.restaurants WHERE NOT is_demo) = 0, 'the demo account sees no real restaurants');
SELECT pg_temp.fails(format($$SELECT public.publish_substitution('{"ingredientId":"%s","logId":"%s","source":"BARCODE","barcode":"12345678","brand":"Anything I want","ingredientText":"x","detectedAllergens":[],"mayContainAllergens":[],"checked":true}')$$, :'demo_teriyaki', gen_random_uuid()), 'demo can publish demo samples', 'the demo cannot publish its own text');
SELECT public.publish_substitution(jsonb_build_object('ingredientId', :'demo_teriyaki', 'logId', gen_random_uuid(), 'source', 'DEMO_SAMPLE',
  'demoSampleId', (SELECT id FROM public.demo_samples WHERE ingredient_name = 'House Teriyaki Glaze'), 'brand', 'IGNORED', 'ingredientText', 'IGNORED', 'checked', true)) AS demo_log \gset
SELECT pg_temp.ok((SELECT scanned_brand FROM public.substitution_logs WHERE id = :'demo_log') = 'Demo Brand B Teriyaki Glaze', 'demo samples always publish their fixed content');
SELECT pg_temp.ok((SELECT count(*) FROM public.network_alerts) = 1, 'demo alerts reach the other demo locations');
SELECT pg_temp.fails(format($$SELECT public.invite_member(%L, 'a@b.co', 'staff')$$, :'demo'), 'do not have access', 'the demo cannot invite people');
SELECT pg_temp.fails(format($$SELECT public.import_menu(%L, '{"ingredients":[],"dishes":[]}')$$, :'demo'), 'do not have access', 'the demo cannot edit the menu');
SELECT pg_temp.fails(format($$INSERT INTO storage.objects(bucket_id, name) VALUES ('label-photos', '%s/00000000-0000-0000-0000-0000000000d0/x.jpg')$$, :'demo'), 'row-level security', 'the demo cannot upload photos');
RESET ROLE;
SET ROLE service_role;
SELECT pg_temp.ok(NOT public.claim_ai_scan(:'demo', '00000000-0000-0000-0000-0000000000d0', gen_random_uuid()), 'the demo never spends AI credits');
SELECT pg_temp.ok((SELECT count(*) FROM public.product_observations WHERE restaurant_id = :'demo') = 0, 'the demo never feeds the shared library');
SELECT public.reset_demo_restaurants();
RESET ROLE;
SELECT pg_temp.ok(NOT EXISTS (SELECT 1 FROM public.ingredients WHERE restaurant_id = :'demo' AND is_substituted) AND NOT EXISTS (SELECT 1 FROM public.substitution_logs WHERE restaurant_id = :'demo'), 'the nightly reset clears the demo');
SELECT pg_temp.ok(EXISTS (SELECT 1 FROM public.substitution_logs WHERE restaurant_id = :'b'), 'the nightly reset leaves real restaurants alone');

-- ── Team management ─────────────────────────────────────────────────────────
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1'); SET ROLE authenticated;
SELECT public.remove_member(:'a', '00000000-0000-0000-0000-0000000000a3');
SELECT pg_temp.fails(format($$SELECT public.remove_member(%L, '00000000-0000-0000-0000-0000000000a1')$$, :'a'), 'Owners cannot be removed', 'owners cannot be removed');
SELECT pg_temp.ok((SELECT count(*) FROM public.restaurant_members WHERE restaurant_id = :'a') = 2, 'removing a member takes them off the team');
RESET ROLE;

-- ── Dine-in ordering ────────────────────────────────────────────────────────
SELECT id AS demo FROM public.restaurants WHERE slug = 'mesa-street-kitchen' \gset
SELECT id AS demo_bowl FROM public.menu_items WHERE restaurant_id = :'demo' AND name = 'Teriyaki Chicken Bowl' \gset
SELECT id AS demo_wings FROM public.menu_items WHERE restaurant_id = :'demo' AND name = 'Crispy Glazed Wings' \gset
SELECT id AS demo_burger FROM public.menu_items WHERE restaurant_id = :'demo' AND name = 'Sonoran Smash Burger' \gset
SELECT id AS demo_bun FROM public.ingredients WHERE restaurant_id = :'demo' AND name = 'Brioche Burger Bun' \gset
SELECT pg_temp.ok((SELECT count(*) FROM public.restaurant_tables WHERE restaurant_id = :'demo') = 12, 'the demo restaurant has 12 tables');

SET ROLE anon;
SELECT pg_temp.ok(public.table_menu('nope000000') IS NULL, 'an unknown table code shows nothing');
SELECT pg_temp.ok((public.table_menu('mesakit012')->'table'->>'label') = '12', 'a table code opens that table''s menu');
SELECT pg_temp.ok(jsonb_array_length(public.table_menu('mesakit012')->'items') = 8, 'the table menu lists every dish');
SELECT pg_temp.fails($$SELECT * FROM public.orders$$, 'permission denied', 'guests cannot read orders directly');
SELECT public.place_order('mesakit012', '11111111-1111-4111-8111-111111111111', ARRAY['Sesame'],
  jsonb_build_array(jsonb_build_object('id', :'demo_bowl', 'qty', 1), jsonb_build_object('id', :'demo_wings', 'qty', 2)), 20, 'No scallions') AS o1 \gset
SELECT pg_temp.ok((:'o1'::jsonb->>'status') = 'new' AND (:'o1'::jsonb->>'cardPayment') = 'false', 'a safe order goes straight to the kitchen, paid at the table in the demo');
SELECT pg_temp.ok((:'o1'::jsonb->>'totalCents')::int = 4350 + 352 + 870, 'prices, tax and tip are worked out from the menu');
SELECT pg_temp.fails(format($$SELECT public.place_order('mesakit012', gen_random_uuid(), ARRAY['Soybeans'], '[{"id":"%s","qty":1}]')$$, :'demo_bowl'), 'contains Soybeans', 'a dish with the guest''s allergen cannot be ordered from the phone');
SELECT pg_temp.fails(format($$SELECT public.place_order('mesakit012', gen_random_uuid(), '{}', '[{"id":"%s","qty":50}]')$$, :'demo_bowl'), 'between 1 and 20', 'quantities are limited');
SELECT pg_temp.fails($$SELECT public.place_order('mesakit012', gen_random_uuid(), '{}', '[{"id":"00000000-0000-0000-0000-000000000000","qty":1}]')$$, 'no longer on the menu', 'unknown dishes are rejected');
SELECT pg_temp.fails(format($$SELECT public.place_order('mesakit012', gen_random_uuid(), '{}', '[{"id":"%s","qty":1}]', 80)$$, :'demo_bowl'), 'between 0 and 30', 'tips are limited');
SELECT pg_temp.ok((public.guest_table_status('mesakit012', '11111111-1111-4111-8111-111111111111')->'orders'->0->>'number')::int = 101, 'the guest can see their own order');
SELECT pg_temp.ok(jsonb_array_length(public.guest_table_status('mesakit012', gen_random_uuid())->'orders') = 0, 'another phone cannot see that order');
SELECT public.call_server('mesakit012', '11111111-1111-4111-8111-111111111111', 'Allergy question') AS call1 \gset
SELECT pg_temp.ok(public.call_server('mesakit012', '11111111-1111-4111-8111-111111111111', 'Need a person') = :'call1', 'calling again updates the same request');
RESET ROLE;

-- A supplier swap makes the burger "may contain Sesame": a sesame guest's burger waits for a server.
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000d0'); SET ROLE authenticated;
SELECT public.publish_substitution(jsonb_build_object('ingredientId', :'demo_bun', 'logId', gen_random_uuid(), 'source', 'KNOWN_PRODUCT',
  'knownProductId', (SELECT id FROM public.known_products WHERE barcode = '000000100024'), 'detectedAllergens', '[]'::jsonb, 'mayContainAllergens', '[]'::jsonb, 'checked', true)) AS bun_log \gset
RESET ROLE;
UPDATE public.substitution_logs SET may_contain_allergens = ARRAY['Sesame'], detected_allergens = ARRAY['Wheat'] WHERE id = :'bun_log';
UPDATE public.ingredients SET active_allergens = ARRAY['Wheat'] WHERE id = :'demo_bun';
SET ROLE anon;
SELECT public.place_order('mesakit012', '22222222-2222-4222-8222-222222222222', ARRAY['Sesame'],
  jsonb_build_array(jsonb_build_object('id', :'demo_burger', 'qty', 1), jsonb_build_object('id', :'demo_bowl', 'qty', 1)), 0) AS o2 \gset
SELECT pg_temp.ok((:'o2'::jsonb->>'status') = 'server_check', 'a may-contain dish sends the order to a server check');
RESET ROLE;
SELECT pg_temp.ok((SELECT check_status FROM public.order_items WHERE order_id = (:'o2'::jsonb->>'orderId')::uuid AND name = 'Sonoran Smash Burger') = 'pending', 'only the may-contain dish needs the check');
SELECT pg_temp.ok((SELECT check_status FROM public.order_items WHERE order_id = (:'o2'::jsonb->>'orderId')::uuid AND name = 'Teriyaki Chicken Bowl') = 'none', 'safe dishes in the same order need no check');
SELECT pg_temp.ok((SELECT allergies FROM public.orders WHERE id = (:'o2'::jsonb->>'orderId')::uuid) = ARRAY['Sesame'], 'the order keeps the guest''s allergies for the kitchen ticket');

SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1'); SET ROLE authenticated;
SELECT pg_temp.ok((SELECT count(*) FROM public.orders WHERE restaurant_id = :'demo') = 0, 'other restaurants cannot see demo orders');
SELECT pg_temp.fails(format($$SELECT public.set_order_status(%L, 'cooking')$$, :'o1'::jsonb->>'orderId'), 'do not have access', 'other restaurants cannot change demo orders');
RESET ROLE;

SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000d0'); SET ROLE authenticated;
SELECT pg_temp.ok((SELECT count(*) FROM public.orders WHERE restaurant_id = :'demo') = 2, 'staff see their restaurant''s orders');
SELECT pg_temp.fails(format($$SELECT public.set_order_status(%L, 'ready')$$, :'o1'::jsonb->>'orderId'), 'can''t move from new to ready', 'orders move one step at a time');
SELECT public.set_order_status((:'o1'::jsonb->>'orderId')::uuid, 'cooking');
SELECT public.resolve_order_item((SELECT id FROM public.order_items WHERE order_id = (:'o2'::jsonb->>'orderId')::uuid AND name = 'Sonoran Smash Burger'), false) AS r2 \gset
SELECT pg_temp.ok((SELECT status FROM public.orders WHERE id = (:'o2'::jsonb->>'orderId')::uuid) = 'new', 'after the check the rest of the order goes to the kitchen');
SELECT pg_temp.ok((SELECT total_cents FROM public.orders WHERE id = (:'o2'::jsonb->>'orderId')::uuid) = 1550 + 126, 'a removed dish comes off an unpaid bill');
SELECT pg_temp.fails(format($$SELECT public.resolve_order_item(%L, true)$$, (SELECT id FROM public.order_items WHERE order_id = (:'o2'::jsonb->>'orderId')::uuid AND name = 'Sonoran Smash Burger')), 'already checked', 'a dish is checked once');
SELECT public.update_table_request(:'call1', 'on_the_way');
SELECT pg_temp.ok((SELECT status FROM public.table_requests WHERE id = :'call1') = 'on_the_way', 'staff can answer a call');
SELECT pg_temp.fails(format($$SELECT public.save_table(%L, NULL, '13')$$, :'demo'), 'do not have access', 'the demo cannot add tables');
RESET ROLE;

-- Managers set up tables and ordering; codes rotate.
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1'); SET ROLE authenticated;
SELECT public.save_table(:'a', NULL, 'Patio 1') AS t1 \gset
SELECT code AS t1_code FROM public.restaurant_tables WHERE id = :'t1' \gset
SELECT pg_temp.fails(format($$SELECT public.save_table(%L, NULL, 'Patio 1')$$, :'a'), 'already exists', 'table names are unique');
RESET ROLE;
SET ROLE anon;
SELECT pg_temp.fails(format($$SELECT public.place_order(%L, gen_random_uuid(), '{}', '[{"id":"00000000-0000-0000-0000-000000000000","qty":1}]')$$, :'t1_code'), 'not taking orders', 'ordering is off until the manager turns it on');
RESET ROLE;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1'); SET ROLE authenticated;
SELECT public.update_ordering_settings(:'a', true, 0.08, 'Mexican', true);
SELECT public.new_code_for_table(:'a', :'t1') AS t1_new \gset
RESET ROLE;
SET ROLE anon;
SELECT pg_temp.ok(public.table_menu(:'t1_code') IS NULL AND public.table_menu(:'t1_new') IS NOT NULL, 'a new QR code retires the old one');
SELECT pg_temp.ok((SELECT count(*) FROM public.public_restaurants('Tempe') WHERE slug = 'taqueria-alpha') = 1, 'listed restaurants appear in the directory');
SELECT pg_temp.ok((SELECT count(*) FROM public.public_restaurants('') WHERE slug = 'bistro-bravo') = 0, 'unlisted restaurants stay out of the directory');
SELECT pg_temp.fails($$SELECT public.save_my_allergies(ARRAY['Milk'])$$, 'permission denied', 'guests need an account to save a profile');
RESET ROLE;

-- Diner profiles and card payments.
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000ee'); SET ROLE authenticated;
SELECT public.save_my_allergies(ARRAY['Sesame', 'Milk']);
SELECT pg_temp.ok((SELECT allergies FROM public.diner_profiles) = ARRAY['Milk','Sesame'], 'a diner saves and reads their own allergies');
RESET ROLE;
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1'); SET ROLE authenticated;
SELECT pg_temp.ok((SELECT count(*) FROM public.diner_profiles) = 0, 'nobody else can read a diner''s allergies');
RESET ROLE;
SET ROLE service_role;
SELECT public.set_stripe_account(:'a', 'acct_123TEST', true);
RESET ROLE;
SELECT id AS a_quesadilla FROM public.menu_items WHERE restaurant_id = :'a' AND name = 'Quesadilla' \gset
SELECT id AS a_taco FROM public.menu_items WHERE restaurant_id = :'a' AND name = 'Carne Asada Taco' \gset
SET ROLE anon;
SELECT public.place_order(:'t1_new', '33333333-3333-4333-8333-333333333333', '{}', jsonb_build_array(jsonb_build_object('id', :'a_quesadilla', 'qty', 1)), 0) AS o3 \gset
RESET ROLE;
SELECT pg_temp.ok((:'o3'::jsonb->>'status') = 'awaiting_payment', 'with card payments on, an order waits for payment before the kitchen sees it');
SET ROLE service_role;
SELECT public.attach_checkout_session((:'o3'::jsonb->>'orderId')::uuid, 'cs_test_1');
SELECT pg_temp.fails($$SELECT public.mark_order_paid('cs_test_1', 'pi_1', 1)$$, 'does not match', 'a wrong paid amount is rejected');
SELECT public.mark_order_paid('cs_test_1', 'pi_1', 972);
SELECT public.mark_order_paid('cs_test_1', 'pi_1', 972);
SELECT pg_temp.ok((SELECT status || '/' || payment_status FROM public.orders WHERE id = (:'o3'::jsonb->>'orderId')::uuid) = 'new/paid', 'a paid order reaches the kitchen once');
RESET ROLE;
-- A paid order whose may-contain dish is removed leaves exactly the difference to refund.
UPDATE public.ingredients SET active_allergens = ARRAY['Milk'] WHERE restaurant_id = :'a' AND name = 'Crema';
INSERT INTO public.substitution_logs(restaurant_id, ingredient_id, scanned_brand, detected_allergens, may_contain_allergens, source, status)
SELECT :'a', id, 'Crema B', ARRAY['Milk'], ARRAY['Sesame'], 'BARCODE', 'ACTIVE' FROM public.ingredients WHERE restaurant_id = :'a' AND name = 'Crema';
UPDATE public.ingredients SET is_substituted = true WHERE restaurant_id = :'a' AND name = 'Crema';
SELECT id AS a_quesadilla FROM public.menu_items WHERE restaurant_id = :'a' AND name = 'Quesadilla' \gset
SELECT id AS a_taco FROM public.menu_items WHERE restaurant_id = :'a' AND name = 'Carne Asada Taco' \gset
SET ROLE anon;
SELECT public.place_order(:'t1_new', '44444444-4444-4444-8444-444444444444', ARRAY['Sesame'], jsonb_build_array(
  jsonb_build_object('id', :'a_quesadilla', 'qty', 1), jsonb_build_object('id', :'a_taco', 'qty', 2)), 18) AS o4 \gset
RESET ROLE;
SET ROLE service_role;
SELECT public.attach_checkout_session((:'o4'::jsonb->>'orderId')::uuid, 'cs_test_2');
SELECT public.mark_order_paid('cs_test_2', 'pi_2', (:'o4'::jsonb->>'totalCents')::int);
RESET ROLE;
SELECT pg_temp.ok((SELECT status FROM public.orders WHERE id = (:'o4'::jsonb->>'orderId')::uuid) = 'server_check', 'a paid order with a may-contain dish goes to a server check');
SELECT pg_temp.act_as('00000000-0000-0000-0000-0000000000a1'); SET ROLE authenticated;
SELECT public.resolve_order_item((SELECT id FROM public.order_items WHERE order_id = (:'o4'::jsonb->>'orderId')::uuid AND name = 'Quesadilla'), false) AS r4 \gset
RESET ROLE;
-- Charged 1800 + 144 tax + 324 tip = 2268; without the quesadilla 900 + 72 + 162 = 1134.
SELECT pg_temp.ok((:'r4'::jsonb->>'refundCents')::int = 2268 - 1134, 'removing a paid dish refunds the exact difference');
SELECT pg_temp.ok((SELECT refund_state FROM public.order_items WHERE order_id = (:'o4'::jsonb->>'orderId')::uuid AND name = 'Quesadilla') = 'due', 'the refund is queued for the card');
SET ROLE service_role;
UPDATE public.orders SET created_at = now() - interval '2 hours', status = 'awaiting_payment', payment_status = 'unpaid' WHERE id = (:'o1'::jsonb->>'orderId')::uuid;
SELECT pg_temp.ok(public.expire_unpaid_orders() = 1, 'unpaid orders expire after an hour');
SELECT public.reset_demo_restaurants();
RESET ROLE;
SELECT pg_temp.ok(NOT EXISTS (SELECT 1 FROM public.orders WHERE restaurant_id = :'demo') AND NOT EXISTS (SELECT 1 FROM public.table_requests WHERE restaurant_id = :'demo'), 'the nightly reset clears demo orders');
SELECT pg_temp.ok(EXISTS (SELECT 1 FROM public.orders WHERE restaurant_id = :'a'), 'the nightly reset leaves real orders alone');
