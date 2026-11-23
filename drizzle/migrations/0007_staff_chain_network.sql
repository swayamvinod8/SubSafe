CREATE TABLE public.locations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, city text NOT NULL,
 distributor_route text NOT NULL, is_live boolean NOT NULL DEFAULT false
);
GRANT SELECT ON public.locations TO authenticated;
GRANT ALL ON public.locations TO service_role;
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON public.locations FOR SELECT TO authenticated USING ((SELECT public.has_staff_access()));
CREATE UNIQUE INDEX one_live_network_location ON public.locations (is_live) WHERE is_live;
CREATE TABLE public.network_alerts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), from_location_id uuid NOT NULL REFERENCES public.locations(id),
 product_name text NOT NULL, base_ingredient text NOT NULL, new_allergens text[] NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now(), acknowledged_location_ids uuid[] NOT NULL DEFAULT '{}',
 substitution_log_id uuid NOT NULL UNIQUE REFERENCES public.substitution_logs(id) ON DELETE CASCADE,
 resolved_at timestamptz
);
GRANT SELECT ON public.network_alerts TO authenticated;
GRANT ALL ON public.network_alerts TO service_role;
ALTER TABLE public.network_alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_read ON public.network_alerts FOR SELECT TO authenticated USING ((SELECT public.has_staff_access()));
CREATE FUNCTION public.sync_network_alert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE origin_id uuid; ingredient_name text;
BEGIN
 IF TG_OP='INSERT' AND NEW.status='ACTIVE' THEN
  SELECT id INTO origin_id FROM public.locations WHERE is_live;
  IF origin_id IS NULL THEN RAISE EXCEPTION 'Live network location unavailable'; END IF;
  SELECT name INTO ingredient_name FROM public.ingredients WHERE id=NEW.ingredient_id;
  INSERT INTO public.network_alerts(from_location_id,product_name,base_ingredient,new_allergens,created_at,substitution_log_id)
  VALUES(origin_id,NEW.scanned_brand,ingredient_name,NEW.newly_added_allergens,NEW.created_at,NEW.id);
 ELSIF TG_OP='UPDATE' AND NEW.status='REVERTED' AND OLD.status='ACTIVE' THEN
  UPDATE public.network_alerts SET resolved_at=coalesce(NEW.reverted_at,now()) WHERE substitution_log_id=NEW.id;
 END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.sync_network_alert() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sync_network_alert() TO service_role;
CREATE TRIGGER substitution_network_alert AFTER INSERT OR UPDATE OF status ON public.substitution_logs FOR EACH ROW EXECUTE FUNCTION public.sync_network_alert();
CREATE FUNCTION public.acknowledge_network_alert(p_alert_id uuid,p_location_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE alert public.network_alerts%ROWTYPE;
BEGIN
 IF NOT public.has_staff_access() THEN RAISE EXCEPTION 'Approved staff access required'; END IF;
 SELECT * INTO alert FROM public.network_alerts WHERE id=p_alert_id FOR UPDATE;
 IF NOT FOUND OR alert.resolved_at IS NOT NULL THEN RAISE EXCEPTION 'Alert is unavailable or resolved'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.locations target JOIN public.locations origin ON origin.id=alert.from_location_id WHERE target.id=p_location_id AND NOT target.is_live AND target.id<>origin.id AND target.distributor_route=origin.distributor_route) THEN RAISE EXCEPTION 'Location is not on this route'; END IF;
 UPDATE public.network_alerts SET acknowledged_location_ids=ARRAY(SELECT DISTINCT unnest(acknowledged_location_ids || ARRAY[p_location_id])) WHERE id=p_alert_id;
END; $$;
REVOKE ALL ON FUNCTION public.acknowledge_network_alert(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.acknowledge_network_alert(uuid,uuid) TO authenticated,service_role;