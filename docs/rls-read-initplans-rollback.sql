-- Rollback only if this optimization was applied. Preserve role/command.
ALTER POLICY delivery_read ON public.delivery_orders USING (public.has_role(auth.uid(),'admin'::public.app_role));
ALTER POLICY receipts_staff_read ON public.payment_receipts USING (public.wa_staff());
ALTER POLICY "admins read wa msg" ON public.whatsapp_messages USING (public.has_role(auth.uid(),'admin'::public.app_role));
ALTER POLICY "cashier read wa msg" ON public.whatsapp_messages USING (public.has_role(auth.uid(),'cashier'::public.app_role));
