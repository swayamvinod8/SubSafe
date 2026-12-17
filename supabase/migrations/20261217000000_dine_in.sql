-- Dine-in ordering: table QR codes, diner allergy profiles, orders that reach the kitchen with
-- the guest's allergies on them, server checks for "may contain" dishes, and call-a-server
-- requests. Guests never touch tables directly: every guest action is a function that checks
-- the table code, recomputes prices and allergens from the live menu, and rate-limits.

-- ─── Restaurant settings ────────────────────────────────────────────────────
ALTER TABLE public.restaurants
  ADD COLUMN ordering_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN tax_rate numeric(5,4) NOT NULL DEFAULT 0 CHECK (tax_rate >= 0 AND tax_rate < 0.25),
  ADD COLUMN cuisine text NOT NULL DEFAULT '' CHECK (length(cuisine) <= 60),
  ADD COLUMN listed boolean NOT NULL DEFAULT false,
  ADD COLUMN stripe_account_id text CHECK (stripe_account_id ~ '^acct_[A-Za-z0-9]+$'),
  ADD COLUMN payments_ready boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.restaurants.payments_ready IS 'Set by the server once the Stripe account can take charges. Off means guests pay at the table.';

-- ─── Tables and their QR codes ──────────────────────────────────────────────
CREATE FUNCTION public.new_table_code() RETURNS text LANGUAGE sql VOLATILE SET search_path = '' AS $$
  SELECT substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)
$$;
CREATE TABLE public.restaurant_tables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 20),
  code text NOT NULL UNIQUE DEFAULT public.new_table_code() CHECK (code ~ '^[a-z0-9]{10}$'),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, label),
  UNIQUE (restaurant_id, id)
);
COMMENT ON COLUMN public.restaurant_tables.code IS 'Unguessable code in the table''s QR link (/t/<code>), so nobody can order to a table they are not sitting at.';

-- ─── Diner profiles ─────────────────────────────────────────────────────────
-- Optional. Diners can order without an account; a profile carries their allergies to every restaurant.
CREATE TABLE public.diner_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  allergies text[] NOT NULL DEFAULT '{}' CHECK (public.is_allergen_list(allergies)),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ─── Orders ─────────────────────────────────────────────────────────────────
CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  table_id uuid NOT NULL,
  number int NOT NULL,
  guest_token uuid NOT NULL,
  diner_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  allergies text[] NOT NULL CHECK (public.is_allergen_list(allergies)),
  status text NOT NULL CHECK (status IN ('awaiting_payment','server_check','new','cooking','ready','served','cancelled')),
  payment_status text NOT NULL CHECK (payment_status IN ('unpaid','pay_at_table','paid')),
  subtotal_cents int NOT NULL CHECK (subtotal_cents >= 0),
  tax_cents int NOT NULL CHECK (tax_cents >= 0),
  tip_cents int NOT NULL CHECK (tip_cents >= 0),
  tip_percent int NOT NULL DEFAULT 0 CHECK (tip_percent BETWEEN 0 AND 30),
  total_cents int NOT NULL CHECK (total_cents >= 0),
  refunded_cents int NOT NULL DEFAULT 0 CHECK (refunded_cents >= 0),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 300),
  stripe_session_id text UNIQUE,
  stripe_payment_intent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (restaurant_id, table_id) REFERENCES public.restaurant_tables(restaurant_id, id) ON DELETE CASCADE,
  UNIQUE (restaurant_id, number),
  UNIQUE (restaurant_id, id)
);
CREATE INDEX orders_restaurant_idx ON public.orders(restaurant_id, created_at DESC);
CREATE INDEX orders_guest_idx ON public.orders(guest_token, created_at DESC);

CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL,
  restaurant_id uuid NOT NULL,
  menu_item_id uuid REFERENCES public.menu_items(id) ON DELETE SET NULL,
  name text NOT NULL,
  qty int NOT NULL CHECK (qty BETWEEN 1 AND 20),
  unit_price_cents int NOT NULL CHECK (unit_price_cents >= 0),
  contains text[] NOT NULL CHECK (public.is_allergen_list(contains)),
  may_contain text[] NOT NULL CHECK (public.is_allergen_list(may_contain)),
  check_status text NOT NULL DEFAULT 'none' CHECK (check_status IN ('none','pending','confirmed','removed')),
  checked_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  checked_at timestamptz,
  refund_cents int NOT NULL DEFAULT 0 CHECK (refund_cents >= 0),
  refund_state text NOT NULL DEFAULT 'none' CHECK (refund_state IN ('none','due','done')),
  stripe_refund_id text,
  FOREIGN KEY (restaurant_id, order_id) REFERENCES public.orders(restaurant_id, id) ON DELETE CASCADE
);
CREATE INDEX order_items_order_idx ON public.order_items(order_id);
CREATE INDEX order_items_restaurant_idx ON public.order_items(restaurant_id);

CREATE TABLE public.table_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  table_id uuid NOT NULL,
  guest_token uuid NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 160),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','on_the_way','done','cancelled')),
  handled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (restaurant_id, table_id) REFERENCES public.restaurant_tables(restaurant_id, id) ON DELETE CASCADE
);
CREATE INDEX table_requests_restaurant_idx ON public.table_requests(restaurant_id, created_at DESC);

-- ─── Row-level security: staff read their restaurant; diners read their own profile ──
ALTER TABLE public.restaurant_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diner_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.table_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY member_read ON public.restaurant_tables FOR SELECT TO authenticated USING ((SELECT public.is_member(restaurant_id)));
CREATE POLICY own_read ON public.diner_profiles FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY member_read ON public.orders FOR SELECT TO authenticated USING ((SELECT public.is_member(restaurant_id)));
CREATE POLICY member_read ON public.order_items FOR SELECT TO authenticated USING ((SELECT public.is_member(restaurant_id)));
CREATE POLICY member_read ON public.table_requests FOR SELECT TO authenticated USING ((SELECT public.is_member(restaurant_id)));

-- ─── Live updates ───────────────────────────────────────────────────────────
-- Staff screens listen on kitchen:<restaurant id>; a guest's phone listens on table:<table id>.
-- The payload is empty: listeners refetch through the functions above, which check access.
CREATE FUNCTION public.notify_orders_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE rid uuid; tid uuid;
BEGIN
  rid := CASE WHEN TG_OP = 'DELETE' THEN OLD.restaurant_id ELSE NEW.restaurant_id END;
  IF TG_TABLE_NAME = 'order_items' THEN
    SELECT table_id INTO tid FROM public.orders WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.order_id ELSE NEW.order_id END;
  ELSE
    tid := CASE WHEN TG_OP = 'DELETE' THEN OLD.table_id ELSE NEW.table_id END;
  END IF;
  BEGIN
    PERFORM realtime.send('{}'::jsonb, 'orders_changed', 'kitchen:' || rid::text, false);
    IF tid IS NOT NULL THEN PERFORM realtime.send('{}'::jsonb, 'table_changed', 'table:' || tid::text, false); END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Order notification unavailable';
  END;
  RETURN NULL;
END $$;
CREATE TRIGGER orders_changed AFTER INSERT OR UPDATE OR DELETE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.notify_orders_changed();
CREATE TRIGGER order_items_changed AFTER INSERT OR UPDATE OR DELETE ON public.order_items FOR EACH ROW EXECUTE FUNCTION public.notify_orders_changed();
CREATE TRIGGER table_requests_changed AFTER INSERT OR UPDATE OR DELETE ON public.table_requests FOR EACH ROW EXECUTE FUNCTION public.notify_orders_changed();

-- ─── Guest functions (callable without signing in) ──────────────────────────
-- The menu for one table: restaurant, table and the live allergen menu, or NULL for an unknown code.
CREATE FUNCTION public.table_menu(p_code text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE t public.restaurant_tables%ROWTYPE; r public.restaurants%ROWTYPE;
BEGIN
  SELECT * INTO t FROM public.restaurant_tables WHERE code = lower(btrim(p_code)) AND active;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO r FROM public.restaurants WHERE id = t.restaurant_id;
  RETURN jsonb_build_object(
    'restaurant', jsonb_build_object('id', r.id, 'slug', r.slug, 'name', r.name, 'city', r.city, 'isDemo', r.is_demo,
      'orderingEnabled', r.ordering_enabled, 'taxRate', r.tax_rate, 'cardPayments', r.payments_ready AND NOT r.is_demo),
    'table', jsonb_build_object('id', t.id, 'label', t.label),
    'items', coalesce((SELECT jsonb_agg(to_jsonb(m)) FROM public.guest_menu_live(r.slug) m), '[]'::jsonb));
END $$;

-- Places an order. Prices and allergens come from the live menu, never from the phone.
-- A dish that contains one of the guest's allergens can't be ordered here (the guest asks a server);
-- a dish that only "may contain" one waits for a server to confirm it.
-- p_items: [{"id": "<menu item id>", "qty": 1}, …]
CREATE FUNCTION public.place_order(p_code text, p_guest_token uuid, p_allergies text[], p_items jsonb, p_tip_percent int DEFAULT 0, p_note text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t public.restaurant_tables%ROWTYPE; r public.restaurants%ROWTYPE; line jsonb; m record; v_order uuid; v_number int;
  v_allergies text[]; v_qty int; v_cents int; v_sub int := 0; v_tax int; v_tip int; v_pending boolean := false; v_card boolean;
  v_hit text[]; v_may text[]; v_status text; v_user uuid;
BEGIN
  SELECT * INTO t FROM public.restaurant_tables WHERE code = lower(btrim(p_code)) AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'This table code is not active. Ask a server for help.'; END IF;
  SELECT * INTO r FROM public.restaurants WHERE id = t.restaurant_id;
  IF NOT r.ordering_enabled THEN RAISE EXCEPTION 'This restaurant is not taking orders from the table right now. Ask a server.'; END IF;
  IF p_guest_token IS NULL THEN RAISE EXCEPTION 'Missing guest session'; END IF;
  v_allergies := public.sorted_allergens(coalesce(p_allergies, '{}'));
  IF NOT public.is_allergen_list(v_allergies) THEN RAISE EXCEPTION 'Unsupported allergen'; END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) = 0 OR jsonb_array_length(p_items) > 20 THEN RAISE EXCEPTION 'Add between 1 and 20 dishes'; END IF;
  IF p_tip_percent IS NULL OR p_tip_percent < 0 OR p_tip_percent > 30 THEN RAISE EXCEPTION 'Tip must be between 0 and 30 percent'; END IF;
  IF length(coalesce(p_note, '')) > 300 THEN RAISE EXCEPTION 'Keep the note under 300 characters'; END IF;
  -- Rate limits: a phone can't flood a table or a kitchen.
  IF (SELECT count(*) FROM public.orders WHERE guest_token = p_guest_token AND created_at > now() - interval '1 hour') >= 6
    OR (SELECT count(*) FROM public.orders WHERE table_id = t.id AND created_at > now() - interval '1 hour') >= 20 THEN
    RAISE EXCEPTION 'Too many orders from this table. Ask a server to help.';
  END IF;
  IF NOT coalesce((auth.jwt()->>'is_anonymous')::boolean, false) THEN v_user := auth.uid(); END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(r.id::text, 2));
  SELECT coalesce(max(number), 100) + 1 INTO v_number FROM public.orders WHERE restaurant_id = r.id;
  v_card := r.payments_ready AND NOT r.is_demo;
  v_order := gen_random_uuid();
  INSERT INTO public.orders(id, restaurant_id, table_id, number, guest_token, diner_user_id, allergies, status, payment_status, subtotal_cents, tax_cents, tip_cents, total_cents, note)
  VALUES (v_order, r.id, t.id, v_number, p_guest_token, v_user, v_allergies, 'awaiting_payment', 'unpaid', 0, 0, 0, 0, btrim(coalesce(p_note, '')));

  FOR line IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_qty := CASE WHEN jsonb_typeof(line->'qty') = 'number' THEN (line->>'qty')::int ELSE 0 END;
    IF v_qty < 1 OR v_qty > 20 THEN RAISE EXCEPTION 'Quantities must be between 1 and 20'; END IF;
    SELECT * INTO m FROM public.guest_menu_live(r.slug) g WHERE g.id = public.try_uuid(line->>'id');
    IF m.id IS NULL THEN RAISE EXCEPTION 'A dish in your order is no longer on the menu. Refresh and try again.'; END IF;
    IF m.price IS NULL THEN RAISE EXCEPTION '% can''t be ordered from the table. Ask a server.', m.name; END IF;
    SELECT coalesce(array_agg(a ORDER BY a), '{}') INTO v_hit FROM unnest(m.current_allergens) a WHERE a = ANY(v_allergies);
    IF v_hit <> '{}' THEN RAISE EXCEPTION '% contains %. Ask a server whether it can be made without it.', m.name, array_to_string(v_hit, ' and '); END IF;
    SELECT coalesce(array_agg(a ORDER BY a), '{}') INTO v_may FROM unnest(m.may_contain_allergens) a WHERE a = ANY(v_allergies);
    v_cents := round(m.price * 100)::int;
    v_sub := v_sub + v_cents * v_qty;
    IF v_may <> '{}' THEN v_pending := true; END IF;
    INSERT INTO public.order_items(order_id, restaurant_id, menu_item_id, name, qty, unit_price_cents, contains, may_contain, check_status)
    VALUES (v_order, r.id, m.id, m.name, v_qty, v_cents, m.current_allergens, m.may_contain_allergens, CASE WHEN v_may <> '{}' THEN 'pending' ELSE 'none' END);
  END LOOP;

  v_tax := round(v_sub * r.tax_rate)::int;
  v_tip := round(v_sub * p_tip_percent / 100.0)::int;
  v_status := CASE WHEN v_card THEN 'awaiting_payment' WHEN v_pending THEN 'server_check' ELSE 'new' END;
  UPDATE public.orders SET subtotal_cents = v_sub, tax_cents = v_tax, tip_cents = v_tip, tip_percent = p_tip_percent, total_cents = v_sub + v_tax + v_tip,
    status = v_status, payment_status = CASE WHEN v_card THEN 'unpaid' ELSE 'pay_at_table' END
  WHERE id = v_order;
  RETURN jsonb_build_object('orderId', v_order, 'number', v_number, 'status', v_status, 'cardPayment', v_card, 'totalCents', v_sub + v_tax + v_tip);
END $$;

-- Everything this phone has ordered at this table in the last 12 hours, plus its open call request.
CREATE FUNCTION public.guest_table_status(p_code text, p_guest_token uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE t public.restaurant_tables%ROWTYPE;
BEGIN
  SELECT * INTO t FROM public.restaurant_tables WHERE code = lower(btrim(p_code));
  IF NOT FOUND OR p_guest_token IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'orders', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', o.id, 'number', o.number, 'status', o.status, 'paymentStatus', o.payment_status, 'allergies', o.allergies,
        'subtotalCents', o.subtotal_cents, 'taxCents', o.tax_cents, 'tipCents', o.tip_cents, 'totalCents', o.total_cents, 'refundedCents', o.refunded_cents,
        'tableLabel', t.label,
        'createdAt', o.created_at,
        'items', (SELECT jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'qty', i.qty, 'unitPriceCents', i.unit_price_cents, 'checkStatus', i.check_status, 'mayContain', i.may_contain) ORDER BY i.name)
                  FROM public.order_items i WHERE i.order_id = o.id)) ORDER BY o.created_at DESC)
      FROM public.orders o WHERE o.table_id = t.id AND o.guest_token = p_guest_token AND o.created_at > now() - interval '12 hours'), '[]'::jsonb),
    'request', (SELECT jsonb_build_object('id', q.id, 'reason', q.reason, 'status', q.status, 'createdAt', q.created_at)
      FROM public.table_requests q WHERE q.table_id = t.id AND q.guest_token = p_guest_token AND q.status IN ('open','on_the_way') ORDER BY q.created_at DESC LIMIT 1));
END $$;

-- One open request per phone: calling again updates the reason instead of adding another.
CREATE FUNCTION public.call_server(p_code text, p_guest_token uuid, p_reason text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t public.restaurant_tables%ROWTYPE; existing uuid; v_id uuid;
BEGIN
  SELECT * INTO t FROM public.restaurant_tables WHERE code = lower(btrim(p_code)) AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'This table code is not active'; END IF;
  IF p_guest_token IS NULL OR length(btrim(coalesce(p_reason, ''))) NOT BETWEEN 1 AND 160 THEN RAISE EXCEPTION 'Say briefly what you need'; END IF;
  IF (SELECT count(*) FROM public.table_requests WHERE table_id = t.id AND created_at > now() - interval '1 hour') >= 30 THEN RAISE EXCEPTION 'Too many requests from this table. A server will be over soon.'; END IF;
  SELECT id INTO existing FROM public.table_requests WHERE table_id = t.id AND guest_token = p_guest_token AND status = 'open' ORDER BY created_at DESC LIMIT 1;
  IF existing IS NOT NULL THEN
    UPDATE public.table_requests SET reason = btrim(p_reason), updated_at = now() WHERE id = existing;
    RETURN existing;
  END IF;
  INSERT INTO public.table_requests(restaurant_id, table_id, guest_token, reason) VALUES (t.restaurant_id, t.id, p_guest_token, btrim(p_reason)) RETURNING id INTO v_id;
  RETURN v_id;
END $$;

CREATE FUNCTION public.cancel_call(p_request_id uuid, p_guest_token uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.table_requests SET status = 'cancelled', updated_at = now()
  WHERE id = p_request_id AND guest_token = p_guest_token AND status IN ('open','on_the_way');
END $$;

-- Restaurants that chose to be listed, with each dish's current allergens so the homepage can
-- count safe dishes for a diner. No prices, no ingredient detail.
CREATE FUNCTION public.public_restaurants(p_city text DEFAULT '') RETURNS TABLE(slug text, name text, city text, cuisine text, is_demo boolean, dishes jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.slug, r.name, r.city, r.cuisine, r.is_demo,
    coalesce((SELECT jsonb_agg(jsonb_build_object('contains', m.current_allergens, 'mayContain', m.may_contain_allergens)) FROM public.guest_menu_live(r.slug) m), '[]'::jsonb)
  FROM public.restaurants r
  WHERE r.listed AND (coalesce(btrim(p_city), '') = '' OR r.city ILIKE '%' || btrim(p_city) || '%')
  ORDER BY r.is_demo, r.name
  LIMIT 30
$$;

-- ─── Diner profile ──────────────────────────────────────────────────────────
CREATE FUNCTION public.save_my_allergies(p_allergies text[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL OR coalesce((auth.jwt()->>'is_anonymous')::boolean, false) THEN RAISE EXCEPTION 'Sign in to save your allergies' USING ERRCODE = '42501'; END IF;
  IF NOT public.is_allergen_list(coalesce(p_allergies, '{}')) THEN RAISE EXCEPTION 'Unsupported allergen'; END IF;
  INSERT INTO public.diner_profiles(user_id, allergies) VALUES (auth.uid(), public.sorted_allergens(coalesce(p_allergies, '{}')))
  ON CONFLICT (user_id) DO UPDATE SET allergies = EXCLUDED.allergies, updated_at = now();
END $$;

-- ─── Staff: orders, checks and requests ─────────────────────────────────────
CREATE FUNCTION public.set_order_status(p_order_id uuid, p_status text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o public.orders%ROWTYPE;
BEGIN
  SELECT * INTO o FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  PERFORM public.require_role(o.restaurant_id, ARRAY['owner','manager','staff','demo']);
  IF NOT ((o.status = 'new' AND p_status = 'cooking') OR (o.status = 'cooking' AND p_status = 'ready') OR (o.status = 'ready' AND p_status = 'served')
    OR (p_status = 'cancelled' AND o.status IN ('server_check','new','cooking') AND o.payment_status <> 'paid')) THEN
    RAISE EXCEPTION 'That order can''t move from % to %', o.status, p_status;
  END IF;
  UPDATE public.orders SET status = p_status, updated_at = now() WHERE id = p_order_id;
END $$;

-- A server confirmed a "may contain" dish with the guest (p_safe) or took it off the order.
-- Removing a dish from a card-paid order leaves a refund due, which the server function sends to Stripe.
CREATE FUNCTION public.resolve_order_item(p_item_id uuid, p_safe boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE it public.order_items%ROWTYPE; o public.orders%ROWTYPE; v_rate numeric; v_sub int; v_tax int; v_tip int; v_refund int := 0;
BEGIN
  SELECT * INTO it FROM public.order_items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Dish not found'; END IF;
  SELECT * INTO o FROM public.orders WHERE id = it.order_id FOR UPDATE;
  PERFORM public.require_role(o.restaurant_id, ARRAY['owner','manager','staff','demo']);
  IF it.check_status <> 'pending' THEN RAISE EXCEPTION 'This dish was already checked'; END IF;
  IF o.status <> 'server_check' THEN RAISE EXCEPTION 'This order is not waiting for a check'; END IF;
  IF p_safe THEN
    UPDATE public.order_items SET check_status = 'confirmed', checked_by = auth.uid(), checked_at = now() WHERE id = it.id;
  ELSE
    UPDATE public.order_items SET check_status = 'removed', checked_by = auth.uid(), checked_at = now() WHERE id = it.id;
    -- Recalculate the bill without the removed dishes, so tax and tip round the same way as at ordering.
    SELECT tax_rate INTO v_rate FROM public.restaurants WHERE id = o.restaurant_id;
    SELECT coalesce(sum(unit_price_cents * qty), 0) INTO v_sub FROM public.order_items WHERE order_id = o.id AND check_status <> 'removed';
    v_tax := round(v_sub * v_rate)::int;
    v_tip := round(v_sub * o.tip_percent / 100.0)::int;
    IF o.payment_status = 'paid' THEN
      -- Already charged: refund the difference and keep what was charged on record.
      v_refund := (o.total_cents - o.refunded_cents) - (v_sub + v_tax + v_tip);
      UPDATE public.order_items SET refund_cents = v_refund, refund_state = CASE WHEN v_refund > 0 THEN 'due' ELSE 'none' END WHERE id = it.id;
      UPDATE public.orders SET refunded_cents = refunded_cents + v_refund, updated_at = now() WHERE id = o.id;
    ELSE
      -- Not charged yet: just take it off the bill.
      UPDATE public.orders SET subtotal_cents = v_sub, tax_cents = v_tax, tip_cents = v_tip, total_cents = v_sub + v_tax + v_tip, updated_at = now() WHERE id = o.id;
    END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.order_items WHERE order_id = o.id AND check_status = 'pending') THEN
    UPDATE public.orders SET status = CASE WHEN EXISTS (SELECT 1 FROM public.order_items WHERE order_id = o.id AND check_status <> 'removed') THEN 'new' ELSE 'cancelled' END,
      updated_at = now() WHERE id = o.id;
  END IF;
  RETURN jsonb_build_object('refundCents', v_refund, 'refundDue', v_refund > 0, 'orderId', o.id);
END $$;

CREATE FUNCTION public.mark_paid_at_table(p_order_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o public.orders%ROWTYPE;
BEGIN
  SELECT * INTO o FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  PERFORM public.require_role(o.restaurant_id, ARRAY['owner','manager','staff','demo']);
  IF o.payment_status <> 'pay_at_table' THEN RAISE EXCEPTION 'This order is not waiting for payment at the table'; END IF;
  UPDATE public.orders SET payment_status = 'paid', updated_at = now() WHERE id = p_order_id;
END $$;

CREATE FUNCTION public.update_table_request(p_request_id uuid, p_status text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q public.table_requests%ROWTYPE;
BEGIN
  SELECT * INTO q FROM public.table_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found'; END IF;
  PERFORM public.require_role(q.restaurant_id, ARRAY['owner','manager','staff','demo']);
  IF p_status NOT IN ('on_the_way','done') OR q.status IN ('done','cancelled') THEN RAISE EXCEPTION 'That request is already closed'; END IF;
  UPDATE public.table_requests SET status = p_status, handled_by = auth.uid(), updated_at = now() WHERE id = p_request_id;
END $$;

-- ─── Managers: tables and ordering settings ─────────────────────────────────
CREATE FUNCTION public.save_table(p_restaurant_id uuid, p_table_id uuid, p_label text, p_active boolean DEFAULT true) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  PERFORM public.require_role(p_restaurant_id, ARRAY['owner','manager']);
  IF p_table_id IS NULL THEN
    IF (SELECT count(*) FROM public.restaurant_tables WHERE restaurant_id = p_restaurant_id) >= 200 THEN RAISE EXCEPTION 'Up to 200 tables per restaurant'; END IF;
    INSERT INTO public.restaurant_tables(restaurant_id, label, active) VALUES (p_restaurant_id, btrim(p_label), coalesce(p_active, true)) RETURNING id INTO v_id;
  ELSE
    UPDATE public.restaurant_tables SET label = btrim(p_label), active = coalesce(p_active, true) WHERE id = p_table_id AND restaurant_id = p_restaurant_id RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Table not found'; END IF;
  END IF;
  RETURN v_id;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'A table with that name already exists';
END $$;

-- A new code makes the old printed QR stop working (for a lost or copied code).
CREATE FUNCTION public.new_code_for_table(p_restaurant_id uuid, p_table_id uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_code text;
BEGIN
  PERFORM public.require_role(p_restaurant_id, ARRAY['owner','manager']);
  UPDATE public.restaurant_tables SET code = public.new_table_code() WHERE id = p_table_id AND restaurant_id = p_restaurant_id RETURNING code INTO v_code;
  IF v_code IS NULL THEN RAISE EXCEPTION 'Table not found'; END IF;
  RETURN v_code;
END $$;

CREATE FUNCTION public.delete_table(p_restaurant_id uuid, p_table_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.require_role(p_restaurant_id, ARRAY['owner','manager']);
  IF EXISTS (SELECT 1 FROM public.orders WHERE table_id = p_table_id) THEN RAISE EXCEPTION 'This table has orders on record. Turn it off instead of deleting it.'; END IF;
  DELETE FROM public.restaurant_tables WHERE id = p_table_id AND restaurant_id = p_restaurant_id;
END $$;

CREATE FUNCTION public.update_ordering_settings(p_restaurant_id uuid, p_ordering_enabled boolean, p_tax_rate numeric, p_cuisine text, p_listed boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.require_role(p_restaurant_id, ARRAY['owner','manager']);
  IF p_tax_rate IS NULL OR p_tax_rate < 0 OR p_tax_rate >= 0.25 THEN RAISE EXCEPTION 'Enter a sales tax rate between 0 and 25 percent'; END IF;
  UPDATE public.restaurants SET ordering_enabled = coalesce(p_ordering_enabled, false), tax_rate = p_tax_rate, cuisine = btrim(coalesce(p_cuisine, '')), listed = coalesce(p_listed, false)
  WHERE id = p_restaurant_id AND NOT is_demo;
END $$;

-- ─── Server only (service role): payments ───────────────────────────────────
CREATE FUNCTION public.attach_checkout_session(p_order_id uuid, p_session_id text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.orders SET stripe_session_id = p_session_id, updated_at = now() WHERE id = p_order_id AND status = 'awaiting_payment' AND stripe_session_id IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order is not waiting for payment'; END IF;
END $$;

-- Called from the Stripe webhook once the charge succeeded. Safe to call twice.
CREATE FUNCTION public.mark_order_paid(p_session_id text, p_payment_intent text, p_amount_cents int) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o public.orders%ROWTYPE;
BEGIN
  SELECT * INTO o FROM public.orders WHERE stripe_session_id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No order for this checkout'; END IF;
  IF o.payment_status = 'paid' THEN RETURN o.id; END IF;
  IF p_amount_cents <> o.total_cents THEN RAISE EXCEPTION 'Paid amount does not match the order'; END IF;
  UPDATE public.orders SET payment_status = 'paid', stripe_payment_intent = p_payment_intent, updated_at = now(),
    status = CASE WHEN o.status <> 'awaiting_payment' THEN o.status
                  WHEN EXISTS (SELECT 1 FROM public.order_items WHERE order_id = o.id AND check_status = 'pending') THEN 'server_check' ELSE 'new' END
  WHERE id = o.id;
  RETURN o.id;
END $$;

CREATE FUNCTION public.mark_refund_done(p_item_id uuid, p_refund_id text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.order_items SET refund_state = 'done', stripe_refund_id = p_refund_id WHERE id = p_item_id AND refund_state = 'due';
END $$;

CREATE FUNCTION public.set_stripe_account(p_restaurant_id uuid, p_account_id text, p_ready boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.restaurants SET stripe_account_id = p_account_id, payments_ready = coalesce(p_ready, false) WHERE id = p_restaurant_id AND NOT is_demo;
END $$;

-- Daily job: orders nobody paid for within an hour are cancelled so they never reach a kitchen.
CREATE FUNCTION public.expire_unpaid_orders() RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  UPDATE public.orders SET status = 'cancelled', updated_at = now() WHERE status = 'awaiting_payment' AND created_at < now() - interval '1 hour';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- The nightly demo reset now clears demo orders and requests too.
CREATE OR REPLACE FUNCTION public.reset_demo_restaurants() RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  DELETE FROM public.orders WHERE restaurant_id IN (SELECT id FROM public.restaurants WHERE is_demo);
  DELETE FROM public.table_requests WHERE restaurant_id IN (SELECT id FROM public.restaurants WHERE is_demo);
  DELETE FROM public.substitution_logs WHERE restaurant_id IN (SELECT id FROM public.restaurants WHERE is_demo);
  DELETE FROM public.scan_events WHERE restaurant_id IN (SELECT id FROM public.restaurants WHERE is_demo);
  UPDATE public.ingredients SET active_brand = default_brand, active_allergens = default_allergens, is_substituted = false, updated_at = now()
  WHERE restaurant_id IN (SELECT id FROM public.restaurants WHERE is_demo) AND is_substituted;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- ─── Privileges ─────────────────────────────────────────────────────────────
REVOKE ALL ON public.restaurant_tables, public.diner_profiles, public.orders, public.order_items, public.table_requests FROM anon, authenticated;
GRANT SELECT ON public.restaurant_tables, public.diner_profiles, public.orders, public.order_items, public.table_requests TO authenticated;
GRANT ALL ON public.restaurant_tables, public.diner_profiles, public.orders, public.order_items, public.table_requests TO service_role;

REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
-- Public: anyone at a table, or browsing the homepage.
GRANT EXECUTE ON FUNCTION public.restaurant_public(text), public.guest_menu_live(text), public.table_menu(text),
  public.place_order(text, uuid, text[], jsonb, int, text), public.guest_table_status(text, uuid),
  public.call_server(text, uuid, text), public.cancel_call(uuid, uuid), public.public_restaurants(text) TO anon, authenticated;
-- Helpers used inside row-level policies and constraints, which run as the caller.
GRANT EXECUTE ON FUNCTION public.allergen_list(), public.is_allergen_list(text[]), public.sorted_allergens(text[]), public.jsonb_text_array(jsonb),
  public.try_uuid(text), public.can_see_restaurant(uuid), public.member_role(uuid), public.is_member(uuid), public.can_manage(uuid), public.has_any_membership(),
  public.can_see_alert(public.network_alerts), public.restaurant_today(uuid) TO authenticated;
-- Signed-in actions (each re-checks the caller's role).
GRANT EXECUTE ON FUNCTION public.create_restaurant(text, text, text, text, text), public.update_restaurant(uuid, text, text, text, text),
  public.invite_member(uuid, text, text), public.accept_my_invites(), public.remove_member(uuid, uuid), public.cancel_invite(uuid),
  public.save_ingredient(uuid, uuid, text, text, text, text[], text), public.delete_ingredient(uuid, uuid),
  public.save_menu_item(uuid, uuid, text, text, text, numeric, text[], uuid[]), public.delete_menu_item(uuid, uuid), public.import_menu(uuid, jsonb),
  public.lookup_barcode(uuid, text, uuid), public.pick_known_product(uuid, uuid, uuid), public.recent_products(uuid, int), public.product_library_stats(uuid),
  public.publish_substitution(jsonb), public.end_swap(uuid, text), public.confirm_still_using(uuid, date), public.acknowledge_network_alert(uuid, uuid),
  public.save_my_allergies(text[]), public.set_order_status(uuid, text), public.resolve_order_item(uuid, boolean), public.mark_paid_at_table(uuid),
  public.update_table_request(uuid, text), public.save_table(uuid, uuid, text, boolean), public.new_code_for_table(uuid, uuid), public.delete_table(uuid, uuid),
  public.update_ordering_settings(uuid, boolean, numeric, text, boolean)
TO authenticated;
