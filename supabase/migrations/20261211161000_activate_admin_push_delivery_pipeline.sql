create extension if not exists pg_net;

create or replace function public.admin_push_get_vapid_config()
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'publicKey', (select decrypted_secret from vault.decrypted_secrets where name = 'admin_push_vapid_public_key' limit 1),
    'privateKey', (select decrypted_secret from vault.decrypted_secrets where name = 'admin_push_vapid_private_key' limit 1),
    'subject', coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'admin_push_vapid_subject' limit 1), 'mailto:admin@bangnet.store')
  );
$$;

revoke all on function public.admin_push_get_vapid_config() from public, anon, authenticated;
grant execute on function public.admin_push_get_vapid_config() to service_role;

create or replace function public.admin_push_notify_order_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_url text;
  webhook_secret text;
  event_title text;
  event_body text;
begin
  select decrypted_secret into target_url
  from vault.decrypted_secrets
  where name = 'admin_push_function_url'
  limit 1;

  select decrypted_secret into webhook_secret
  from vault.decrypted_secrets
  where name = 'admin_push_webhook_secret'
  limit 1;

  if target_url is null or webhook_secret is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    event_title := 'Pesanan baru masuk';
    event_body := coalesce(new.order_code, 'Pesanan baru') || ' · ' || coalesce(new.customer_name, 'Pelanggan');
  elsif new.payment_proof_path is distinct from old.payment_proof_path and new.payment_proof_path is not null then
    event_title := 'Bukti pembayaran masuk';
    event_body := coalesce(new.order_code, 'Pesanan') || ' · Menunggu verifikasi admin';
  else
    return new;
  end if;

  perform net.http_post(
    url := target_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-admin-push-secret', webhook_secret
    ),
    body := jsonb_build_object(
      'type', tg_op,
      'table', tg_table_name,
      'schema', tg_table_schema,
      'title', event_title,
      'body', event_body,
      'record', to_jsonb(new),
      'old_record', case when tg_op = 'UPDATE' then to_jsonb(old) else null end
    ),
    timeout_milliseconds := 5000
  );
  return new;
end;
$$;

revoke all on function public.admin_push_notify_order_event() from public, anon, authenticated;

drop trigger if exists admin_push_new_order on public.store_orders;
drop trigger if exists admin_push_payment_proof on public.store_orders;

create trigger admin_push_new_order
after insert on public.store_orders
for each row
execute function public.admin_push_notify_order_event();

create trigger admin_push_payment_proof
after update of payment_proof_path on public.store_orders
for each row
when (old.payment_proof_path is distinct from new.payment_proof_path and new.payment_proof_path is not null)
execute function public.admin_push_notify_order_event();
