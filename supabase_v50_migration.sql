-- Ver.50 migration. Run AFTER supabase_setup.sql in Supabase SQL Editor.
-- Back up existing database before migration. This does not delete ledgers.
DROP POLICY IF EXISTS "read self or linked partner ledger" ON public.ledgers;
DROP POLICY IF EXISTS "read own ledger only" ON public.ledgers;
CREATE POLICY "read own ledger only" ON public.ledgers FOR SELECT TO authenticated USING (user_id=auth.uid());

CREATE OR REPLACE FUNCTION public.partner_category_summary()
RETURNS TABLE(day text, category text, kind text, total numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT e->>'date' AS day, e->>'category' AS category, e->>'type' AS kind,
        sum(CASE WHEN (e->>'amount') ~ '^[0-9]+([.][0-9]+)?$' THEN (e->>'amount')::numeric ELSE 0 END) AS total
 FROM public.profiles p
 JOIN public.ledgers l ON l.user_id=p.partner_id
 CROSS JOIN LATERAL jsonb_array_elements(l.entries) e
 WHERE p.user_id=auth.uid() AND p.partner_id IS NOT NULL
   AND e->>'date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
   AND e->>'type' IN ('expense','income')
 GROUP BY 1,2,3
$$;
REVOKE ALL ON FUNCTION public.partner_category_summary() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.partner_category_summary() TO authenticated;

-- Conditional update protects against accidentally overwriting a newer cloud version.
CREATE OR REPLACE FUNCTION public.save_own_ledger_if_unchanged(expected_at timestamptz,new_entries jsonb,new_balances jsonb)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE current_at timestamptz; new_at timestamptz;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
 IF jsonb_typeof(new_entries)<>'array' OR jsonb_typeof(new_balances)<>'object' THEN RAISE EXCEPTION 'Invalid data'; END IF;
 SELECT updated_at INTO current_at FROM public.ledgers WHERE user_id=auth.uid() FOR UPDATE;
 IF current_at IS DISTINCT FROM expected_at THEN RETURN NULL; END IF;
 new_at=clock_timestamp();
 UPDATE public.ledgers SET entries=new_entries,balances=new_balances,updated_at=new_at WHERE user_id=auth.uid();
 RETURN new_at;
END $$;
REVOKE ALL ON FUNCTION public.save_own_ledger_if_unchanged(timestamptz,jsonb,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_own_ledger_if_unchanged(timestamptz,jsonb,jsonb) TO authenticated;

CREATE TABLE IF NOT EXISTS public.couple_shared (
 pair_key text PRIMARY KEY,
 payload jsonb NOT NULL DEFAULT '{}'::jsonb,
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT shared_payload_object CHECK (jsonb_typeof(payload)='object')
);
ALTER TABLE public.couple_shared ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.couple_shared FROM anon;
GRANT SELECT,INSERT,UPDATE ON public.couple_shared TO authenticated;
-- Key is the two linked UUIDs sorted lexicographically. Both members can edit shared goals and settlements.
CREATE OR REPLACE FUNCTION public.is_linked_pair(pair text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.profiles p
 WHERE p.user_id=auth.uid() AND p.partner_id IS NOT NULL
 AND pair=(LEAST(p.user_id::text,p.partner_id::text)||'_'||GREATEST(p.user_id::text,p.partner_id::text)))
$$;
REVOKE ALL ON FUNCTION public.is_linked_pair(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.is_linked_pair(text) TO authenticated;
DROP POLICY IF EXISTS "couple read" ON public.couple_shared;
DROP POLICY IF EXISTS "couple insert" ON public.couple_shared;
DROP POLICY IF EXISTS "couple update" ON public.couple_shared;
CREATE POLICY "couple read" ON public.couple_shared FOR SELECT TO authenticated USING (public.is_linked_pair(pair_key));
CREATE POLICY "couple insert" ON public.couple_shared FOR INSERT TO authenticated WITH CHECK (public.is_linked_pair(pair_key));
CREATE POLICY "couple update" ON public.couple_shared FOR UPDATE TO authenticated USING (public.is_linked_pair(pair_key)) WITH CHECK (public.is_linked_pair(pair_key));
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='couple_shared') THEN
 ALTER PUBLICATION supabase_realtime ADD TABLE public.couple_shared;
 END IF;
END $$;
