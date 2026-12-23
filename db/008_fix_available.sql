-- Fix the sign on provisional credit.
--
-- A customer who has paid owes LESS, so their usable limit goes UP by the
-- amount we have provisionally accepted, not down. The first version
-- subtracted it, which blocked customers at the pump at exactly the moment
-- they had just paid - the opposite of what provisional credit is for.
--
-- Once the receipt is keyed into Vansale, Vansale's own remaining figure
-- already includes the payment and the provisional row is reversed, so the
-- money is never counted twice.
begin;

create or replace view company_credit as
select
  b.*,
  b.credit_remaining + b.provisional_outstanding as available,
  case
    when b.captured_at is null then 'UNKNOWN'
    when b.overdue_amount > 0 then 'RED'
    when b.credit_remaining + b.provisional_outstanding <= 0 then 'RED'
    when b.credit_limit > 0
     and b.credit_remaining + b.provisional_outstanding
         < b.credit_limit * b.warn_threshold_pct / 100.0 then 'AMBER'
    else 'GREEN'
  end as credit_status
from company_credit_base b;

commit;
