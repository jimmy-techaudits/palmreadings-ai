-- Approximate location from Cloudflare's IP lookup (Dec 2026), for the admin page's Locations tab.
-- country: ISO code (e.g. US, CA). region: the state code (e.g. MI), US only. The IP address itself is not stored.
ALTER TABLE readings ADD COLUMN country TEXT;
ALTER TABLE readings ADD COLUMN region TEXT;
ALTER TABLE purchases ADD COLUMN country TEXT;
ALTER TABLE purchases ADD COLUMN region TEXT;
