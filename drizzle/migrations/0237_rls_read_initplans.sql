-- Same SELECT policies and same role predicates; only cache row-independent checks per statement.
-- Abort without any partial changes if the existing policy definitions differ.
DO $$
DECLARE bad integer;
BEGIN
 SELECT count(*) INTO bad FROM (VALUES
 ('delivery_orders','delivery_read','has_role(auth.uid(), ''admin''::app_role)'),
 ('payment_receipts','receipts_staff_read','wa_staff()'),
 ('whatsapp_messages','admins read wa msg','has_role(auth.uid(), ''admin''::app_role)'),
 ('whatsapp_messages','cashier read wa msg','has_role(auth.uid(), ''cashier''::app_role)')
 ) AS expected(t,p,q)
 LEFT JOIN pg_policies actual ON actual.schemaname='public' AND actual.tablename=expected.t AND actual.policyname=expected.p
 WHERE actual.qual IS DISTINCT FROM expected.q OR actual.cmd IS DISTINCT FROM 'SELECT'
 OR actual.roles IS DISTINCT FROM ARRAY['authenticated']::name[] OR actual.permissive IS DISTINCT FROM 'PERMISSIVE'
 OR actual.with_check IS NOT NULL;
 IF bad<>0 THEN RAISE EXCEPTION 'Existing read policy differs; abort RLS optimization'; END IF;
END $$;
--> statement-breakpoint
ALTER POLICY delivery_read ON public.delivery_orders USING ((SELECT public.has_role(auth.uid(),'admin'::public.app_role)));
--> statement-breakpoint
ALTER POLICY receipts_staff_read ON public.payment_receipts USING ((SELECT public.wa_staff()));
--> statement-breakpoint
ALTER POLICY "admins read wa msg" ON public.whatsapp_messages USING ((SELECT public.has_role(auth.uid(),'admin'::public.app_role)));
--> statement-breakpoint
ALTER POLICY "cashier read wa msg" ON public.whatsapp_messages USING ((SELECT public.has_role(auth.uid(),'cashier'::public.app_role)));
