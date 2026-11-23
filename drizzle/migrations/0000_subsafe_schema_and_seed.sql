CREATE TABLE public.ingredients (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, category text NOT NULL, default_brand text NOT NULL, default_allergens text[] NOT NULL DEFAULT '{}', active_brand text NOT NULL, active_allergens text[] NOT NULL DEFAULT '{}', is_substituted boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now(), CHECK(default_allergens <@ ARRAY['Milk','Eggs','Fish','Shellfish','Tree Nuts','Peanuts','Wheat','Soybeans','Sesame']::text[]), CHECK(active_allergens <@ ARRAY['Milk','Eggs','Fish','Shellfish','Tree Nuts','Peanuts','Wheat','Soybeans','Sesame']::text[]));
GRANT SELECT, UPDATE ON public.ingredients TO authenticated; GRANT ALL ON public.ingredients TO service_role;
ALTER TABLE public.ingredients ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON public.ingredients FOR SELECT TO authenticated USING (true);
CREATE TABLE public.menu_items (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, category text NOT NULL, description text NOT NULL, price numeric(10,2), static_allergens text[] NOT NULL DEFAULT '{}', CHECK(static_allergens <@ ARRAY['Milk','Eggs','Fish','Shellfish','Tree Nuts','Peanuts','Wheat','Soybeans','Sesame']::text[]));
GRANT SELECT ON public.menu_items TO authenticated; GRANT ALL ON public.menu_items TO service_role;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON public.menu_items FOR SELECT TO authenticated USING(true);
CREATE TABLE public.recipe_ingredients (menu_item_id uuid NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE, ingredient_id uuid NOT NULL REFERENCES public.ingredients(id), PRIMARY KEY(menu_item_id, ingredient_id));
GRANT SELECT ON public.recipe_ingredients TO authenticated; GRANT ALL ON public.recipe_ingredients TO service_role;
ALTER TABLE public.recipe_ingredients ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON public.recipe_ingredients FOR SELECT TO authenticated USING(true);
CREATE INDEX recipe_ingredient_idx ON public.recipe_ingredients(ingredient_id);
CREATE TABLE public.substitution_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ingredient_id uuid NOT NULL REFERENCES public.ingredients(id), scanned_brand text NOT NULL, extracted_ingredients text, detected_allergens text[] NOT NULL DEFAULT '{}', may_contain_allergens text[] NOT NULL DEFAULT '{}', newly_added_allergens text[] NOT NULL DEFAULT '{}', affected_menu_items text[] NOT NULL DEFAULT '{}', photo_url text, source text NOT NULL CHECK(source IN ('PHOTO','DEMO_SAMPLE')), status text NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','REVERTED')), created_at timestamptz NOT NULL DEFAULT now(), reverted_at timestamptz, CHECK(detected_allergens <@ ARRAY['Milk','Eggs','Fish','Shellfish','Tree Nuts','Peanuts','Wheat','Soybeans','Sesame']::text[]), CHECK(may_contain_allergens <@ ARRAY['Milk','Eggs','Fish','Shellfish','Tree Nuts','Peanuts','Wheat','Soybeans','Sesame']::text[]), CHECK(newly_added_allergens <@ ARRAY['Milk','Eggs','Fish','Shellfish','Tree Nuts','Peanuts','Wheat','Soybeans','Sesame']::text[]));
GRANT SELECT, INSERT, UPDATE ON public.substitution_logs TO authenticated; GRANT ALL ON public.substitution_logs TO service_role;
ALTER TABLE public.substitution_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON public.substitution_logs FOR SELECT TO authenticated USING(true);
CREATE INDEX logs_ingredient_idx ON public.substitution_logs(ingredient_id);
CREATE OR REPLACE FUNCTION public.guest_menu() RETURNS TABLE(id uuid,name text,category text,description text,price numeric,current_allergens text[],has_substitution boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
SELECT m.id,m.name,m.category,m.description,m.price,
ARRAY(SELECT DISTINCT a FROM (SELECT unnest(m.static_allergens) a UNION ALL SELECT unnest(i.active_allergens) FROM public.recipe_ingredients r JOIN public.ingredients i ON i.id=r.ingredient_id WHERE r.menu_item_id=m.id) allergens ORDER BY a),
EXISTS(SELECT 1 FROM public.recipe_ingredients r JOIN public.ingredients i ON i.id=r.ingredient_id WHERE r.menu_item_id=m.id AND i.is_substituted)
FROM public.menu_items m ORDER BY m.category,m.name;
$$;
REVOKE ALL ON FUNCTION public.guest_menu() FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.guest_menu() TO anon,authenticated,service_role;
INSERT INTO public.ingredients(name,category,default_brand,default_allergens,active_brand,active_allergens) VALUES
('House Teriyaki Glaze','Sauces','Mesa Original Teriyaki',ARRAY['Soybeans'],'Mesa Original Teriyaki',ARRAY['Soybeans']),
('Brioche Burger Bun','Bakery','Mesa Dairy Free Bun',ARRAY['Wheat'],'Mesa Dairy Free Bun',ARRAY['Wheat']),
('Neutral Frying Oil','Oils','Mesa Canola Oil','{}','Mesa Canola Oil','{}'),
('Crispy Coating Mix','Dry goods','Mesa Rice Flour Coating','{}','Mesa Rice Flour Coating','{}'),
('House Vinaigrette','Dressings','Mesa Citrus Dressing','{}','Mesa Citrus Dressing','{}'),
('Stir Fry Finishing Sauce','Sauces','Mesa Garlic Ginger Sauce',ARRAY['Soybeans'],'Mesa Garlic Ginger Sauce',ARRAY['Soybeans']) ON CONFLICT(name) DO NOTHING;
INSERT INTO public.menu_items(name,category,description,price,static_allergens) VALUES
('Teriyaki Chicken Bowl','Bowls & plates','Glazed chicken, steamed rice, broccoli and scallions.',15.50,'{}'),
('Crispy Glazed Wings','Small plates','Crispy chicken wings tossed in house teriyaki glaze.',14.00,'{}'),
('Sonoran Smash Burger','Burgers & sandwiches','Smashed beef patty, crisp lettuce and a toasted brioche bun.',16.50,'{}'),
('Crispy Chicken Sandwich','Burgers & sandwiches','Golden crispy chicken, fresh slaw and a brioche bun.',15.00,'{}'),
('Street Wok Fried Rice','Bowls & plates','Wok-fried rice with egg, vegetables and garlic ginger sauce.',13.50,ARRAY['Eggs']),
('Chicken Lettuce Wraps','Small plates','Teriyaki chicken in crisp lettuce cups with garlic ginger sauce.',12.50,'{}'),
('Harvest Crunch Salad','Salads','Seasonal greens, crunchy vegetables and citrus vinaigrette.',13.00,'{}'),
('Crispy Calamari Bites','Small plates','Lightly coated calamari, fried until golden and crisp.',14.50,ARRAY['Shellfish']) ON CONFLICT(name) DO NOTHING;
INSERT INTO public.recipe_ingredients(menu_item_id,ingredient_id) SELECT m.id,i.id FROM (VALUES
('Teriyaki Chicken Bowl','House Teriyaki Glaze'),('Teriyaki Chicken Bowl','Stir Fry Finishing Sauce'),
('Crispy Glazed Wings','House Teriyaki Glaze'),('Crispy Glazed Wings','Neutral Frying Oil'),('Crispy Glazed Wings','Crispy Coating Mix'),
('Sonoran Smash Burger','Brioche Burger Bun'),('Sonoran Smash Burger','Neutral Frying Oil'),
('Crispy Chicken Sandwich','Brioche Burger Bun'),('Crispy Chicken Sandwich','Neutral Frying Oil'),('Crispy Chicken Sandwich','Crispy Coating Mix'),
('Street Wok Fried Rice','House Teriyaki Glaze'),('Street Wok Fried Rice','Stir Fry Finishing Sauce'),('Street Wok Fried Rice','Neutral Frying Oil'),
('Chicken Lettuce Wraps','House Teriyaki Glaze'),('Chicken Lettuce Wraps','Stir Fry Finishing Sauce'),
('Harvest Crunch Salad','House Vinaigrette'),('Crispy Calamari Bites','Neutral Frying Oil'),('Crispy Calamari Bites','Crispy Coating Mix')) links(menu_name,ingredient_name) JOIN public.menu_items m ON m.name=links.menu_name JOIN public.ingredients i ON i.name=links.ingredient_name ON CONFLICT DO NOTHING;