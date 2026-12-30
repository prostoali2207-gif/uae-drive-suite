-- Temporary replacement that already ended: old car -> replacement car -> old car, in one transaction.
-- Order matters: the return segment is created first so fine/Salik reconciliation never sees a gap.
create or replace function public.record_returned_replacement(
  p_contract_id uuid, p_old_car_id uuid, p_new_car_id uuid,
  p_out_at timestamptz, p_back_at timestamptz,
  p_old_daily_rate numeric, p_new_daily_rate numeric,
  p_old_out_mileage integer, p_old_out_fuel integer,
  p_new_out_mileage integer, p_new_out_fuel integer,
  p_new_back_mileage integer, p_new_back_fuel integer,
  p_old_back_mileage integer, p_old_back_fuel integer,
  p_reason text, p_note text
) returns uuid
language plpgsql
security invoker
set search_path to 'public'
as $$
declare
  v_owner uuid;
  v_open public.contract_vehicles%rowtype;
  v_back_id uuid;
  v_swap_id uuid;
begin
  if p_back_at <= p_out_at or p_back_at > now() then
    raise exception 'Return time must be after the replacement and not in the future';
  end if;
  if p_new_car_id = p_old_car_id then
    raise exception 'Replacement vehicle must differ from the original vehicle';
  end if;

  select owner_id into v_owner from public.contracts
  where id = p_contract_id and car_id = p_old_car_id for update;
  if v_owner is null then
    raise exception 'Contract not found or its current vehicle has changed';
  end if;

  select * into v_open from public.contract_vehicles
  where contract_id = p_contract_id and ended_at is null;

  if v_open.id is null then
    insert into public.contract_vehicles (contract_id, car_id, owner_id, started_at, ended_at, daily_rate)
    select id, car_id, owner_id,
           (start_date + coalesce(start_time, time '12:00')) at time zone 'Asia/Dubai',
           null, p_old_daily_rate
    from public.contracts where id = p_contract_id
    returning * into v_open;
  end if;

  if v_open.car_id <> p_old_car_id or p_out_at <= v_open.started_at then
    raise exception 'Replacement time must be after the current vehicle start time';
  end if;

  insert into public.contract_vehicles
    (contract_id, car_id, owner_id, started_at, ended_at, daily_rate, start_mileage, start_fuel_level)
  values
    (p_contract_id, p_old_car_id, v_owner, p_back_at, p_back_at + interval '100 years',
     v_open.daily_rate, p_old_back_mileage, p_old_back_fuel)
  returning id into v_back_id;

  insert into public.contract_vehicles
    (contract_id, car_id, owner_id, started_at, ended_at, daily_rate, start_mileage, start_fuel_level,
     end_mileage, end_fuel_level, sent_to_status, replacement_reason)
  values
    (p_contract_id, p_new_car_id, v_owner, p_out_at, p_back_at, p_new_daily_rate, p_new_out_mileage,
     p_new_out_fuel, p_new_back_mileage, p_new_back_fuel, 'Available', p_reason)
  returning id into v_swap_id;

  update public.contract_vehicles
  set ended_at = p_out_at, end_mileage = p_old_out_mileage, end_fuel_level = p_old_out_fuel,
      condition_note = p_note
  where id = v_open.id;

  update public.contract_vehicles set ended_at = null where id = v_back_id;

  insert into public.car_maintenance (car_id, owner_id, current_mileage, notes)
  select m.car_id, v_owner, m.km, 'Contract ' || upper(left(p_contract_id::text, 8)) || ' temporary replacement mileage'
  from (values (p_old_car_id, p_old_back_mileage), (p_new_car_id, p_new_back_mileage)) as m(car_id, km)
  where m.km is not null;

  return v_swap_id;
end;
$$;

revoke all on function public.record_returned_replacement(uuid,uuid,uuid,timestamptz,timestamptz,numeric,numeric,integer,integer,integer,integer,integer,integer,integer,integer,text,text) from public, anon;
grant execute on function public.record_returned_replacement(uuid,uuid,uuid,timestamptz,timestamptz,numeric,numeric,integer,integer,integer,integer,integer,integer,integer,integer,text,text) to authenticated;
