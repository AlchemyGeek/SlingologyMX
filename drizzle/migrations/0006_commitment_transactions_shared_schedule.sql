CREATE OR REPLACE FUNCTION public.generate_commitment_transactions()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  sub RECORD;
  months_diff integer;
  step_days integer;
  step_months integer;
  is_due boolean;
  transactions_created integer := 0;
BEGIN
  FOR sub IN 
    SELECT s.*
    FROM public.subscriptions s
    WHERE s.recurrence != 'None'
      AND s.initial_date <= CURRENT_DATE
      AND (s.final_date IS NULL OR s.final_date >= CURRENT_DATE)
      AND (s.last_transaction_date IS NULL OR s.last_transaction_date < CURRENT_DATE)
  LOOP
    is_due := false;

    -- Shared Commitment schedule (mirrors src/lib/commitmentSchedule.ts):
    -- occurrence n = first date + n steps, always counted from the first date,
    -- so a 31st-of-month start falls on the last day of shorter months.
    step_days := CASE sub.recurrence::text
      WHEN 'Weekly' THEN 7
      WHEN 'Bi-Monthly' THEN 14
      ELSE NULL
    END;
    step_months := CASE sub.recurrence::text
      WHEN 'Monthly' THEN 1
      WHEN 'Quarterly' THEN 3
      WHEN 'Semi-Annual' THEN 6
      WHEN 'Yearly' THEN 12
      ELSE NULL
    END;

    IF step_days IS NOT NULL THEN
      is_due := ((CURRENT_DATE - sub.initial_date) % step_days) = 0;
    ELSIF step_months IS NOT NULL THEN
      months_diff := ((EXTRACT(YEAR FROM CURRENT_DATE) - EXTRACT(YEAR FROM sub.initial_date)) * 12
                     + EXTRACT(MONTH FROM CURRENT_DATE) - EXTRACT(MONTH FROM sub.initial_date))::integer;
      is_due := months_diff >= 0
                AND months_diff % step_months = 0
                AND (sub.initial_date + make_interval(months => months_diff))::date = CURRENT_DATE;
    END IF;
    
    IF is_due THEN
      -- Create the transaction
      INSERT INTO public.transactions (
        user_id,
        aircraft_id,
        title,
        transaction_date,
        amount,
        direction,
        intent,
        category,
        status,
        source,
        reference_id,
        reference_type,
        notes,
        generated_for_period
      ) VALUES (
        sub.user_id,
        sub.aircraft_id,
        sub.subscription_name,
        CURRENT_DATE,
        COALESCE(sub.cost, 0),
        'Debit',
        'Operation',
        CASE sub.type::text
          WHEN 'Insurance' THEN 'Insurance'
          WHEN 'Facilities & Storage' THEN 'Hangar / Tie-Down'
          WHEN 'Training, Proficiency & Safety' THEN 'Training'
          ELSE 'Other'
        END::transaction_category,
        'Pending',
        'Commitment',
        sub.id,
        'Commitment',
        sub.notes,
        TO_CHAR(CURRENT_DATE, 'YYYY-MM')
      );
      
      -- Update the subscription's last_transaction_date
      UPDATE public.subscriptions 
      SET last_transaction_date = CURRENT_DATE
      WHERE id = sub.id;
      
      transactions_created := transactions_created + 1;
    END IF;
  END LOOP;
  
  RETURN transactions_created;
END;
$function$;