CREATE TABLE public.known_products (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 brand_and_product text NOT NULL,
 normalized_key text NOT NULL UNIQUE,
 brand text NOT NULL,
 product text NOT NULL,
 extracted_ingredients text NOT NULL,
 detected_allergens text[] NOT NULL DEFAULT '{}',
 may_contain_allergens text[] NOT NULL DEFAULT '{}',
 times_seen int NOT NULL DEFAULT 1 CHECK(times_seen>=1),
 first_seen_at timestamptz NOT NULL DEFAULT now(),
 last_seen_at timestamptz NOT NULL DEFAULT now(),
 last_photo_url text,
 CHECK(normalized_key=lower(btrim(brand || ' ' || product))),
 CHECK(detected_allergens <@ ARRAY['Milk','Eggs','Fish','Shellfish','Tree Nuts','Peanuts','Wheat','Soybeans','Sesame']::text[]),
 CHECK(may_contain_allergens <@ ARRAY['Milk','Eggs','Fish','Shellfish','Tree Nuts','Peanuts','Wheat','Soybeans','Sesame']::text[])
);
GRANT SELECT ON public.known_products TO authenticated;
GRANT ALL ON public.known_products TO service_role;
ALTER TABLE public.known_products ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON public.known_products FOR SELECT TO authenticated USING ((SELECT public.has_staff_access()));
CREATE INDEX known_products_recent ON public.known_products(last_seen_at DESC,id);
COMMENT ON COLUMN public.known_products.last_photo_url IS 'Private label-photos object path, never a public URL or signed URL.';
CREATE TABLE public.product_library_events (
 id uuid PRIMARY KEY,
 product_id uuid NOT NULL REFERENCES public.known_products(id),
 user_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('AI_SCAN','INSTANT_MATCH')),
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.product_library_events TO authenticated;
GRANT ALL ON public.product_library_events TO service_role;
ALTER TABLE public.product_library_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON public.product_library_events FOR SELECT TO authenticated USING ((SELECT public.has_staff_access()));
CREATE FUNCTION public.record_known_product(p_result jsonb,p_photo_path text,p_user_id uuid,p_event_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE previous public.known_products%ROWTYPE; saved public.known_products%ROWTYPE; k text; display text; existing_event public.product_library_events%ROWTYPE;
BEGIN
 IF nullif(btrim(p_result->>'brand'),'') IS NULL OR nullif(btrim(p_result->>'product'),'') IS NULL THEN RETURN NULL; END IF;
 display:=btrim((p_result->>'brand') || ' ' || (p_result->>'product')); k:=lower(display);
 PERFORM pg_advisory_xact_lock(hashtextextended(k,0));
 SELECT * INTO existing_event FROM public.product_library_events WHERE id=p_event_id;
 IF FOUND THEN
  IF existing_event.user_id<>p_user_id OR existing_event.kind<>'AI_SCAN' THEN RAISE EXCEPTION 'Invalid scan event'; END IF;
  SELECT * INTO saved FROM public.known_products WHERE id=existing_event.product_id;
  RETURN jsonb_build_object('product',to_jsonb(saved),'matched',true,'previousDetected',saved.detected_allergens,'previousMayContain',saved.may_contain_allergens);
 END IF;
 SELECT * INTO previous FROM public.known_products WHERE normalized_key=k;
 INSERT INTO public.known_products(brand_and_product,normalized_key,brand,product,extracted_ingredients,detected_allergens,may_contain_allergens,last_photo_url)
 VALUES(display,k,btrim(p_result->>'brand'),btrim(p_result->>'product'),p_result->>'ingredientText',ARRAY(SELECT jsonb_array_elements_text(p_result->'detectedAllergens')),ARRAY(SELECT jsonb_array_elements_text(p_result->'mayContainAllergens')),p_photo_path)
 ON CONFLICT(normalized_key) DO UPDATE SET brand_and_product=EXCLUDED.brand_and_product,brand=EXCLUDED.brand,product=EXCLUDED.product,extracted_ingredients=EXCLUDED.extracted_ingredients,detected_allergens=EXCLUDED.detected_allergens,may_contain_allergens=EXCLUDED.may_contain_allergens,times_seen=known_products.times_seen+1,last_seen_at=now(),last_photo_url=EXCLUDED.last_photo_url
 RETURNING * INTO saved;
 INSERT INTO public.product_library_events(id,product_id,user_id,kind) VALUES(p_event_id,saved.id,p_user_id,'AI_SCAN');
 RETURN jsonb_build_object('product',to_jsonb(saved),'matched',previous.id IS NOT NULL,'previousDetected',coalesce(previous.detected_allergens,'{}'::text[]),'previousMayContain',coalesce(previous.may_contain_allergens,'{}'::text[]));
END; $$;
REVOKE ALL ON FUNCTION public.record_known_product(jsonb,text,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_known_product(jsonb,text,uuid,uuid) TO service_role;
CREATE FUNCTION public.pick_known_product(p_product_id uuid,p_event_id uuid) RETURNS public.known_products LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE saved public.known_products%ROWTYPE; existing_event public.product_library_events%ROWTYPE;
BEGIN
 IF NOT public.has_staff_access() THEN RAISE EXCEPTION 'Approved staff access required'; END IF;
 SELECT * INTO saved FROM public.known_products WHERE id=p_product_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Product unavailable'; END IF;
 SELECT * INTO existing_event FROM public.product_library_events WHERE id=p_event_id;
 IF FOUND AND (existing_event.product_id<>p_product_id OR existing_event.user_id<>auth.uid() OR existing_event.kind<>'INSTANT_MATCH') THEN RAISE EXCEPTION 'Invalid selection event'; END IF;
 INSERT INTO public.product_library_events(id,product_id,user_id,kind) VALUES(p_event_id,p_product_id,auth.uid(),'INSTANT_MATCH') ON CONFLICT(id) DO NOTHING;
 RETURN saved;
END; $$;
REVOKE ALL ON FUNCTION public.pick_known_product(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pick_known_product(uuid,uuid) TO authenticated;
CREATE FUNCTION public.product_library_stats() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_staff_access() THEN RAISE EXCEPTION 'Approved staff access required'; END IF;
 RETURN jsonb_build_object('productCount',(SELECT count(*) FROM public.known_products),'aiScans',(SELECT count(*) FROM public.product_library_events WHERE kind='AI_SCAN'),'instantMatches',(SELECT count(*) FROM public.product_library_events WHERE kind='INSTANT_MATCH'));
END; $$;
REVOKE ALL ON FUNCTION public.product_library_stats() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.product_library_stats() TO authenticated;
ALTER TABLE public.substitution_logs DROP CONSTRAINT substitution_logs_source_check;
ALTER TABLE public.substitution_logs ADD CONSTRAINT substitution_logs_source_check CHECK(source IN ('PHOTO','DEMO_SAMPLE','KNOWN_PRODUCT'));
CREATE OR REPLACE FUNCTION public.publish_review(p_review jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE saved_id uuid;
BEGIN
 IF p_review->>'source'='KNOWN_PRODUCT' THEN
  RETURN public.publish_known_review(p_review);
 END IF;
 RETURN public.publish_substitution((p_review->>'ingredientId')::uuid,p_review->>'brand',p_review->>'ingredientText',ARRAY(SELECT jsonb_array_elements_text(p_review->'detectedAllergens')),ARRAY(SELECT jsonb_array_elements_text(p_review->'mayContainAllergens')),p_review->>'source',p_review->>'photoPath',(p_review->>'checked')::boolean,(p_review->>'logId')::uuid);
END; $$;
CREATE FUNCTION public.publish_known_review(p_review jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE saved_id uuid;
BEGIN
 IF NOT public.has_staff_access() THEN RAISE EXCEPTION 'Approved staff access required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.known_products WHERE id=(p_review->>'knownProductId')::uuid) OR p_review->>'photoPath' IS NOT NULL THEN RAISE EXCEPTION 'Invalid library product'; END IF;
 saved_id:=public.publish_substitution((p_review->>'ingredientId')::uuid,p_review->>'brand',p_review->>'ingredientText',ARRAY(SELECT jsonb_array_elements_text(p_review->'detectedAllergens')),ARRAY(SELECT jsonb_array_elements_text(p_review->'mayContainAllergens')),'DEMO_SAMPLE',NULL,(p_review->>'checked')::boolean,(p_review->>'logId')::uuid);
 UPDATE public.substitution_logs SET source='KNOWN_PRODUCT' WHERE id=saved_id;
 RETURN saved_id;
END; $$;
REVOKE ALL ON FUNCTION public.publish_known_review(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.publish_known_review(jsonb) TO authenticated;