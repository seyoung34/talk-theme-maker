-- Local only, after db reset. Run with ON_ERROR_STOP=1.
begin;
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111'), ('22222222-2222-4222-8222-222222222222');
set local role service_role;
do $$
declare
  u uuid := '11111111-1111-4111-8111-111111111111';
  payment uuid;
  a uuid;
  b uuid;
  sku text := 'talktheme_credit_5';
begin
  insert into public.play_users(user_id) values (u) returning app_user_id into a;
  insert into public.play_users(user_id) values ('22222222-2222-4222-8222-222222222222') returning app_user_id into b;
  insert into public.credit_balances(user_id, balance) values (u,0) on conflict (user_id) do update set balance = 0;
  -- Groble-only resolution must still clear the hold.
  insert into public.payments(user_id, order_id, provider, amount, credits, status)
    values (u, 'play-test-alone', 'groble', 100, 1, 'paid') returning id into payment;
  assert private.apply_groble_refund(payment,100,false,now()) = 'review_required';
  update public.credit_balances set balance = 1 where user_id = u;
  assert private.apply_groble_refund(payment,100,false,now()) = 'processed';
  assert (select not billing_hold and billing_hold_payment_id is null from public.credit_balances where user_id = u);

  insert into public.payments(user_id, order_id, provider, amount, credits, status)
    values (u, 'play-test-joint', 'groble', 100, 1, 'paid') returning id into payment;

  assert public.apply_play_purchase('SANDBOX','ignore','app',null,null,null,null,null,null,'test') = 'ignored';
  assert public.apply_play_purchase('SANDBOX','ignore','app','x',a,sku,50,'KRW','purchase') = 'duplicate';
  assert public.apply_play_purchase('SANDBOX','0','app','x',gen_random_uuid(),sku,50,'KRW','purchase') = 'review';
  assert (select reason_code = 'unknown_user' and transaction_id = 'x' and product_id = sku
    from public.billing_provider_events where event_id = '0');
  insert into private.account_deletion_jobs(user_id) values (u);
  assert public.apply_play_purchase('SANDBOX','1','app','x',a,sku,50,'KRW','purchase') = 'review';
  assert (select reason_code = 'account_deleting' and app_user_id = a from public.billing_provider_events where event_id = '1');
  assert not exists (select 1 from public.play_purchases where user_id = u);
  assert (select balance = 0 and not billing_hold from public.credit_balances where user_id = u);
  delete from private.account_deletion_jobs where user_id = u;

  -- Force balance overflow after the ledger insert. Settlement must roll back and be replayable.
  update public.credit_balances set balance = 2147483647 where user_id = u;
  assert public.apply_play_purchase('SANDBOX','1','app','x',a,sku,50,'KRW','purchase') = 'error';
  assert (select state = 'error' and last_error = 'settlement_failed' from public.billing_provider_events where event_id = '1');
  assert not exists (select 1 from public.credit_ledger where user_id = u and reason = 'play_purchase');
  update public.credit_balances set balance = 0 where user_id = u;
  assert public.apply_play_purchase('SANDBOX','1','app','x',a,sku,50,'KRW','purchase') = 'processed';
  assert public.apply_play_purchase('SANDBOX','1','app','y',a,sku,50,'KRW','purchase') = 'duplicate';
  assert public.apply_play_purchase('SANDBOX','2','app','x',a,sku,50,'KRW','purchase') = 'duplicate';
  assert public.apply_play_purchase('SANDBOX','3','app','x',b,sku,50,'KRW','refund') = 'review';
  assert public.apply_play_purchase('SANDBOX','4','app','x',a,sku,25,'KRW','refund') = 'review';
  assert (select balance = 5 from public.credit_balances where user_id = u);
  assert public.apply_play_purchase('SANDBOX','5','app','x',a,sku,null,null,null,'unverified_cancel_reason') = 'review';
  assert (select state = 'review' and reason_code = 'unverified_cancel_reason' and app_user_id = a
    and transaction_id = 'x' and product_id = sku from public.billing_provider_events where event_id = '5');
  assert public.apply_play_purchase('SANDBOX','5','app','x',a,sku,50,'KRW','refund') = 'processed';
  assert (select state = 'processed' and reason_code is null from public.billing_provider_events where event_id = '5');
  assert public.apply_play_purchase('SANDBOX','6','app','x',a,sku,50,'KRW','refund') = 'duplicate';
  assert public.apply_play_purchase('SANDBOX','7','app','y',a,sku,50,'KRW','refund') = 'processed';
  assert public.apply_play_purchase('SANDBOX','8','app','y',a,sku,50,'KRW','purchase') = 'duplicate';
  assert (select balance = 0 and not billing_hold from public.credit_balances where user_id = u);
  assert public.apply_play_purchase('SANDBOX','9','app','z',a,sku,50,'KRW','purchase') = 'processed';
  update public.credit_balances set balance = 2 where user_id = u;
  insert into private.account_deletion_jobs(user_id) values (u);
  assert public.apply_play_purchase('SANDBOX','10','app','z',a,sku,50,'KRW','refund') = 'review';
  assert (select reason_code = 'account_deleting' from public.billing_provider_events where event_id = '10');
  assert (select balance = 2 and not billing_hold from public.credit_balances where user_id = u);
  assert (select state = 'granted' and reversed_at is null from public.play_purchases where transaction_id = 'z');
  delete from private.account_deletion_jobs where user_id = u;
  assert public.apply_play_purchase('SANDBOX','10','app','z',a,sku,50,'KRW','refund') = 'processed';
  assert (select balance = 0 and billing_hold from public.credit_balances where user_id = u);
  assert (select unrecovered_units = 3 from public.play_purchases where transaction_id = 'z');
  assert (select count(*) = 4 and sum(amount) = 3 from public.credit_ledger where user_id = u and reason like 'play_%');
  assert private.apply_groble_refund(payment,100,false,now()) = 'review_required';
  update public.credit_balances set balance = 1 where user_id = u;
  assert private.apply_groble_refund(payment,100,false,now()) = 'processed';
  assert (select billing_hold and billing_hold_reason = 'play_refund_shortfall' and billing_hold_payment_id is null
    and balance = 0 from public.credit_balances where user_id = u);
  update public.credit_balances set billing_hold_reason = 'other' where user_id = u;
  perform public.apply_play_purchase('SANDBOX','11','app','w',a,sku,50,'KRW','purchase');
  update public.credit_balances set balance = 0 where user_id = u;
  perform public.apply_play_purchase('SANDBOX','12','app','w',a,sku,50,'KRW','refund');
  assert (select billing_hold and billing_hold_reason = 'other' from public.credit_balances where user_id = u);
  assert (select unrecovered_units = 5 from public.play_purchases where transaction_id = 'w');
end;
$$;
set constraints all immediate;
rollback;
