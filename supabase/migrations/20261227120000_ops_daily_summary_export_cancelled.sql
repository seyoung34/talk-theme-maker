-- 사용자 취소(status='failed', error_code='build_cancelled')를 일일 요약의 export 실패에서 빼고
-- exports_cancelled로 따로 센다. admin_export_diagnostics와 같은 분류다.
-- 반환 열이 늘어 create or replace를 쓸 수 없다. 새 열은 끝에 붙여 기존 호출부는 그대로 동작한다.
begin;

drop function public.get_ops_daily_summary(timestamptz, timestamptz);

create function public.get_ops_daily_summary(
  p_start timestamptz,
  p_end timestamptz
)
returns table (
  signups bigint,
  payments_paid bigint,
  payments_paid_amount bigint,
  payment_failures bigint,
  refunds_count bigint,
  refunds_amount bigint,
  refunds_review_required bigint,
  exports_succeeded bigint,
  exports_failed bigint,
  exports_pending bigint,
  new_inquiries bigint,
  open_inquiries bigint,
  p1_issues bigint,
  p2_issues bigint,
  dead_letter_notifications bigint,
  exports_cancelled bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  if p_start is null or p_end is null or p_start >= p_end then
    raise exception 'invalid_ops_summary_range';
  end if;

  return query
  select
    (select count(*)
     from public.profiles p
     where p.created_at >= p_start and p.created_at < p_end),
    (select count(*)
     from public.payments pay
     where pay.status = 'paid'
       and pay.paid_at is not null
       and pay.paid_at >= p_start and pay.paid_at < p_end),
    (select coalesce(sum(pay.amount), 0)::bigint
     from public.payments pay
     where pay.status = 'paid'
       and pay.paid_at is not null
       and pay.paid_at >= p_start and pay.paid_at < p_end),
    (select count(*)
     from public.payments pay
     where pay.status in ('failed', 'canceled')
       and pay.updated_at >= p_start and pay.updated_at < p_end),
    (select count(*)
     from public.payments pay
     where pay.refund_status = 'refunded'
       and pay.refunded_at is not null
       and pay.refunded_at >= p_start and pay.refunded_at < p_end),
    (select coalesce(sum(pay.refund_amount), 0)::bigint
     from public.payments pay
     where pay.refund_status = 'refunded'
       and pay.refunded_at is not null
       and pay.refunded_at >= p_start and pay.refunded_at < p_end),
    (select count(*)
     from public.payments pay
     where pay.refund_status = 'review_required'
       and pay.updated_at >= p_start and pay.updated_at < p_end),
    (select count(*)
     from public.export_jobs e
     where e.status = 'succeeded'
       and e.completed_at is not null
       and e.completed_at >= p_start and e.completed_at < p_end),
    (select count(*)
     from public.export_jobs e
     where e.status = 'failed'
       and e.error_code is distinct from 'build_cancelled'
       and e.completed_at is not null
       and e.completed_at >= p_start and e.completed_at < p_end),
    (select count(*)
     from public.export_jobs e
     where e.status = 'pending'),
    (select count(*)
     from public.inquiries i
     where i.created_at >= p_start and i.created_at < p_end),
    (select count(*)
     from public.inquiries i
     where i.status in ('open', 'answered')),
    (select count(*)
     from public.ops_events e
     where e.severity = 'P1'
       and e.occurred_at >= p_start and e.occurred_at < p_end),
    (select count(*)
     from public.ops_events e
     where e.severity = 'P2'
       and e.occurred_at >= p_start and e.occurred_at < p_end),
    (select count(*)
     from public.ops_notification_deliveries d
     where d.status = 'dead_letter'
       and d.updated_at >= p_start and d.updated_at < p_end),
    (select count(*)
     from public.export_jobs e
     where e.status = 'failed'
       and e.error_code = 'build_cancelled'
       and e.completed_at is not null
       and e.completed_at >= p_start and e.completed_at < p_end);
end;
$$;

revoke all on function public.get_ops_daily_summary(timestamptz, timestamptz)
from public, anon, authenticated;
grant execute on function public.get_ops_daily_summary(timestamptz, timestamptz)
to service_role;

commit;
