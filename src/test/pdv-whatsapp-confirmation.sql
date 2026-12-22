-- Run as one statement; all fixture writes roll back before returning.
DO $$
DECLARE base jsonb; count_jobs integer;
BEGIN
 BEGIN
  CREATE TEMP TABLE pdv_confirmation_fixture(data jsonb);
  INSERT INTO pdv_confirmation_fixture VALUES ('{"orders":[]}');
  CREATE TRIGGER test_confirmation AFTER UPDATE OF data ON pdv_confirmation_fixture
   FOR EACH ROW EXECUTE FUNCTION public.queue_pdv_order_confirmation();
  base=jsonb_build_object('id','test-pdv-confirmation-only','number',1,'source','desktop','status','cozinha','customer','Cliente teste','customerPhone','5511999988776','createdAt',extract(epoch from now())*1000,'payments','[]'::jsonb);
  UPDATE pdv_confirmation_fixture SET data=jsonb_build_object('orders',jsonb_build_array(base));
  SELECT count(*) INTO count_jobs FROM public.whatsapp_jobs WHERE dedup_key='accepted:pdv:test-pdv-confirmation-only';
  IF count_jobs<>1 THEN RAISE EXCEPTION 'New unpaid PDV order must queue once'; END IF;
  UPDATE pdv_confirmation_fixture SET data=jsonb_build_object('orders',jsonb_build_array(base||'{"status":"pronto","note":"edited"}'::jsonb));
  SELECT count(*) INTO count_jobs FROM public.whatsapp_jobs WHERE dedup_key='accepted:pdv:test-pdv-confirmation-only';
  IF count_jobs<>1 THEN RAISE EXCEPTION 'Editing must not queue again'; END IF;
  UPDATE pdv_confirmation_fixture SET data=jsonb_build_object('orders',jsonb_build_array(
   base||jsonb_build_object('id','test-pdv-old','createdAt',0),
   base||jsonb_build_object('id','test-pdv-no-phone','customerPhone',''),
   base||jsonb_build_object('id','test-pdv-catalog','source','catalog'),
   base||jsonb_build_object('id','test-pdv-draft','status','aberta')));
  SELECT count(*) INTO count_jobs FROM public.whatsapp_jobs WHERE dedup_key IN ('accepted:pdv:test-pdv-old','accepted:pdv:test-pdv-no-phone','accepted:pdv:test-pdv-catalog','accepted:pdv:test-pdv-draft');
  IF count_jobs<>0 THEN RAISE EXCEPTION 'Old orders, missing phone, catalog and drafts must not queue'; END IF;
  UPDATE pdv_confirmation_fixture SET data=jsonb_build_object('orders',jsonb_build_array(base||jsonb_build_object('id','test-pdv-draft','status','cozinha')));
  SELECT count(*) INTO count_jobs FROM public.whatsapp_jobs WHERE dedup_key='accepted:pdv:test-pdv-draft';
  IF count_jobs<>1 THEN RAISE EXCEPTION 'Submitting a draft must queue once'; END IF;
  RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='rollback fixtures';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE 'TEST_OK: seven PDV confirmation checks; all fixtures rolled back';
 END;
END $$;