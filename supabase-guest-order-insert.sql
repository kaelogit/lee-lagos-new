-- Run in Supabase SQL Editor if guests still cannot create orders from the browser.
-- The shop now also saves orders on the server, but these policies keep checkout working
-- as a backup and match the notes in supabase-enable-rls-orders.sql.

-- Guests (and the public key used on the website) can create an order after payment
DROP POLICY IF EXISTS "Guests can create orders" ON public.orders;
CREATE POLICY "Guests can create orders"
  ON public.orders
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

-- Guests can add the lines that belong to that order
DROP POLICY IF EXISTS "Guests can add items" ON public.order_items;
CREATE POLICY "Guests can add items"
  ON public.order_items
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);
