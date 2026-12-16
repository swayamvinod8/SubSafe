-- SubSafe schema for a fresh Supabase project.
-- Every restaurant's records carry restaurant_id. Staff read their own restaurant through
-- row-level security; every write goes through a SECURITY DEFINER function that checks the
-- caller's role in that restaurant. Nothing here trusts user metadata.

-- ─── Helpers ────────────────────────────────────────────────────────────────
CREATE FUNCTION public.allergen_list() RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT ARRAY['Milk','Eggs','Fish','Shellfish','Tree Nuts','Peanuts','Wheat','Soybeans','Sesame']::text[]
$$;
CREATE FUNCTION public.is_allergen_list(a text[]) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT a IS NOT NULL AND a <@ public.allergen_list() AND array_position(a, NULL) IS NULL
$$;
CREATE FUNCTION public.sorted_allergens(a text[]) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(array_agg(x ORDER BY x), '{}'::text[]) FROM (SELECT DISTINCT unnest(a) x) s
$$;
CREATE FUNCTION public.jsonb_text_array(j jsonb) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(j) = 'array' THEN ARRAY(SELECT jsonb_array_elements_text(j)) ELSE '{}'::text[] END
$$;

-- ─── Restaurants and membership ─────────────────────────────────────────────
CREATE TABLE public.restaurants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$'),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  city text NOT NULL DEFAULT '' CHECK (length(city) <= 80),
  distributor_route text NOT NULL DEFAULT '' CHECK (length(distributor_route) <= 80),
  timezone text NOT NULL DEFAULT 'America/Phoenix' CHECK (length(timezone) <= 60),
  is_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.restaurants IS 'is_demo restaurants are a public sandbox: reset nightly, no AI photo reading, never feed the shared product library.';

CREATE TABLE public.restaurant_members (
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','manager','staff','demo')),
  email text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (restaurant_id, user_id)
);
CREATE INDEX restaurant_members_user_idx ON public.restaurant_members(user_id);

CREATE TABLE public.restaurant_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (email = lower(btrim(email)) AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length(email) <= 254),
  role text NOT NULL CHECK (role IN ('manager','staff')),
  invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  UNIQUE (restaurant_id, email)
);

-- The caller's role in a restaurant, or NULL. Anonymous sessions never get a role.
CREATE FUNCTION public.member_role(p_restaurant_id uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT m.role FROM public.restaurant_members m
  WHERE m.restaurant_id = p_restaurant_id AND m.user_id = auth.uid()
    AND NOT coalesce((auth.jwt()->>'is_anonymous')::boolean, false)
$$;
CREATE FUNCTION public.is_member(p_restaurant_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.member_role(p_restaurant_id) IS NOT NULL
$$;
CREATE FUNCTION public.can_manage(p_restaurant_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(public.member_role(p_restaurant_id) IN ('owner','manager'), false)
$$;
CREATE FUNCTION public.has_any_membership() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.restaurant_members WHERE user_id = auth.uid())
    AND NOT coalesce((auth.jwt()->>'is_anonymous')::boolean, false)
$$;
CREATE FUNCTION public.require_role(p_restaurant_id uuid, p_roles text[]) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r text;
BEGIN
  r := public.member_role(p_restaurant_id);
  IF r IS NULL OR NOT r = ANY(p_roles) THEN RAISE EXCEPTION 'You do not have access to do this for this restaurant' USING ERRCODE = '42501'; END IF;
  RETURN r;
END $$;
CREATE FUNCTION public.try_uuid(p text) RETURNS uuid LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN RETURN p::uuid; EXCEPTION WHEN others THEN RETURN NULL; END $$;
-- Members see their restaurants, plus restaurants on the same delivery route (name and city only matter there).
CREATE FUNCTION public.can_see_restaurant(p_restaurant_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_member(p_restaurant_id) OR EXISTS (
    SELECT 1 FROM public.restaurant_members m JOIN public.restaurants mine ON mine.id = m.restaurant_id JOIN public.restaurants target ON target.id = p_restaurant_id
    WHERE m.user_id = auth.uid() AND mine.distributor_route <> '' AND mine.distributor_route = target.distributor_route AND mine.is_demo = target.is_demo
      AND NOT coalesce((auth.jwt()->>'is_anonymous')::boolean, false))
$$;
CREATE FUNCTION public.restaurant_today(p_restaurant_id uuid) RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (now() AT TIME ZONE coalesce((SELECT timezone FROM public.restaurants WHERE id = p_restaurant_id), 'UTC'))::date
$$;

-- ─── Menu and ingredients ───────────────────────────────────────────────────
CREATE TABLE public.ingredients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  category text NOT NULL DEFAULT 'Other' CHECK (length(category) <= 60),
  default_brand text NOT NULL CHECK (length(btrim(default_brand)) BETWEEN 1 AND 200),
  default_allergens text[] NOT NULL DEFAULT '{}' CHECK (public.is_allergen_list(default_allergens)),
  default_barcode text CHECK (default_barcode ~ '^[0-9]{8,14}$'),
  active_brand text NOT NULL,
  active_allergens text[] NOT NULL DEFAULT '{}' CHECK (public.is_allergen_list(active_allergens)),
  is_substituted boolean NOT NULL DEFAULT false,
  allergens_unverified boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, name),
  UNIQUE (restaurant_id, id)
);
COMMENT ON COLUMN public.ingredients.allergens_unverified IS 'Set by menu import when nobody has confirmed the standard brand''s allergens yet.';

CREATE TABLE public.menu_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  category text NOT NULL DEFAULT 'Menu' CHECK (length(category) <= 60),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 500),
  price numeric(10,2) CHECK (price IS NULL OR price >= 0),
  static_allergens text[] NOT NULL DEFAULT '{}' CHECK (public.is_allergen_list(static_allergens)),
  sort_order int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, name),
  UNIQUE (restaurant_id, id)
);

CREATE TABLE public.recipe_ingredients (
  restaurant_id uuid NOT NULL,
  menu_item_id uuid NOT NULL,
  ingredient_id uuid NOT NULL,
  PRIMARY KEY (menu_item_id, ingredient_id),
  FOREIGN KEY (restaurant_id, menu_item_id) REFERENCES public.menu_items(restaurant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (restaurant_id, ingredient_id) REFERENCES public.ingredients(restaurant_id, id) ON DELETE CASCADE
);
CREATE INDEX recipe_ingredient_idx ON public.recipe_ingredients(ingredient_id);
CREATE INDEX recipe_restaurant_idx ON public.recipe_ingredients(restaurant_id);

-- ─── Shared product library (across restaurants) ────────────────────────────
-- Only staff-confirmed swaps from real (non-demo) restaurants update it. Raw AI readings never do.
CREATE TABLE public.known_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  barcode text UNIQUE CHECK (barcode ~ '^[0-9]{8,14}$'),
  brand text NOT NULL CHECK (length(btrim(brand)) BETWEEN 1 AND 200),
  product text NOT NULL DEFAULT '' CHECK (length(product) <= 200),
  normalized_key text NOT NULL,
  ingredient_text text NOT NULL CHECK (length(ingredient_text) <= 12000),
  detected_allergens text[] NOT NULL DEFAULT '{}' CHECK (public.is_allergen_list(detected_allergens)),
  may_contain_allergens text[] NOT NULL DEFAULT '{}' CHECK (public.is_allergen_list(may_contain_allergens)),
  confirmed_kitchens int NOT NULL DEFAULT 1 CHECK (confirmed_kitchens >= 1),
  previous_detected_allergens text[] CHECK (previous_detected_allergens IS NULL OR public.is_allergen_list(previous_detected_allergens)),
  label_changed_at timestamptz,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_confirmed_at timestamptz NOT NULL DEFAULT now(),
  CHECK (normalized_key = lower(btrim(brand || ' ' || product)))
);
CREATE UNIQUE INDEX known_products_name_without_barcode ON public.known_products(normalized_key) WHERE barcode IS NULL;
CREATE INDEX known_products_key_idx ON public.known_products(normalized_key);

CREATE TABLE public.product_observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.known_products(id) ON DELETE CASCADE,
  restaurant_id uuid REFERENCES public.restaurants(id) ON DELETE SET NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  detected_allergens text[] NOT NULL,
  may_contain_allergens text[] NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX product_observations_product_idx ON public.product_observations(product_id, created_at DESC);
CREATE INDEX product_observations_restaurant_idx ON public.product_observations(restaurant_id, created_at DESC);

-- AI_SCAN rows also cap photo-reading cost per restaurant per day.
CREATE TABLE public.scan_events (
  id uuid PRIMARY KEY,
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('AI_SCAN','MENU_SCAN','INSTANT_MATCH','BARCODE_MATCH')),
  product_id uuid REFERENCES public.known_products(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX scan_events_restaurant_idx ON public.scan_events(restaurant_id, created_at DESC);

-- ─── Substitutions ──────────────────────────────────────────────────────────
CREATE TABLE public.substitution_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  ingredient_id uuid NOT NULL,
  scanned_brand text NOT NULL,
  barcode text CHECK (barcode ~ '^[0-9]{8,14}$'),
  known_product_id uuid REFERENCES public.known_products(id) ON DELETE SET NULL,
  extracted_ingredients text,
  detected_allergens text[] NOT NULL DEFAULT '{}' CHECK (public.is_allergen_list(detected_allergens)),
  may_contain_allergens text[] NOT NULL DEFAULT '{}' CHECK (public.is_allergen_list(may_contain_allergens)),
  newly_added_allergens text[] NOT NULL DEFAULT '{}' CHECK (public.is_allergen_list(newly_added_allergens)),
  affected_menu_items text[] NOT NULL DEFAULT '{}',
  photo_url text,
  source text NOT NULL CHECK (source IN ('PHOTO','BARCODE','KNOWN_PRODUCT','DEMO_SAMPLE')),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ENDED')),
  ended_reason text CHECK (ended_reason IN ('REVERTED','RAN_OUT','AUTO_EXPIRED')),
  published_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  expected_end_date date,
  last_confirmed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  FOREIGN KEY (restaurant_id, ingredient_id) REFERENCES public.ingredients(restaurant_id, id) ON DELETE CASCADE,
  CHECK ((status = 'ACTIVE') = (ended_at IS NULL AND ended_reason IS NULL))
);
COMMENT ON COLUMN public.substitution_logs.photo_url IS 'Private label-photos object path, never a public or signed URL.';
CREATE UNIQUE INDEX one_active_substitution_per_ingredient ON public.substitution_logs(ingredient_id) WHERE status = 'ACTIVE';
CREATE INDEX substitution_logs_restaurant_idx ON public.substitution_logs(restaurant_id, created_at DESC);

-- Fixed demo samples: the only free-text a demo account can publish.
CREATE TABLE public.demo_samples (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL UNIQUE,
  ingredient_name text NOT NULL,
  brand text NOT NULL,
  ingredient_text text NOT NULL,
  detected_allergens text[] NOT NULL CHECK (public.is_allergen_list(detected_allergens)),
  may_contain_allergens text[] NOT NULL DEFAULT '{}' CHECK (public.is_allergen_list(may_contain_allergens))
);

-- ─── Chain network alerts ───────────────────────────────────────────────────
CREATE TABLE public.network_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  substitution_log_id uuid NOT NULL UNIQUE REFERENCES public.substitution_logs(id) ON DELETE CASCADE,
  distributor_route text NOT NULL,
  product_name text NOT NULL,
  barcode text,
  base_ingredient text NOT NULL,
  new_allergens text[] NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE INDEX network_alerts_route_idx ON public.network_alerts(distributor_route, created_at DESC);
CREATE TABLE public.network_alert_acks (
  alert_id uuid NOT NULL REFERENCES public.network_alerts(id) ON DELETE CASCADE,
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  acknowledged_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (alert_id, restaurant_id)
);

CREATE FUNCTION public.can_see_alert(p_alert public.network_alerts) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_member(p_alert.from_restaurant_id) OR EXISTS (
    SELECT 1 FROM public.restaurant_members m JOIN public.restaurants r ON r.id = m.restaurant_id
    WHERE m.user_id = auth.uid() AND r.distributor_route = p_alert.distributor_route AND r.id <> p_alert.from_restaurant_id
      AND r.is_demo = (SELECT is_demo FROM public.restaurants WHERE id = p_alert.from_restaurant_id)
      AND NOT coalesce((auth.jwt()->>'is_anonymous')::boolean, false))
$$;

-- ─── Row-level security: reads only ─────────────────────────────────────────
ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurant_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.known_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scan_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.substitution_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.demo_samples ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.network_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.network_alert_acks ENABLE ROW LEVEL SECURITY;

CREATE POLICY member_read ON public.restaurants FOR SELECT TO authenticated USING (public.can_see_restaurant(id));
CREATE POLICY member_read ON public.restaurant_members FOR SELECT TO authenticated USING ((SELECT public.is_member(restaurant_id)));
CREATE POLICY manager_read ON public.restaurant_invites FOR SELECT TO authenticated USING ((SELECT public.can_manage(restaurant_id)));
CREATE POLICY member_read ON public.ingredients FOR SELECT TO authenticated USING ((SELECT public.is_member(restaurant_id)));
CREATE POLICY member_read ON public.menu_items FOR SELECT TO authenticated USING ((SELECT public.is_member(restaurant_id)));
CREATE POLICY member_read ON public.recipe_ingredients FOR SELECT TO authenticated USING ((SELECT public.is_member(restaurant_id)));
CREATE POLICY member_read ON public.known_products FOR SELECT TO authenticated USING ((SELECT public.has_any_membership()));
CREATE POLICY member_read ON public.product_observations FOR SELECT TO authenticated USING ((SELECT public.is_member(restaurant_id)));
CREATE POLICY member_read ON public.scan_events FOR SELECT TO authenticated USING ((SELECT public.is_member(restaurant_id)));
CREATE POLICY member_read ON public.substitution_logs FOR SELECT TO authenticated USING ((SELECT public.is_member(restaurant_id)));
CREATE POLICY member_read ON public.demo_samples FOR SELECT TO authenticated USING ((SELECT public.has_any_membership()));
CREATE POLICY route_read ON public.network_alerts FOR SELECT TO authenticated USING (public.can_see_alert(network_alerts));
CREATE POLICY route_read ON public.network_alert_acks FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.network_alerts a WHERE a.id = alert_id AND public.can_see_alert(a)));

-- ─── Guest menu (public) ────────────────────────────────────────────────────
CREATE FUNCTION public.restaurant_public(p_slug text) RETURNS TABLE(id uuid, slug text, name text, city text, is_demo boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.id, r.slug, r.name, r.city, r.is_demo FROM public.restaurants r WHERE r.slug = p_slug
$$;

CREATE FUNCTION public.guest_menu_live(p_slug text) RETURNS TABLE(
  id uuid, name text, category text, description text, price numeric, current_allergens text[],
  has_substitution boolean, added_allergens text[], may_contain_allergens text[], changed_at timestamptz, last_updated timestamptz
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH r AS (SELECT id FROM public.restaurants WHERE slug = p_slug),
  links AS (
    SELECT ri.menu_item_id, i.active_allergens, i.is_substituted, l.newly_added_allergens, l.may_contain_allergens, l.created_at
    FROM public.recipe_ingredients ri
    JOIN public.ingredients i ON i.id = ri.ingredient_id
    LEFT JOIN public.substitution_logs l ON l.ingredient_id = i.id AND l.status = 'ACTIVE'
    WHERE ri.restaurant_id = (SELECT id FROM r)
  )
  SELECT m.id, m.name, m.category, m.description, m.price,
    public.sorted_allergens(m.static_allergens || coalesce((SELECT array_agg(a) FROM links k, unnest(k.active_allergens) a WHERE k.menu_item_id = m.id), '{}')),
    EXISTS (SELECT 1 FROM links k WHERE k.menu_item_id = m.id AND k.is_substituted),
    public.sorted_allergens(coalesce((SELECT array_agg(a) FROM links k, unnest(k.newly_added_allergens) a WHERE k.menu_item_id = m.id AND k.is_substituted), '{}')),
    public.sorted_allergens(coalesce((SELECT array_agg(a) FROM links k, unnest(k.may_contain_allergens) a WHERE k.menu_item_id = m.id AND k.is_substituted), '{}')),
    (SELECT max(k.created_at) FROM links k WHERE k.menu_item_id = m.id AND k.is_substituted),
    greatest((SELECT max(updated_at) FROM public.ingredients WHERE restaurant_id = (SELECT id FROM r)), (SELECT max(updated_at) FROM public.menu_items WHERE restaurant_id = (SELECT id FROM r)))
  FROM public.menu_items m WHERE m.restaurant_id = (SELECT id FROM r)
  ORDER BY m.category, m.sort_order, m.name
$$;

-- Each restaurant's guest menus listen on their own channel: guest-menu:<restaurant id>.
CREATE FUNCTION public.notify_guest_menu_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE rid uuid;
BEGIN
  rid := CASE WHEN TG_OP = 'DELETE' THEN OLD.restaurant_id ELSE NEW.restaurant_id END;
  BEGIN
    PERFORM realtime.send('{}'::jsonb, 'menu_changed', 'guest-menu:' || rid::text, false);
  EXCEPTION WHEN OTHERS THEN
    -- A notification must never block a staff transaction; guest menus poll as a backup.
    RAISE WARNING 'Guest menu notification unavailable';
  END;
  RETURN NULL;
END $$;
CREATE TRIGGER guest_menu_ingredient_changed AFTER INSERT OR UPDATE OR DELETE ON public.ingredients FOR EACH ROW EXECUTE FUNCTION public.notify_guest_menu_changed();
CREATE TRIGGER guest_menu_dish_changed AFTER INSERT OR UPDATE OR DELETE ON public.menu_items FOR EACH ROW EXECUTE FUNCTION public.notify_guest_menu_changed();
CREATE TRIGGER guest_menu_recipe_changed AFTER INSERT OR UPDATE OR DELETE ON public.recipe_ingredients FOR EACH ROW EXECUTE FUNCTION public.notify_guest_menu_changed();
CREATE TRIGGER guest_menu_log_changed AFTER INSERT OR UPDATE ON public.substitution_logs FOR EACH ROW EXECUTE FUNCTION public.notify_guest_menu_changed();

-- ─── Onboarding, team and settings ──────────────────────────────────────────
CREATE FUNCTION public.create_restaurant(p_name text, p_slug text, p_city text DEFAULT '', p_distributor_route text DEFAULT '', p_timezone text DEFAULT 'America/Phoenix')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE rid uuid; caller_email text;
BEGIN
  IF auth.uid() IS NULL OR coalesce((auth.jwt()->>'is_anonymous')::boolean, false) THEN RAISE EXCEPTION 'Sign in to create a restaurant' USING ERRCODE = '42501'; END IF;
  IF (SELECT count(*) FROM public.restaurant_members WHERE user_id = auth.uid() AND role = 'owner') >= 5 THEN RAISE EXCEPTION 'You can own up to 5 restaurants. Contact us for more.'; END IF;
  IF p_timezone IS NULL OR NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = p_timezone) THEN RAISE EXCEPTION 'Unknown time zone'; END IF;
  SELECT email INTO caller_email FROM auth.users WHERE id = auth.uid();
  INSERT INTO public.restaurants(name, slug, city, distributor_route, timezone)
  VALUES (btrim(p_name), lower(btrim(p_slug)), btrim(coalesce(p_city, '')), btrim(coalesce(p_distributor_route, '')), p_timezone)
  RETURNING id INTO rid;
  INSERT INTO public.restaurant_members(restaurant_id, user_id, role, email) VALUES (rid, auth.uid(), 'owner', coalesce(caller_email, ''));
  RETURN rid;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'That web address is already taken. Try another.';
END $$;

CREATE FUNCTION public.update_restaurant(p_restaurant_id uuid, p_name text, p_city text, p_distributor_route text, p_timezone text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.require_role(p_restaurant_id, ARRAY['owner','manager']);
  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = p_timezone) THEN RAISE EXCEPTION 'Unknown time zone'; END IF;
  UPDATE public.restaurants SET name = btrim(p_name), city = btrim(coalesce(p_city, '')), distributor_route = btrim(coalesce(p_distributor_route, '')), timezone = p_timezone
  WHERE id = p_restaurant_id AND NOT is_demo;
END $$;

CREATE FUNCTION public.invite_member(p_restaurant_id uuid, p_email text, p_role text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE caller text; target uuid;
BEGIN
  caller := public.require_role(p_restaurant_id, ARRAY['owner','manager']);
  IF (SELECT is_demo FROM public.restaurants WHERE id = p_restaurant_id) THEN RAISE EXCEPTION 'The demo restaurant cannot invite staff'; END IF;
  IF p_role NOT IN ('manager','staff') THEN RAISE EXCEPTION 'Choose manager or staff'; END IF;
  IF p_role = 'manager' AND caller <> 'owner' THEN RAISE EXCEPTION 'Only the owner can add managers' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.restaurant_invites(restaurant_id, email, role, invited_by) VALUES (p_restaurant_id, lower(btrim(p_email)), p_role, auth.uid())
  ON CONFLICT (restaurant_id, email) DO UPDATE SET role = EXCLUDED.role, invited_by = EXCLUDED.invited_by, created_at = now(), accepted_at = NULL;
  -- Someone who already has an account and a confirmed email joins straight away.
  SELECT id INTO target FROM auth.users WHERE lower(email) = lower(btrim(p_email)) AND email_confirmed_at IS NOT NULL AND NOT is_anonymous;
  IF target IS NOT NULL THEN
    INSERT INTO public.restaurant_members(restaurant_id, user_id, role, email) VALUES (p_restaurant_id, target, p_role, lower(btrim(p_email)))
    ON CONFLICT (restaurant_id, user_id) DO NOTHING;
    UPDATE public.restaurant_invites SET accepted_at = now() WHERE restaurant_id = p_restaurant_id AND email = lower(btrim(p_email));
  END IF;
END $$;

-- Called after sign-in: joins every restaurant that invited this confirmed email.
CREATE FUNCTION public.accept_my_invites() RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE my_email text; joined int := 0;
BEGIN
  IF auth.uid() IS NULL OR coalesce((auth.jwt()->>'is_anonymous')::boolean, false) THEN RETURN 0; END IF;
  SELECT lower(email) INTO my_email FROM auth.users WHERE id = auth.uid() AND email_confirmed_at IS NOT NULL;
  IF my_email IS NULL THEN RETURN 0; END IF;
  WITH pending AS (
    UPDATE public.restaurant_invites SET accepted_at = now() WHERE email = my_email AND accepted_at IS NULL RETURNING restaurant_id, role
  ), added AS (
    INSERT INTO public.restaurant_members(restaurant_id, user_id, role, email) SELECT restaurant_id, auth.uid(), role, my_email FROM pending
    ON CONFLICT (restaurant_id, user_id) DO NOTHING RETURNING 1
  ) SELECT count(*) INTO joined FROM added;
  RETURN joined;
END $$;

CREATE FUNCTION public.remove_member(p_restaurant_id uuid, p_user_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE caller text; target text;
BEGIN
  caller := public.require_role(p_restaurant_id, ARRAY['owner','manager']);
  SELECT role INTO target FROM public.restaurant_members WHERE restaurant_id = p_restaurant_id AND user_id = p_user_id;
  IF target IS NULL THEN RAISE EXCEPTION 'That person is not on this team'; END IF;
  IF target = 'owner' THEN RAISE EXCEPTION 'Owners cannot be removed here' USING ERRCODE = '42501'; END IF;
  IF target = 'manager' AND caller <> 'owner' THEN RAISE EXCEPTION 'Only the owner can remove managers' USING ERRCODE = '42501'; END IF;
  DELETE FROM public.restaurant_members WHERE restaurant_id = p_restaurant_id AND user_id = p_user_id;
  DELETE FROM public.restaurant_invites WHERE restaurant_id = p_restaurant_id AND email = (SELECT lower(email) FROM auth.users WHERE id = p_user_id);
END $$;

CREATE FUNCTION public.cancel_invite(p_invite_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE rid uuid;
BEGIN
  SELECT restaurant_id INTO rid FROM public.restaurant_invites WHERE id = p_invite_id AND accepted_at IS NULL;
  IF rid IS NULL THEN RAISE EXCEPTION 'Invite not found'; END IF;
  PERFORM public.require_role(rid, ARRAY['owner','manager']);
  DELETE FROM public.restaurant_invites WHERE id = p_invite_id;
END $$;

-- ─── Menu editing and import ────────────────────────────────────────────────
CREATE FUNCTION public.save_ingredient(p_restaurant_id uuid, p_ingredient_id uuid, p_name text, p_category text, p_brand text, p_allergens text[], p_barcode text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE iid uuid; existing public.ingredients%ROWTYPE;
BEGIN
  PERFORM public.require_role(p_restaurant_id, ARRAY['owner','manager']);
  IF NOT public.is_allergen_list(p_allergens) THEN RAISE EXCEPTION 'Unsupported allergen'; END IF;
  IF p_ingredient_id IS NULL THEN
    INSERT INTO public.ingredients(restaurant_id, name, category, default_brand, default_allergens, default_barcode, active_brand, active_allergens)
    VALUES (p_restaurant_id, btrim(p_name), coalesce(nullif(btrim(p_category), ''), 'Other'), btrim(p_brand), public.sorted_allergens(p_allergens), nullif(btrim(p_barcode), ''), btrim(p_brand), public.sorted_allergens(p_allergens))
    RETURNING id INTO iid;
    RETURN iid;
  END IF;
  SELECT * INTO existing FROM public.ingredients WHERE id = p_ingredient_id AND restaurant_id = p_restaurant_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ingredient not found'; END IF;
  IF existing.is_substituted AND (btrim(p_brand) <> existing.default_brand OR public.sorted_allergens(p_allergens) <> existing.default_allergens) THEN
    RAISE EXCEPTION 'End the active swap before changing the standard brand or allergens';
  END IF;
  UPDATE public.ingredients SET name = btrim(p_name), category = coalesce(nullif(btrim(p_category), ''), 'Other'), default_brand = btrim(p_brand),
    default_allergens = public.sorted_allergens(p_allergens), default_barcode = nullif(btrim(p_barcode), ''), allergens_unverified = false,
    active_brand = CASE WHEN is_substituted THEN active_brand ELSE btrim(p_brand) END,
    active_allergens = CASE WHEN is_substituted THEN active_allergens ELSE public.sorted_allergens(p_allergens) END, updated_at = now()
  WHERE id = p_ingredient_id;
  RETURN p_ingredient_id;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'An ingredient with that name already exists';
END $$;

CREATE FUNCTION public.delete_ingredient(p_restaurant_id uuid, p_ingredient_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.require_role(p_restaurant_id, ARRAY['owner','manager']);
  IF EXISTS (SELECT 1 FROM public.ingredients WHERE id = p_ingredient_id AND restaurant_id = p_restaurant_id AND is_substituted) THEN RAISE EXCEPTION 'End the active swap first'; END IF;
  IF EXISTS (SELECT 1 FROM public.recipe_ingredients WHERE ingredient_id = p_ingredient_id) THEN RAISE EXCEPTION 'Remove this ingredient from every dish first'; END IF;
  DELETE FROM public.ingredients WHERE id = p_ingredient_id AND restaurant_id = p_restaurant_id;
END $$;

CREATE FUNCTION public.save_menu_item(p_restaurant_id uuid, p_item_id uuid, p_name text, p_category text, p_description text, p_price numeric, p_static_allergens text[], p_ingredient_ids uuid[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE mid uuid;
BEGIN
  PERFORM public.require_role(p_restaurant_id, ARRAY['owner','manager']);
  IF NOT public.is_allergen_list(p_static_allergens) THEN RAISE EXCEPTION 'Unsupported allergen'; END IF;
  IF p_item_id IS NULL THEN
    INSERT INTO public.menu_items(restaurant_id, name, category, description, price, static_allergens)
    VALUES (p_restaurant_id, btrim(p_name), coalesce(nullif(btrim(p_category), ''), 'Menu'), coalesce(btrim(p_description), ''), p_price, public.sorted_allergens(p_static_allergens))
    RETURNING id INTO mid;
  ELSE
    UPDATE public.menu_items SET name = btrim(p_name), category = coalesce(nullif(btrim(p_category), ''), 'Menu'), description = coalesce(btrim(p_description), ''),
      price = p_price, static_allergens = public.sorted_allergens(p_static_allergens), updated_at = now()
    WHERE id = p_item_id AND restaurant_id = p_restaurant_id RETURNING id INTO mid;
    IF mid IS NULL THEN RAISE EXCEPTION 'Dish not found'; END IF;
    DELETE FROM public.recipe_ingredients WHERE menu_item_id = mid AND NOT ingredient_id = ANY(coalesce(p_ingredient_ids, '{}'));
  END IF;
  -- The composite foreign key rejects ingredients from another restaurant.
  INSERT INTO public.recipe_ingredients(restaurant_id, menu_item_id, ingredient_id)
  SELECT p_restaurant_id, mid, x FROM unnest(coalesce(p_ingredient_ids, '{}')) x ON CONFLICT DO NOTHING;
  RETURN mid;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'A dish with that name already exists';
END $$;

CREATE FUNCTION public.delete_menu_item(p_restaurant_id uuid, p_item_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.require_role(p_restaurant_id, ARRAY['owner','manager']);
  DELETE FROM public.menu_items WHERE id = p_item_id AND restaurant_id = p_restaurant_id;
END $$;

-- Adds or updates dishes and ingredients by name, all or nothing.
-- p_menu: {"ingredients":[{"name","category","brand","allergens":[],"barcode"}],
--          "dishes":[{"name","category","description","price","allergens":[],"ingredients":["name",…]}]}
CREATE FUNCTION public.import_menu(p_restaurant_id uuid, p_menu jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE item jsonb; iid uuid; mid uuid; n_ing int := 0; n_dish int := 0; n_link int := 0; added int; ing_name text; allergens text[]; known_allergens boolean;
BEGIN
  PERFORM public.require_role(p_restaurant_id, ARRAY['owner','manager']);
  IF jsonb_typeof(p_menu->'ingredients') IS DISTINCT FROM 'array' OR jsonb_typeof(p_menu->'dishes') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'The import is missing dishes or ingredients'; END IF;
  IF jsonb_array_length(p_menu->'ingredients') > 500 OR jsonb_array_length(p_menu->'dishes') > 500 THEN RAISE EXCEPTION 'Import up to 500 dishes and 500 ingredients at a time'; END IF;
  FOR item IN SELECT * FROM jsonb_array_elements(p_menu->'ingredients') LOOP
    allergens := public.jsonb_text_array(item->'allergens');
    known_allergens := coalesce(jsonb_typeof(item->'allergens') = 'array', false);
    IF NOT public.is_allergen_list(allergens) THEN RAISE EXCEPTION 'Unsupported allergen for %', item->>'name'; END IF;
    INSERT INTO public.ingredients(restaurant_id, name, category, default_brand, default_allergens, default_barcode, active_brand, active_allergens, allergens_unverified)
    VALUES (p_restaurant_id, btrim(item->>'name'), coalesce(nullif(btrim(item->>'category'), ''), 'Other'), coalesce(nullif(btrim(item->>'brand'), ''), 'Standard brand'),
      public.sorted_allergens(allergens), nullif(btrim(item->>'barcode'), ''), coalesce(nullif(btrim(item->>'brand'), ''), 'Standard brand'), public.sorted_allergens(allergens), NOT known_allergens)
    ON CONFLICT (restaurant_id, name) DO UPDATE SET category = EXCLUDED.category, default_barcode = coalesce(EXCLUDED.default_barcode, ingredients.default_barcode),
      default_brand = CASE WHEN ingredients.is_substituted OR NOT known_allergens THEN ingredients.default_brand ELSE EXCLUDED.default_brand END,
      default_allergens = CASE WHEN ingredients.is_substituted OR NOT known_allergens THEN ingredients.default_allergens ELSE EXCLUDED.default_allergens END,
      active_brand = CASE WHEN ingredients.is_substituted OR NOT known_allergens THEN ingredients.active_brand ELSE EXCLUDED.active_brand END,
      active_allergens = CASE WHEN ingredients.is_substituted OR NOT known_allergens THEN ingredients.active_allergens ELSE EXCLUDED.active_allergens END,
      allergens_unverified = ingredients.allergens_unverified AND NOT known_allergens, updated_at = now();
    n_ing := n_ing + 1;
  END LOOP;
  FOR item IN SELECT * FROM jsonb_array_elements(p_menu->'dishes') LOOP
    allergens := public.jsonb_text_array(item->'allergens');
    IF NOT public.is_allergen_list(allergens) THEN RAISE EXCEPTION 'Unsupported allergen for %', item->>'name'; END IF;
    INSERT INTO public.menu_items(restaurant_id, name, category, description, price, static_allergens, sort_order)
    VALUES (p_restaurant_id, btrim(item->>'name'), coalesce(nullif(btrim(item->>'category'), ''), 'Menu'), left(coalesce(btrim(item->>'description'), ''), 500),
      nullif(item->>'price', '')::numeric, public.sorted_allergens(allergens), n_dish)
    ON CONFLICT (restaurant_id, name) DO UPDATE SET category = EXCLUDED.category, description = EXCLUDED.description, price = EXCLUDED.price,
      static_allergens = EXCLUDED.static_allergens, updated_at = now()
    RETURNING id INTO mid;
    n_dish := n_dish + 1;
    FOR ing_name IN SELECT jsonb_array_elements_text(coalesce(item->'ingredients', '[]'::jsonb)) LOOP
      SELECT id INTO iid FROM public.ingredients WHERE restaurant_id = p_restaurant_id AND name = btrim(ing_name);
      IF iid IS NULL THEN RAISE EXCEPTION 'Dish % uses %, which is not in the ingredient list', item->>'name', ing_name; END IF;
      INSERT INTO public.recipe_ingredients(restaurant_id, menu_item_id, ingredient_id) VALUES (p_restaurant_id, mid, iid) ON CONFLICT DO NOTHING;
      GET DIAGNOSTICS added = ROW_COUNT; n_link := n_link + added;
    END LOOP;
  END LOOP;
  RETURN jsonb_build_object('ingredients', n_ing, 'dishes', n_dish, 'links', n_link);
END $$;

-- ─── Product library ────────────────────────────────────────────────────────
CREATE FUNCTION public.normalize_product_key(p_brand text, p_product text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT lower(btrim(btrim(coalesce(p_brand, '')) || ' ' || btrim(coalesce(p_product, ''))))
$$;

-- Records one staff-confirmed reading. Same allergens as the library: one more kitchen confirms it.
-- Different allergens: the label changed, so the new reading wins and the count starts over.
CREATE FUNCTION public.record_confirmed_product(p_restaurant_id uuid, p_barcode text, p_brand text, p_product text, p_text text, p_detected text[], p_may_contain text[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE k text; existing public.known_products%ROWTYPE; pid uuid; d text[]; mc text[];
BEGIN
  IF (SELECT is_demo FROM public.restaurants WHERE id = p_restaurant_id) THEN RETURN NULL; END IF;
  d := public.sorted_allergens(p_detected); mc := public.sorted_allergens(p_may_contain);
  k := public.normalize_product_key(p_brand, p_product);
  PERFORM pg_advisory_xact_lock(hashtextextended(coalesce(p_barcode, k), 0));
  IF p_barcode IS NOT NULL THEN SELECT * INTO existing FROM public.known_products WHERE barcode = p_barcode FOR UPDATE;
  ELSE SELECT * INTO existing FROM public.known_products WHERE normalized_key = k AND barcode IS NULL FOR UPDATE; END IF;
  IF existing.id IS NULL THEN
    INSERT INTO public.known_products(barcode, brand, product, normalized_key, ingredient_text, detected_allergens, may_contain_allergens)
    VALUES (p_barcode, btrim(p_brand), btrim(coalesce(p_product, '')), k, p_text, d, mc) RETURNING id INTO pid;
  ELSIF existing.detected_allergens = d AND existing.may_contain_allergens = mc THEN
    pid := existing.id;
  ELSE
    pid := existing.id;
    UPDATE public.known_products SET brand = btrim(p_brand), product = btrim(coalesce(p_product, '')), normalized_key = k, ingredient_text = p_text,
      previous_detected_allergens = existing.detected_allergens, detected_allergens = d, may_contain_allergens = mc, label_changed_at = now(), confirmed_kitchens = 1
    WHERE id = pid;
  END IF;
  INSERT INTO public.product_observations(product_id, restaurant_id, user_id, detected_allergens, may_contain_allergens) VALUES (pid, p_restaurant_id, auth.uid(), d, mc);
  UPDATE public.known_products kp SET last_confirmed_at = now(), confirmed_kitchens = greatest(1, (
    SELECT count(DISTINCT o.restaurant_id) FROM public.product_observations o
    WHERE o.product_id = pid AND o.detected_allergens = kp.detected_allergens AND o.may_contain_allergens = kp.may_contain_allergens
      AND o.created_at >= coalesce(kp.label_changed_at, '-infinity'::timestamptz)))
  WHERE kp.id = pid;
  RETURN pid;
END $$;

CREATE FUNCTION public.lookup_barcode(p_restaurant_id uuid, p_barcode text, p_event_id uuid) RETURNS public.known_products
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE found_product public.known_products%ROWTYPE;
BEGIN
  PERFORM public.require_role(p_restaurant_id, ARRAY['owner','manager','staff','demo']);
  IF p_barcode !~ '^[0-9]{8,14}$' THEN RAISE EXCEPTION 'Barcodes are 8 to 14 digits'; END IF;
  SELECT * INTO found_product FROM public.known_products WHERE barcode = p_barcode;
  IF FOUND THEN
    INSERT INTO public.scan_events(id, restaurant_id, user_id, kind, product_id) VALUES (p_event_id, p_restaurant_id, auth.uid(), 'BARCODE_MATCH', found_product.id) ON CONFLICT (id) DO NOTHING;
  END IF;
  RETURN found_product;
END $$;

CREATE FUNCTION public.pick_known_product(p_restaurant_id uuid, p_product_id uuid, p_event_id uuid) RETURNS public.known_products
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE saved public.known_products%ROWTYPE;
BEGIN
  PERFORM public.require_role(p_restaurant_id, ARRAY['owner','manager','staff','demo']);
  SELECT * INTO saved FROM public.known_products WHERE id = p_product_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product unavailable'; END IF;
  INSERT INTO public.scan_events(id, restaurant_id, user_id, kind, product_id) VALUES (p_event_id, p_restaurant_id, auth.uid(), 'INSTANT_MATCH', p_product_id) ON CONFLICT (id) DO NOTHING;
  RETURN saved;
END $$;

-- Products this restaurant has confirmed lately, newest first, for one-tap reuse.
CREATE FUNCTION public.recent_products(p_restaurant_id uuid, p_limit int DEFAULT 5) RETURNS SETOF public.known_products
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.require_role(p_restaurant_id, ARRAY['owner','manager','staff','demo']);
  RETURN QUERY SELECT kp.* FROM public.known_products kp JOIN (
    SELECT product_id, max(created_at) AS seen FROM public.product_observations WHERE restaurant_id = p_restaurant_id GROUP BY product_id
    UNION ALL SELECT kp2.id, kp2.last_confirmed_at FROM public.known_products kp2
    WHERE (SELECT is_demo FROM public.restaurants WHERE id = p_restaurant_id) AND kp2.barcode LIKE '000000%'
  ) recent ON recent.product_id = kp.id
  GROUP BY kp.id ORDER BY max(recent.seen) DESC LIMIT least(greatest(p_limit, 1), 20);
END $$;

CREATE FUNCTION public.product_library_stats(p_restaurant_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.require_role(p_restaurant_id, ARRAY['owner','manager','staff','demo']);
  RETURN jsonb_build_object(
    'productCount', (SELECT count(*) FROM public.known_products),
    'aiScans', (SELECT count(*) FROM public.scan_events WHERE restaurant_id = p_restaurant_id AND kind = 'AI_SCAN'),
    'instantMatches', (SELECT count(*) FROM public.scan_events WHERE restaurant_id = p_restaurant_id AND kind IN ('INSTANT_MATCH','BARCODE_MATCH')));
END $$;

-- Service role only: called by the server before each paid AI reading.
CREATE FUNCTION public.claim_ai_scan(p_restaurant_id uuid, p_user_id uuid, p_event_id uuid, p_kind text DEFAULT 'AI_SCAN', p_daily_limit int DEFAULT 100)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r text; used int;
BEGIN
  SELECT role INTO r FROM public.restaurant_members WHERE restaurant_id = p_restaurant_id AND user_id = p_user_id;
  IF r IS NULL OR r = 'demo' OR (SELECT is_demo FROM public.restaurants WHERE id = p_restaurant_id) THEN RETURN false; END IF;
  IF p_kind NOT IN ('AI_SCAN','MENU_SCAN') THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_restaurant_id::text, 1));
  SELECT count(*) INTO used FROM public.scan_events WHERE restaurant_id = p_restaurant_id AND kind IN ('AI_SCAN','MENU_SCAN') AND created_at > now() - interval '1 day';
  IF used >= p_daily_limit THEN RETURN false; END IF;
  INSERT INTO public.scan_events(id, restaurant_id, user_id, kind) VALUES (p_event_id, p_restaurant_id, p_user_id, p_kind);
  RETURN true;
END $$;

-- ─── Publishing and ending swaps ────────────────────────────────────────────
-- p_review: {ingredientId, logId, source, brand, product, ingredientText, detectedAllergens, mayContainAllergens,
--            photoPath, barcode, knownProductId, demoSampleId, checked, expectedEndDate}
CREATE FUNCTION public.publish_substitution(p_review jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE base public.ingredients%ROWTYPE; v_caller text; v_src text; v_brand text; v_body text; v_detected text[]; v_may text[]; v_added text[]; v_dishes text[];
  v_photo text; v_code text; v_kp_id uuid; v_sample public.demo_samples%ROWTYPE; v_end_date date; v_log_id uuid; is_demo_restaurant boolean;
BEGIN
  SELECT * INTO base FROM public.ingredients WHERE id = (p_review->>'ingredientId')::uuid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ingredient not found'; END IF;
  v_caller := public.require_role(base.restaurant_id, ARRAY['owner','manager','staff','demo']);
  SELECT is_demo INTO is_demo_restaurant FROM public.restaurants WHERE id = base.restaurant_id;
  IF (p_review->>'checked') IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Check the label before publishing'; END IF;
  v_src := p_review->>'source';
  IF v_src IS NULL OR v_src NOT IN ('PHOTO','BARCODE','KNOWN_PRODUCT','DEMO_SAMPLE') THEN RAISE EXCEPTION 'Invalid source'; END IF;
  v_log_id := (p_review->>'logId')::uuid;
  v_brand := btrim(coalesce(p_review->>'brand', '')); v_body := btrim(coalesce(p_review->>'ingredientText', ''));
  -- A missing or malformed list must never read as "no allergens".
  IF jsonb_typeof(p_review->'detectedAllergens') IS DISTINCT FROM 'array' OR jsonb_typeof(p_review->'mayContainAllergens') IS DISTINCT FROM 'array' THEN
    IF NOT (p_review->>'source' = 'DEMO_SAMPLE') THEN RAISE EXCEPTION 'Allergen lists are required'; END IF;
  END IF;
  v_detected := public.jsonb_text_array(p_review->'detectedAllergens'); v_may := public.jsonb_text_array(p_review->'mayContainAllergens');
  v_photo := nullif(p_review->>'photoPath', ''); v_code := nullif(btrim(coalesce(p_review->>'barcode', '')), '');
  v_kp_id := nullif(p_review->>'knownProductId', '')::uuid;

  IF v_caller = 'demo' OR is_demo_restaurant THEN
    -- The sandbox only publishes fixed samples or existing library records, so nobody can post their own text.
    IF v_src = 'DEMO_SAMPLE' THEN
      SELECT * INTO v_sample FROM public.demo_samples WHERE id = (p_review->>'demoSampleId')::uuid AND ingredient_name = base.name;
      IF NOT FOUND THEN RAISE EXCEPTION 'Pick one of the demo samples'; END IF;
      v_brand := v_sample.brand; v_body := v_sample.ingredient_text; v_detected := v_sample.detected_allergens; v_may := v_sample.may_contain_allergens; v_photo := NULL; v_code := NULL; v_kp_id := NULL;
    ELSIF v_src IN ('KNOWN_PRODUCT','BARCODE') AND v_kp_id IS NOT NULL THEN
      SELECT kp.brand, kp.ingredient_text, kp.detected_allergens, kp.may_contain_allergens, kp.barcode INTO v_brand, v_body, v_detected, v_may, v_code FROM public.known_products kp WHERE kp.id = v_kp_id;
      IF v_brand IS NULL THEN RAISE EXCEPTION 'Invalid library product'; END IF;
      v_photo := NULL;
    ELSE RAISE EXCEPTION 'The demo can publish demo samples and saved products only';
    END IF;
  END IF;

  IF length(v_brand) = 0 OR length(v_brand) > 200 OR length(v_body) = 0 OR length(v_body) > 12000 THEN RAISE EXCEPTION 'Brand and ingredient text are required'; END IF;
  IF NOT public.is_allergen_list(v_detected) OR NOT public.is_allergen_list(v_may) THEN RAISE EXCEPTION 'Unsupported allergen'; END IF;
  IF v_code IS NOT NULL AND v_code !~ '^[0-9]{8,14}$' THEN RAISE EXCEPTION 'Barcodes are 8 to 14 digits'; END IF;
  IF v_src = 'PHOTO' AND (v_photo IS NULL OR split_part(v_photo, '/', 1) <> base.restaurant_id::text OR split_part(v_photo, '/', 2) <> auth.uid()::text
    OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'label-photos' AND name = v_photo)) THEN RAISE EXCEPTION 'The private label photo was not saved'; END IF;
  IF v_src <> 'PHOTO' AND v_photo IS NOT NULL THEN RAISE EXCEPTION 'Only photo readings can attach a photo'; END IF;
  IF v_src = 'KNOWN_PRODUCT' AND (v_kp_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.known_products WHERE id = v_kp_id)) THEN RAISE EXCEPTION 'Invalid library product'; END IF;
  IF v_src = 'BARCODE' AND v_code IS NULL THEN RAISE EXCEPTION 'A barcode reading needs its barcode'; END IF;
  IF base.is_substituted OR EXISTS (SELECT 1 FROM public.substitution_logs WHERE ingredient_id = base.id AND status = 'ACTIVE') THEN RAISE EXCEPTION 'End the existing active swap first'; END IF;

  v_end_date := coalesce(nullif(p_review->>'expectedEndDate', '')::date, public.restaurant_today(base.restaurant_id) + 7);
  IF v_end_date < public.restaurant_today(base.restaurant_id) OR v_end_date > public.restaurant_today(base.restaurant_id) + 90 THEN RAISE EXCEPTION 'Pick an end date within the next 90 days'; END IF;

  v_detected := public.sorted_allergens(v_detected); v_may := public.sorted_allergens(v_may);
  SELECT coalesce(array_agg(a ORDER BY a), '{}') INTO v_added FROM unnest(v_detected) a WHERE NOT a = ANY(base.default_allergens);
  SELECT coalesce(array_agg(m.name ORDER BY m.name), '{}') INTO v_dishes FROM public.recipe_ingredients r JOIN public.menu_items m ON m.id = r.menu_item_id WHERE r.ingredient_id = base.id;

  IF NOT is_demo_restaurant AND v_src <> 'DEMO_SAMPLE' THEN
    v_kp_id := public.record_confirmed_product(base.restaurant_id, v_code, v_brand, coalesce(p_review->>'product', ''), v_body, v_detected, v_may);
  END IF;

  UPDATE public.ingredients SET active_brand = v_brand, active_allergens = v_detected, is_substituted = true, updated_at = now() WHERE id = base.id;
  INSERT INTO public.substitution_logs(id, restaurant_id, ingredient_id, scanned_brand, barcode, known_product_id, extracted_ingredients, detected_allergens,
    may_contain_allergens, newly_added_allergens, affected_menu_items, photo_url, source, status, published_by, expected_end_date)
  VALUES (v_log_id, base.restaurant_id, base.id, v_brand, v_code, v_kp_id, v_body, v_detected, v_may, v_added, v_dishes, v_photo, v_src, 'ACTIVE', auth.uid(), v_end_date);
  RETURN v_log_id;
END $$;

CREATE FUNCTION public.end_swap(p_log_id uuid, p_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_log public.substitution_logs%ROWTYPE;
BEGIN
  IF p_reason NOT IN ('REVERTED','RAN_OUT','AUTO_EXPIRED') THEN RAISE EXCEPTION 'Invalid reason'; END IF;
  SELECT * INTO v_log FROM public.substitution_logs WHERE id = p_log_id FOR UPDATE;
  IF NOT FOUND OR v_log.status <> 'ACTIVE' THEN RAISE EXCEPTION 'No active swap to end'; END IF;
  IF p_reason = 'AUTO_EXPIRED' THEN
    -- Signed-in people never auto-expire; only the daily job (service role, no user) does.
    IF auth.uid() IS NOT NULL THEN RAISE EXCEPTION 'Only the daily job expires swaps' USING ERRCODE = '42501'; END IF;
  ELSE PERFORM public.require_role(v_log.restaurant_id, ARRAY['owner','manager','staff','demo']);
  END IF;
  UPDATE public.ingredients SET active_brand = default_brand, active_allergens = default_allergens, is_substituted = false, updated_at = now() WHERE id = v_log.ingredient_id;
  UPDATE public.substitution_logs SET status = 'ENDED', ended_reason = p_reason, ended_at = now() WHERE id = p_log_id;
  UPDATE public.network_alerts SET resolved_at = now() WHERE substitution_log_id = p_log_id AND resolved_at IS NULL;
END $$;

CREATE FUNCTION public.confirm_still_using(p_log_id uuid, p_new_end_date date DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_log public.substitution_logs%ROWTYPE;
BEGIN
  SELECT * INTO v_log FROM public.substitution_logs WHERE id = p_log_id FOR UPDATE;
  IF NOT FOUND OR v_log.status <> 'ACTIVE' THEN RAISE EXCEPTION 'No active swap'; END IF;
  PERFORM public.require_role(v_log.restaurant_id, ARRAY['owner','manager','staff','demo']);
  IF p_new_end_date IS NOT NULL AND (p_new_end_date < public.restaurant_today(v_log.restaurant_id) OR p_new_end_date > public.restaurant_today(v_log.restaurant_id) + 90) THEN
    RAISE EXCEPTION 'Pick an end date within the next 90 days';
  END IF;
  UPDATE public.substitution_logs SET last_confirmed_at = now(), expected_end_date = coalesce(p_new_end_date, expected_end_date) WHERE id = p_log_id;
END $$;

-- Daily job (service role). Swaps past their end date that added no allergens end on their own;
-- ones that added allergens stay on the menu until a person ends them, because guessing wrong there is unsafe.
CREATE FUNCTION public.expire_due_swaps() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_log record; expired int := 0; overdue int := 0;
BEGIN
  FOR v_log IN SELECT l.* FROM public.substitution_logs l WHERE l.status = 'ACTIVE' AND l.expected_end_date < public.restaurant_today(l.restaurant_id) LOOP
    IF v_log.newly_added_allergens = '{}' AND v_log.may_contain_allergens = '{}' THEN
      PERFORM public.end_swap(v_log.id, 'AUTO_EXPIRED'); expired := expired + 1;
    ELSE overdue := overdue + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('autoExpired', expired, 'overdueNeedingStaff', overdue);
END $$;

-- ─── Chain network ──────────────────────────────────────────────────────────
CREATE FUNCTION public.create_network_alert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE route text; ing text;
BEGIN
  SELECT distributor_route INTO route FROM public.restaurants WHERE id = NEW.restaurant_id;
  IF NEW.status = 'ACTIVE' AND NEW.newly_added_allergens <> '{}' AND coalesce(route, '') <> '' THEN
    SELECT name INTO ing FROM public.ingredients WHERE id = NEW.ingredient_id;
    INSERT INTO public.network_alerts(from_restaurant_id, substitution_log_id, distributor_route, product_name, barcode, base_ingredient, new_allergens, created_at)
    VALUES (NEW.restaurant_id, NEW.id, route, NEW.scanned_brand, NEW.barcode, ing, NEW.newly_added_allergens, NEW.created_at);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER substitution_network_alert AFTER INSERT ON public.substitution_logs FOR EACH ROW EXECUTE FUNCTION public.create_network_alert();

CREATE FUNCTION public.acknowledge_network_alert(p_alert_id uuid, p_restaurant_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE alert public.network_alerts%ROWTYPE;
BEGIN
  PERFORM public.require_role(p_restaurant_id, ARRAY['owner','manager','staff','demo']);
  SELECT * INTO alert FROM public.network_alerts WHERE id = p_alert_id;
  IF NOT FOUND OR alert.resolved_at IS NOT NULL THEN RAISE EXCEPTION 'This alert is no longer active'; END IF;
  IF alert.from_restaurant_id = p_restaurant_id OR NOT EXISTS (
    SELECT 1 FROM public.restaurants r WHERE r.id = p_restaurant_id AND r.distributor_route = alert.distributor_route
      AND r.is_demo = (SELECT is_demo FROM public.restaurants WHERE id = alert.from_restaurant_id)) THEN
    RAISE EXCEPTION 'This restaurant is not on that delivery route';
  END IF;
  INSERT INTO public.network_alert_acks(alert_id, restaurant_id, user_id) VALUES (p_alert_id, p_restaurant_id, auth.uid()) ON CONFLICT DO NOTHING;
END $$;

-- ─── Demo sandbox ───────────────────────────────────────────────────────────
-- Service role only: give an existing auth user the demo role in every demo restaurant.
CREATE FUNCTION public.setup_demo_user(p_user_id uuid) RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  INSERT INTO public.restaurant_members(restaurant_id, user_id, role, email)
  SELECT r.id, p_user_id, 'demo', coalesce((SELECT email FROM auth.users WHERE id = p_user_id), '') FROM public.restaurants r WHERE r.is_demo
  ON CONFLICT (restaurant_id, user_id) DO UPDATE SET role = 'demo';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- Service role only: nightly reset of every demo restaurant.
CREATE FUNCTION public.reset_demo_restaurants() RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  DELETE FROM public.substitution_logs WHERE restaurant_id IN (SELECT id FROM public.restaurants WHERE is_demo);
  DELETE FROM public.scan_events WHERE restaurant_id IN (SELECT id FROM public.restaurants WHERE is_demo);
  UPDATE public.ingredients SET active_brand = default_brand, active_allergens = default_allergens, is_substituted = false, updated_at = now()
  WHERE restaurant_id IN (SELECT id FROM public.restaurants WHERE is_demo) AND is_substituted;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- ─── Storage: private label and menu photos ─────────────────────────────────
-- Paths are <restaurant id>/<user id>/<file>. Members read their restaurant's photos; you upload only into your own folder.
INSERT INTO storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
VALUES ('label-photos', 'label-photos', false, 10485760, ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO NOTHING;
CREATE POLICY label_photo_member_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'label-photos' AND (storage.foldername(name))[2] = auth.uid()::text
  AND public.member_role(public.try_uuid((storage.foldername(name))[1])) IN ('owner','manager','staff'));
CREATE POLICY label_photo_member_read ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'label-photos' AND public.is_member(public.try_uuid((storage.foldername(name))[1])));
CREATE POLICY label_photo_owner_delete ON storage.objects FOR DELETE TO authenticated USING (
  bucket_id = 'label-photos' AND (storage.foldername(name))[2] = auth.uid()::text AND public.is_member(public.try_uuid((storage.foldername(name))[1])));

-- ─── Privileges ─────────────────────────────────────────────────────────────
-- Supabase grants broad defaults; take them back and allow reads (filtered by the policies above) only.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
GRANT SELECT ON public.restaurants, public.restaurant_members, public.restaurant_invites, public.ingredients, public.menu_items,
  public.recipe_ingredients, public.known_products, public.product_observations, public.scan_events, public.substitution_logs,
  public.demo_samples, public.network_alerts, public.network_alert_acks TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
GRANT EXECUTE ON FUNCTION public.restaurant_public(text), public.guest_menu_live(text) TO anon, authenticated;
-- Used inside row-level policies and constraints, which run as the caller.
GRANT EXECUTE ON FUNCTION public.allergen_list(), public.is_allergen_list(text[]), public.sorted_allergens(text[]), public.jsonb_text_array(jsonb),
  public.try_uuid(text), public.can_see_restaurant(uuid), public.member_role(uuid), public.is_member(uuid), public.can_manage(uuid), public.has_any_membership(), public.can_see_alert(public.network_alerts), public.restaurant_today(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_restaurant(text, text, text, text, text), public.update_restaurant(uuid, text, text, text, text),
  public.invite_member(uuid, text, text), public.accept_my_invites(), public.remove_member(uuid, uuid), public.cancel_invite(uuid),
  public.save_ingredient(uuid, uuid, text, text, text, text[], text), public.delete_ingredient(uuid, uuid),
  public.save_menu_item(uuid, uuid, text, text, text, numeric, text[], uuid[]), public.delete_menu_item(uuid, uuid), public.import_menu(uuid, jsonb),
  public.lookup_barcode(uuid, text, uuid), public.pick_known_product(uuid, uuid, uuid), public.recent_products(uuid, int), public.product_library_stats(uuid),
  public.publish_substitution(jsonb), public.end_swap(uuid, text), public.confirm_still_using(uuid, date), public.acknowledge_network_alert(uuid, uuid)
TO authenticated;
