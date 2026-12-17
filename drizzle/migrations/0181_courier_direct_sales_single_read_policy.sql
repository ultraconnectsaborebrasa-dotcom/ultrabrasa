DROP POLICY "Managers read courier direct sales" ON public.courier_direct_sales;
DROP POLICY "Courier reads own direct sales" ON public.courier_direct_sales;
CREATE POLICY "Staff and own courier read direct sales" ON public.courier_direct_sales FOR SELECT TO authenticated
 USING((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'cashier')) OR (user_id=(select auth.uid()) AND (select public.has_role((select auth.uid()),'courier'))));