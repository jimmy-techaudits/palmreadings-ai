-- When the private link was emailed for an unlocked preview (Dec 2026). Either the Stripe webhook or the
-- buyer's return to the site can record the payment; this makes sure exactly one of them sends the email.
ALTER TABLE purchases ADD COLUMN emailed_at TEXT;
