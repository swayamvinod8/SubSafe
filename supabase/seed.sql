-- Demo sandbox: four fictional Mesa Street Kitchen locations on one delivery route.
-- Safe to run more than once. Real restaurants are created by owners through the app.
DO $$
DECLARE loc record; rid uuid;
BEGIN
  FOR loc IN SELECT * FROM (VALUES
    ('mesa-street-kitchen', 'Mesa Street Kitchen', 'Tempe, AZ'),
    ('mesa-street-scottsdale', 'Mesa Street Kitchen – Scottsdale', 'Scottsdale, AZ'),
    ('mesa-street-phoenix', 'Mesa Street Kitchen – Downtown Phoenix', 'Phoenix, AZ'),
    ('mesa-street-chandler', 'Mesa Street Kitchen – Chandler', 'Chandler, AZ')
  ) AS v(slug, name, city) LOOP
    INSERT INTO public.restaurants(slug, name, city, distributor_route, is_demo)
    VALUES (loc.slug, loc.name, loc.city, 'Sysco Phoenix (demo)', true)
    ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, city = EXCLUDED.city
    RETURNING id INTO rid;

    INSERT INTO public.ingredients(restaurant_id, name, category, default_brand, default_allergens, active_brand, active_allergens) VALUES
      (rid, 'House Teriyaki Glaze', 'Sauces', 'Mesa Original Teriyaki', ARRAY['Soybeans'], 'Mesa Original Teriyaki', ARRAY['Soybeans']),
      (rid, 'Brioche Burger Bun', 'Bakery', 'Mesa Dairy Free Bun', ARRAY['Wheat'], 'Mesa Dairy Free Bun', ARRAY['Wheat']),
      (rid, 'Neutral Frying Oil', 'Oils', 'Mesa Canola Oil', '{}', 'Mesa Canola Oil', '{}'),
      (rid, 'Crispy Coating Mix', 'Dry goods', 'Mesa Rice Flour Coating', '{}', 'Mesa Rice Flour Coating', '{}'),
      (rid, 'House Vinaigrette', 'Dressings', 'Mesa Citrus Dressing', '{}', 'Mesa Citrus Dressing', '{}'),
      (rid, 'Stir Fry Finishing Sauce', 'Sauces', 'Mesa Garlic Ginger Sauce', ARRAY['Soybeans'], 'Mesa Garlic Ginger Sauce', ARRAY['Soybeans'])
    ON CONFLICT (restaurant_id, name) DO NOTHING;

    INSERT INTO public.menu_items(restaurant_id, name, category, description, price, static_allergens, sort_order) VALUES
      (rid, 'Teriyaki Chicken Bowl', 'Bowls & plates', 'Glazed chicken, steamed rice, broccoli and scallions.', 15.50, '{}', 1),
      (rid, 'Street Wok Fried Rice', 'Bowls & plates', 'Wok-fried rice with egg, vegetables and garlic ginger sauce.', 13.50, ARRAY['Eggs'], 2),
      (rid, 'Sonoran Smash Burger', 'Burgers & sandwiches', 'Smashed beef patty, crisp lettuce and a toasted brioche bun.', 16.50, '{}', 1),
      (rid, 'Crispy Chicken Sandwich', 'Burgers & sandwiches', 'Golden crispy chicken, fresh slaw and a brioche bun.', 15.00, '{}', 2),
      (rid, 'Harvest Crunch Salad', 'Salads', 'Seasonal greens, crunchy vegetables and citrus vinaigrette.', 13.00, '{}', 1),
      (rid, 'Crispy Glazed Wings', 'Small plates', 'Crispy chicken wings tossed in house teriyaki glaze.', 14.00, '{}', 1),
      (rid, 'Chicken Lettuce Wraps', 'Small plates', 'Teriyaki chicken in crisp lettuce cups with garlic ginger sauce.', 12.50, '{}', 2),
      (rid, 'Crispy Calamari Bites', 'Small plates', 'Lightly coated calamari, fried until golden and crisp.', 14.50, ARRAY['Shellfish'], 3)
    ON CONFLICT (restaurant_id, name) DO NOTHING;

    INSERT INTO public.recipe_ingredients(restaurant_id, menu_item_id, ingredient_id)
    SELECT rid, m.id, i.id FROM (VALUES
      ('Teriyaki Chicken Bowl','House Teriyaki Glaze'),('Teriyaki Chicken Bowl','Stir Fry Finishing Sauce'),
      ('Crispy Glazed Wings','House Teriyaki Glaze'),('Crispy Glazed Wings','Neutral Frying Oil'),('Crispy Glazed Wings','Crispy Coating Mix'),
      ('Sonoran Smash Burger','Brioche Burger Bun'),('Sonoran Smash Burger','Neutral Frying Oil'),
      ('Crispy Chicken Sandwich','Brioche Burger Bun'),('Crispy Chicken Sandwich','Neutral Frying Oil'),('Crispy Chicken Sandwich','Crispy Coating Mix'),
      ('Street Wok Fried Rice','House Teriyaki Glaze'),('Street Wok Fried Rice','Stir Fry Finishing Sauce'),('Street Wok Fried Rice','Neutral Frying Oil'),
      ('Chicken Lettuce Wraps','House Teriyaki Glaze'),('Chicken Lettuce Wraps','Stir Fry Finishing Sauce'),
      ('Harvest Crunch Salad','House Vinaigrette'),('Crispy Calamari Bites','Neutral Frying Oil'),('Crispy Calamari Bites','Crispy Coating Mix')
    ) links(dish, ingredient)
    JOIN public.menu_items m ON m.restaurant_id = rid AND m.name = links.dish
    JOIN public.ingredients i ON i.restaurant_id = rid AND i.name = links.ingredient
    ON CONFLICT DO NOTHING;
  END LOOP;
END $$;

INSERT INTO public.demo_samples(label, ingredient_name, brand, ingredient_text, detected_allergens, may_contain_allergens) VALUES
  ('Teriyaki that adds Sesame', 'House Teriyaki Glaze', 'Demo Brand B Teriyaki Glaze', 'Water, soy sauce (soybeans, wheat-free), sugar, rice vinegar, toasted sesame oil, garlic.', ARRAY['Sesame','Soybeans'], '{}'),
  ('Bun that adds Milk and Sesame', 'Brioche Burger Bun', 'Demo Brand B Brioche Bun', 'Enriched wheat flour, milk, butter (milk), sugar, yeast, sesame seeds.', ARRAY['Milk','Sesame','Wheat'], '{}')
ON CONFLICT (label) DO NOTHING;

-- Fictional barcodes (000000…) so the demo can try barcode matching without a real product.
INSERT INTO public.known_products(barcode, brand, product, normalized_key, ingredient_text, detected_allergens, may_contain_allergens, confirmed_kitchens) VALUES
  ('000000100017', 'Demo Brand B', 'Teriyaki Glaze', 'demo brand b teriyaki glaze', 'Water, soy sauce, sugar, rice vinegar, toasted sesame oil, garlic.', ARRAY['Sesame','Soybeans'], '{}', 3),
  ('000000100024', 'Demo Brand B', 'Brioche Bun', 'demo brand b brioche bun', 'Enriched wheat flour, milk, butter, sugar, yeast, sesame seeds.', ARRAY['Milk','Sesame','Wheat'], '{}', 2),
  ('000000100031', 'Demo Brand B', 'Canola Oil', 'demo brand b canola oil', 'Canola oil.', '{}', '{}', 4)
ON CONFLICT (barcode) DO NOTHING;

-- Dine-in: demo restaurants take orders from the table (guests "pay at the table"; the demo never
-- charges a card) and show up in the homepage directory. Fixed QR codes so the demo links never change.
UPDATE public.restaurants SET ordering_enabled = true, tax_rate = 0.081, cuisine = 'American & Asian', listed = true WHERE is_demo;
INSERT INTO public.restaurant_tables(restaurant_id, label, code)
SELECT r.id, n::text, v.prefix || lpad(n::text, 3, '0')
FROM (VALUES ('mesa-street-kitchen', 'mesakit', 12), ('mesa-street-scottsdale', 'mesasco', 4), ('mesa-street-phoenix', 'mesaphx', 4), ('mesa-street-chandler', 'mesacha', 4)) AS v(slug, prefix, tables)
JOIN public.restaurants r ON r.slug = v.slug
CROSS JOIN LATERAL generate_series(1, v.tables) AS n
ON CONFLICT DO NOTHING;
