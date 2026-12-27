-- Voucher visibility: public promos or code-only vouchers.
alter table public.store_vouchers
  add column if not exists is_public boolean not null default true;

comment on column public.store_vouchers.is_public is
  'Whether this voucher may be listed publicly in the storefront. False vouchers remain redeemable by entering the exact code.';
