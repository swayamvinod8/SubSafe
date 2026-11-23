CREATE POLICY label_photo_staff_upload ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='label-photos' AND (storage.foldername(name))[1]=auth.uid()::text);
CREATE POLICY label_photo_staff_read ON storage.objects FOR SELECT TO authenticated USING (bucket_id='label-photos');
CREATE POLICY label_photo_owner_delete ON storage.objects FOR DELETE TO authenticated USING (bucket_id='label-photos' AND (storage.foldername(name))[1]=auth.uid()::text);
CREATE UNIQUE INDEX one_active_substitution_per_ingredient ON public.substitution_logs(ingredient_id) WHERE status='ACTIVE';
CREATE OR REPLACE FUNCTION public.publish_substitution(p_ingredient_id uuid,p_brand text,p_text text,p_allergens text[],p_may_contain text[],p_source text,p_photo_path text,p_checked boolean,p_log_id uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE base public.ingredients%ROWTYPE; added text[]; dishes text[];
BEGIN
 IF auth.uid() IS NULL OR coalesce((auth.jwt()->>'is_anonymous')::boolean,false) THEN RAISE EXCEPTION 'Staff sign-in required'; END IF;
 IF p_checked IS DISTINCT FROM true THEN RAISE EXCEPTION 'Check the label before publishing'; END IF;
 IF p_brand IS NULL OR length(trim(p_brand))=0 OR length(p_brand)>200 OR p_text IS NULL OR length(trim(p_text))=0 OR length(p_text)>12000 THEN RAISE EXCEPTION 'Brand and ingredient text are required'; END IF;
 IF p_allergens IS NULL OR p_may_contain IS NULL OR NOT p_allergens <@ ARRAY['Milk','Eggs','Fish','Shellfish','Tree Nuts','Peanuts','Wheat','Soybeans','Sesame']::text[] OR NOT p_may_contain <@ ARRAY['Milk','Eggs','Fish','Shellfish','Tree Nuts','Peanuts','Wheat','Soybeans','Sesame']::text[] OR array_position(p_allergens,NULL) IS NOT NULL OR array_position(p_may_contain,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Unsupported allergen'; END IF;
 IF p_source NOT IN ('PHOTO','DEMO_SAMPLE') OR p_source IS NULL THEN RAISE EXCEPTION 'Invalid source'; END IF;
 IF p_source='PHOTO' AND (p_photo_path IS NULL OR split_part(p_photo_path,'/',1)<>auth.uid()::text OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='label-photos' AND name=p_photo_path)) THEN RAISE EXCEPTION 'The private label photo was not saved'; END IF;
 IF p_source='DEMO_SAMPLE' AND p_photo_path IS NOT NULL THEN RAISE EXCEPTION 'Demo samples cannot claim a photo'; END IF;
 SELECT * INTO base FROM public.ingredients WHERE id=p_ingredient_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Ingredient not found'; END IF;
 IF base.is_substituted OR EXISTS(SELECT 1 FROM public.substitution_logs WHERE ingredient_id=p_ingredient_id AND status='ACTIVE') THEN RAISE EXCEPTION 'Revert the existing active swap first'; END IF;
 SELECT coalesce(array_agg(a ORDER BY a),'{}'::text[]) INTO added FROM (SELECT DISTINCT unnest(p_allergens) a) x WHERE NOT a=ANY(base.default_allergens);
 SELECT coalesce(array_agg(m.name ORDER BY m.name),'{}'::text[]) INTO dishes FROM public.recipe_ingredients r JOIN public.menu_items m ON m.id=r.menu_item_id WHERE r.ingredient_id=p_ingredient_id;
 UPDATE public.ingredients SET active_brand=trim(p_brand),active_allergens=ARRAY(SELECT DISTINCT unnest(p_allergens) ORDER BY 1),is_substituted=true,updated_at=now() WHERE id=p_ingredient_id;
 INSERT INTO public.substitution_logs(id,ingredient_id,scanned_brand,extracted_ingredients,detected_allergens,may_contain_allergens,newly_added_allergens,affected_menu_items,photo_url,source,status) VALUES(p_log_id,p_ingredient_id,trim(p_brand),p_text,p_allergens,p_may_contain,added,dishes,p_photo_path,p_source,'ACTIVE');
 RETURN p_log_id;
END; $$;
REVOKE ALL ON FUNCTION public.publish_substitution(uuid,text,text,text[],text[],text,text,boolean,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.publish_substitution(uuid,text,text,text[],text[],text,text,boolean,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.revert_substitution(p_ingredient_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE base public.ingredients%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR coalesce((auth.jwt()->>'is_anonymous')::boolean,false) THEN RAISE EXCEPTION 'Staff sign-in required'; END IF;
 SELECT * INTO base FROM public.ingredients WHERE id=p_ingredient_id FOR UPDATE;
 IF NOT FOUND OR NOT base.is_substituted THEN RAISE EXCEPTION 'No active swap to revert'; END IF;
 UPDATE public.ingredients SET active_brand=default_brand,active_allergens=default_allergens,is_substituted=false,updated_at=now() WHERE id=p_ingredient_id;
 UPDATE public.substitution_logs SET status='REVERTED',reverted_at=now() WHERE ingredient_id=p_ingredient_id AND status='ACTIVE';
END; $$;
REVOKE ALL ON FUNCTION public.revert_substitution(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.revert_substitution(uuid) TO authenticated;
COMMENT ON COLUMN public.substitution_logs.photo_url IS 'Private label-photos object path, not a public URL. Resolve through authenticated Storage access.';