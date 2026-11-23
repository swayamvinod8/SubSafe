CREATE FUNCTION public.guest_menu_live() RETURNS TABLE(id uuid,name text,category text,description text,price numeric,current_allergens text[],has_substitution boolean,added_allergens text[],may_contain_allergens text[],last_updated timestamptz) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
SELECT g.*,
ARRAY(SELECT DISTINCT a FROM public.recipe_ingredients r JOIN public.ingredients i ON i.id=r.ingredient_id JOIN public.substitution_logs l ON l.ingredient_id=i.id AND l.status='ACTIVE' CROSS JOIN LATERAL unnest(l.newly_added_allergens) a WHERE r.menu_item_id=g.id AND i.is_substituted ORDER BY a),
ARRAY(SELECT DISTINCT a FROM public.recipe_ingredients r JOIN public.ingredients i ON i.id=r.ingredient_id JOIN public.substitution_logs l ON l.ingredient_id=i.id AND l.status='ACTIVE' CROSS JOIN LATERAL unnest(l.may_contain_allergens) a WHERE r.menu_item_id=g.id AND i.is_substituted ORDER BY a),
(SELECT max(updated_at) FROM public.ingredients)
FROM public.guest_menu() g;
$$;
REVOKE ALL ON FUNCTION public.guest_menu_live() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guest_menu_live() TO anon,authenticated,service_role;
CREATE FUNCTION public.notify_guest_menu_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  BEGIN
    PERFORM realtime.send('{}'::jsonb, 'menu_changed', 'guest-menu', false);
  EXCEPTION WHEN OTHERS THEN
    -- Notifications must not prevent an atomic staff transaction; clients poll as backup.
    RAISE WARNING 'Guest menu notification unavailable';
  END;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_guest_menu_changed() FROM PUBLIC;
CREATE TRIGGER guest_menu_ingredient_changed AFTER INSERT OR UPDATE OR DELETE ON public.ingredients FOR EACH STATEMENT EXECUTE FUNCTION public.notify_guest_menu_changed();
CREATE TRIGGER guest_menu_log_changed AFTER INSERT OR UPDATE OR DELETE ON public.substitution_logs FOR EACH STATEMENT EXECUTE FUNCTION public.notify_guest_menu_changed();
CREATE TRIGGER guest_menu_dish_changed AFTER INSERT OR UPDATE OR DELETE ON public.menu_items FOR EACH STATEMENT EXECUTE FUNCTION public.notify_guest_menu_changed();
CREATE TRIGGER guest_menu_recipe_changed AFTER INSERT OR UPDATE OR DELETE ON public.recipe_ingredients FOR EACH STATEMENT EXECUTE FUNCTION public.notify_guest_menu_changed();