-- WhatsApp outreach: the contact list and every message sent or received.
-- Run once in Supabase (SQL editor). Only creates new tables; nothing existing changes.

begin;

create table public.wa_contacts (
  id              bigint generated always as identity primary key,
  name            text not null default '',
  phone           text not null unique,            -- digits only, with country code
  status          text not null default 'new'
                  check (status in ('new','sending','sent','delivered','read','replied','failed','stopped')),
  error           text,
  last_sent_at    timestamptz,
  last_reply_at   timestamptz,
  created_at      timestamptz not null default now()
);

create table public.wa_messages (
  id              bigint generated always as identity primary key,
  contact_id      bigint not null references public.wa_contacts(id) on delete cascade,
  direction       text not null check (direction in ('out','in')),
  body            text not null default '',
  wa_message_id   text unique,                     -- Meta's id; stops a repeated webhook saving twice
  created_at      timestamptz not null default now()
);

create index wa_messages_contact on public.wa_messages (contact_id, created_at);

-- Same rule as the other CRM tables: only a real logged-in account.
alter table public.wa_contacts enable row level security;
alter table public.wa_messages enable row level security;
revoke all on public.wa_contacts, public.wa_messages from anon;
revoke truncate, references, trigger on public.wa_contacts, public.wa_messages from authenticated;

create policy mib_owner_only on public.wa_contacts for all to authenticated
  using      ((select auth.jwt() ->> 'is_anonymous') is distinct from 'true')
  with check ((select auth.jwt() ->> 'is_anonymous') is distinct from 'true');
create policy mib_owner_only on public.wa_messages for all to authenticated
  using      ((select auth.jwt() ->> 'is_anonymous') is distinct from 'true')
  with check ((select auth.jwt() ->> 'is_anonymous') is distinct from 'true');

commit;
