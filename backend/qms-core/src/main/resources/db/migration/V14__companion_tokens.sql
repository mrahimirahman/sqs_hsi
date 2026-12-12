-- Companion tracking: a family member follows the patient's ticket on their own phone (read-only).
-- A companion link is one more row in patient_token with scope COMPANION: same visit, same TOKEN_EXPIRY as the
-- visit token, its own opaque secret stored as a SHA-256 hash (ADR-0008, docs/spec/08 §3). It carries no name,
-- MRN, IC or phone. The public id lets the patient list and revoke a link without ever seeing its hash.

alter table patient_token add column if not exists id uuid;
alter table patient_token add column if not exists revoked_at timestamptz;
create unique index if not exists ux_patient_token_id on patient_token (id) where id is not null;
create index if not exists ix_patient_token_visit_scope on patient_token (visit_id, scope);

-- A push subscription registered with a companion link: the companion's phone buzzes too (called, 5 left). It counts
-- towards the same per-visit maximum and is removed when its link is revoked.
alter table push_subscription add column if not exists companion_token_id uuid;
create index if not exists ix_push_subscription_companion on push_subscription (companion_token_id) where companion_token_id is not null;
