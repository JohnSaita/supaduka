# Super Duka POS
Point of sale for a school uniform shop. `web/` is a static app (no build step); `supabase/` holds the database rules, which check every price, discount, stock count and balance.

Set up: run `supabase/schema.sql` then `supabase/starter_catalog.sql` in the Supabase SQL editor, put the project URL and publishable key in `web/config.js`, publish `web/`, and open `<site>/#shop-<code>` (code: `select shop_code from pos.settings`). The first person to open it becomes admin.

Tests: `bash tests/run_db.sh` (database), `bash tests/run_screens.sh` (screens, needs Playwright). Shop guide: `GUIDE.md`.
