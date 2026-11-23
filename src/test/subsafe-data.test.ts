import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// Check the actual schema/seed contract, not a parallel UI fixture.
const sql = readFileSync('drizzle/migrations/0000_subsafe_schema_and_seed.sql', 'utf8');
describe('SubSafe database rules', () => {
  it('seeds six original ingredients and eight concrete menu prices', () => {
    for (const value of ["'House Teriyaki Glaze'", "'Brioche Burger Bun'", "'Neutral Frying Oil'", "'Crispy Coating Mix'", "'House Vinaigrette'", "'Stir Fry Finishing Sauce'"]) expect(sql).toContain(value);
    const prices = { 'Teriyaki Chicken Bowl': '15.50', 'Crispy Glazed Wings': '14.00', 'Sonoran Smash Burger': '16.50', 'Crispy Chicken Sandwich': '15.00', 'Street Wok Fried Rice': '13.50', 'Chicken Lettuce Wraps': '12.50', 'Harvest Crunch Salad': '13.00', 'Crispy Calamari Bites': '14.50' };
    for (const [name, price] of Object.entries(prices)) expect(sql).toMatch(new RegExp(`\\('${name}',[^\\n]+,${price.replace('.', '\\.')},`));
  });
  it('links the teriyaki glaze to exactly four dishes', () => {
    const links = [...sql.matchAll(/\('([^']+)','House Teriyaki Glaze'\)/g)].map(m => m[1]);
    expect(links).toEqual(['Teriyaki Chicken Bowl', 'Crispy Glazed Wings', 'Street Wok Fried Rice', 'Chicken Lettuce Wraps']);
  });
  it('derives allergens from static and active records with deduplication', () => {
    expect(sql).toContain('SELECT DISTINCT a');
    expect(sql).toContain('unnest(m.static_allergens)');
    expect(sql).toContain('unnest(i.active_allergens)');
  });
  it('has no anonymous table or write access and leaves swaps unimplemented', () => {
    expect(sql).not.toMatch(/GRANT[^;]+ON public\.(ingredients|menu_items|recipe_ingredients|substitution_logs) TO anon/);
    expect(sql).not.toMatch(/CREATE POLICY[^;]+FOR (INSERT|UPDATE|ALL)/);
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.guest_menu() TO anon,authenticated,service_role');
  });
  it('makes every seed insert safe to rerun', () => {
    expect(sql.match(/INSERT INTO public\./g)).toHaveLength(3);
    expect(sql.match(/ON CONFLICT[^;]*DO NOTHING/g)).toHaveLength(3);
  });
  it('allows only the nine normalized allergens', () => {
    const allowed = "ARRAY['Milk','Eggs','Fish','Shellfish','Tree Nuts','Peanuts','Wheat','Soybeans','Sesame']::text[]";
    expect(sql.match(/CHECK\([^)]*allergens <@ ARRAY/g)).toHaveLength(6);
    expect(sql.split(allowed).length - 1).toBe(6);
  });
});