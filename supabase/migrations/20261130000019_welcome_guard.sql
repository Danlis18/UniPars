-- Захист безкоштовної генерації від мультиакаунтів: одна на людину (пошта), один пристрій, ліміт на мережу за добу.
-- Зберігаються лише HMAC-відбитки (ключ має тільки backend). Застосовувати після міграції 16. Можна запускати повторно.

create table if not exists welcome_claims (
  user_id uuid primary key,          -- без зовнішнього ключа: видалення акаунта не має відкривати другу безкоштовну генерацію
  email_hash text,
  device_hash text,
  ip_hash text,                      -- очищається через 30 днів; увесь запис — через рік
  created_at timestamptz not null default now()
);
create index if not exists welcome_claims_email_idx on welcome_claims (email_hash);
create index if not exists welcome_claims_device_idx on welcome_claims (device_hash);
create index if not exists welcome_claims_ip_idx on welcome_claims (ip_hash, created_at);
alter table welcome_claims enable row level security;  -- політик немає: доступ лише у backend

-- granted — нараховано; already — вже було (відбиток запам'ятовуємо); email / device / ip — чому відмовлено
create or replace function billing_claim_welcome(p_user uuid, p_amount int, p_email text, p_device text, p_ip text, p_ip_limit int)
returns text language plpgsql as $$
declare v_had boolean;
begin
  perform pg_advisory_xact_lock(hashtext('welcome_claims'));
  delete from welcome_claims where created_at < now() - interval '1 year';
  update welcome_claims set ip_hash = null where ip_hash is not null and created_at < now() - interval '30 days';
  if exists (select 1 from welcome_claims where user_id = p_user) then
    return 'already';
  end if;
  v_had := exists (select 1 from credit_ledger where user_id = p_user and source = 'welcome');
  if not v_had then
    if p_email is not null and exists (select 1 from welcome_claims where email_hash = p_email) then return 'email'; end if;
    if p_device is not null and exists (select 1 from welcome_claims where device_hash = p_device) then return 'device'; end if;
    if p_ip is not null and (select count(*) from welcome_claims where ip_hash = p_ip and created_at > now() - interval '1 day') >= p_ip_limit then
      return 'ip';
    end if;
    if not billing_grant_welcome(p_user, p_amount) then return 'already'; end if;
  end if;
  -- для отриманого раніше мережу не рахуємо: у ліміт входять лише нові нарахування
  insert into welcome_claims (user_id, email_hash, device_hash, ip_hash) values (p_user, p_email, p_device, case when v_had then null else p_ip end);
  return case when v_had then 'already' else 'granted' end;
end $$;

-- Викликає лише backend (service role)
revoke all on table welcome_claims from public;
revoke all on function billing_claim_welcome(uuid, int, text, text, text, int) from public;
do $$ declare r text; begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on table welcome_claims from %I', r);
      execute format('revoke all on function billing_claim_welcome(uuid, int, text, text, text, int) from %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on table welcome_claims to service_role;
    grant execute on function billing_claim_welcome(uuid, int, text, text, text, int) to service_role;
  end if;
end $$;
