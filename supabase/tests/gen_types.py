"""Writes src/integrations/supabase/types.ts from a database the migration was applied to.

Use `supabase gen types typescript --linked > src/integrations/supabase/types.ts` once you have the
Supabase CLI; this script produces the same shape for the parts of the schema the app uses.
Usage: python3 supabase/tests/gen_types.py "<psql connection args>" > src/integrations/supabase/types.ts
"""
import json, subprocess, sys

conn = sys.argv[1].split()
def q(sql):
    out = subprocess.run(['psql', *conn, '-At', '-c', sql], capture_output=True, text=True, check=True).stdout.strip()
    return json.loads(out or '[]')

SCALAR = {'uuid': 'string', 'text': 'string', 'date': 'string', 'timestamptz': 'string', 'timestamp with time zone': 'string',
          'int4': 'number', 'int8': 'number', 'numeric': 'number', 'bool': 'boolean', 'jsonb': 'Json', 'void': 'undefined'}
def ts(typ):
    if typ.startswith('_'): return ts(typ[1:]) + '[]'
    return SCALAR.get(typ, 'unknown')

tables = q("""SELECT coalesce(json_agg(t ORDER BY t.name), '[]') FROM (
  SELECT c.relname AS name, (SELECT json_agg(json_build_object('name', a.attname, 'type', ty.typname, 'nullable', NOT a.attnotnull,
    'default', a.atthasdef OR a.attidentity <> '') ORDER BY a.attname) FROM pg_attribute a JOIN pg_type ty ON ty.oid = a.atttypid
    WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped) AS cols
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r') t""")
table_names = {t['name'] for t in tables}

funcs = q("""SELECT coalesce(json_agg(f ORDER BY f.name), '[]') FROM (
  SELECT p.proname AS name, p.proretset AS setof, rt.typname AS ret, rt.typtype AS rettype, rt.typrelid <> 0 AS composite,
    coalesce(p.proargnames, '{}') AS argnames, coalesce(p.proargmodes::text[], '{}') AS argmodes, p.pronargdefaults AS ndefaults,
    (SELECT json_agg(t.typname ORDER BY o.ord) FROM unnest(coalesce(p.proallargtypes, p.proargtypes::oid[])) WITH ORDINALITY o(oid, ord) JOIN pg_type t ON t.oid = o.oid) AS types,
    p.pronargs AS nargs
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace JOIN pg_type rt ON rt.oid = p.prorettype
  WHERE n.nspname = 'public' AND rt.typname <> 'trigger' AND p.prokind = 'f'
    ) f""")

lines = ['export type Json =', '  | string', '  | number', '  | boolean', '  | null', '  | { [key: string]: Json | undefined }', '  | Json[]', '',
         'export type Database = {', '  // Allows to automatically instantiate createClient with right options',
         "  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)", '  __InternalSupabase: {', '    PostgrestVersion: "14.18"', '  }',
         '  public: {', '    Tables: {']
def row_fields(cols, mode):
    out = []
    for c in cols:
        typ = ts(c['type']) + (' | null' if c['nullable'] else '')
        opt = '?' if mode == 'Update' or (mode == 'Insert' and (c['nullable'] or c['default'])) else ''
        out.append(f"          {c['name']}{opt}: {typ}")
    return out
for t in tables:
    lines.append(f"      {t['name']}: {{")
    for mode in ('Row', 'Insert', 'Update'):
        lines += [f'        {mode}: {{', *row_fields(t['cols'], mode), '        }']
    lines += ['        Relationships: []', '      }']
lines += ['    }', '    Views: {', '      [_ in never]: never', '    }', '    Functions: {']
for f in funcs:
    modes = f['argmodes'] or ['i'] * f['nargs']
    names, types = f['argnames'], f['types'] or []
    ins = [(n, ty) for n, ty, m in zip(names, types, modes) if m in ('i', 'b')]
    outs = [(n, ty) for n, ty, m in zip(names, types, modes) if m in ('t', 'o')]
    first_default = len(ins) - f['ndefaults']
    args = '; '.join(f"{n}{'?' if i >= first_default else ''}: {ts(ty)}" for i, (n, ty) in enumerate(ins)) if ins else None
    lines.append(f"      {f['name']}: {{")
    lines.append(f"        Args: {{ {args} }}" if args else '        Args: never')
    if outs:
        lines += ['        Returns: {', *[f'          {n}: {ts(ty)}' for n, ty in outs], '        }[]']
    elif f['composite'] and f['ret'] in table_names:
        cols = next(t['cols'] for t in tables if t['name'] == f['ret'])
        lines += ['        Returns: {', *row_fields(cols, 'Row'), '        }' + ('[]' if f['setof'] else '')]
        lines += ['        SetofOptions: {', '          from: "*"', f'          to: "{f["ret"]}"', f"          isOneToOne: {'false' if f['setof'] else 'true'}",
                  f"          isSetofReturn: {'true' if f['setof'] else 'false'}", '        }']
    else:
        lines.append(f"        Returns: {ts(f['ret'])}{'[]' if f['setof'] else ''}")
    lines.append('      }')
lines += ['    }', '    Enums: {', '      [_ in never]: never', '    }', '    CompositeTypes: {', '      [_ in never]: never', '    }', '  }', '}', '',
  'type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">',
  'type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]', '',
  'export type Tables<T extends keyof DefaultSchema["Tables"]> = DefaultSchema["Tables"][T]["Row"]',
  'export type TablesInsert<T extends keyof DefaultSchema["Tables"]> = DefaultSchema["Tables"][T]["Insert"]',
  'export type TablesUpdate<T extends keyof DefaultSchema["Tables"]> = DefaultSchema["Tables"][T]["Update"]', '']
print('\n'.join(lines))
