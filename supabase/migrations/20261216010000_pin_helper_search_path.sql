-- Pin search_path on the small helper functions too (Supabase linter 0011). They only use
-- built-ins or schema-qualified names, so an empty search_path is safe.
ALTER FUNCTION public.allergen_list() SET search_path = '';
ALTER FUNCTION public.is_allergen_list(text[]) SET search_path = '';
ALTER FUNCTION public.sorted_allergens(text[]) SET search_path = '';
ALTER FUNCTION public.jsonb_text_array(jsonb) SET search_path = '';
ALTER FUNCTION public.normalize_product_key(text, text) SET search_path = '';
ALTER FUNCTION public.try_uuid(text) SET search_path = '';
