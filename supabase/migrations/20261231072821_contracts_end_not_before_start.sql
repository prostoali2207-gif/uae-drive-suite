alter table public.contracts add constraint contracts_end_not_before_start
  check (end_date > start_date or (end_date = start_date and (start_time is null or end_time is null or end_time >= start_time)));
