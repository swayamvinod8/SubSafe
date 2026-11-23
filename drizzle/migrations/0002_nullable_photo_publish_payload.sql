CREATE OR REPLACE FUNCTION public.publish_review(p_review jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
 RETURN public.publish_substitution((p_review->>'ingredientId')::uuid,p_review->>'brand',p_review->>'ingredientText',ARRAY(SELECT jsonb_array_elements_text(p_review->'detectedAllergens')),ARRAY(SELECT jsonb_array_elements_text(p_review->'mayContainAllergens')),p_review->>'source',p_review->>'photoPath',(p_review->>'checked')::boolean,(p_review->>'logId')::uuid);
END; $$;
REVOKE ALL ON FUNCTION public.publish_review(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.publish_review(jsonb) TO authenticated;