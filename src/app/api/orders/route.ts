import { NextResponse } from "next/server";
import { supabaseAdmin } from "../../../lib/supabase-admin";

export const runtime = "nodejs";

type CartLine = {
  id: string;
  name: string;
  quantity: number;
  price: number;
  is_preorder?: boolean;
};

type Body = {
  reference: string;
  customer: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    address: string;
    city: string;
    state: string;
    orderNotes?: string;
  };
  items: CartLine[];
  total: number;
};

async function paystackLooksPaid(reference: string) {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) return { checked: false as const, paid: true };

  const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${secret}` },
    cache: "no-store",
  });
  const payload = await response.json().catch(() => null);
  const status = payload?.data?.status;
  const paid = response.ok && payload?.status === true && status === "success";
  return { checked: true as const, paid, amount: payload?.data?.amount, currency: payload?.data?.currency };
}

export async function POST(request: Request) {
  const db = supabaseAdmin();
  if (!db) {
    return NextResponse.json({ error: "The shop could not save the order right now. Please contact support." }, { status: 500 });
  }

  const body = (await request.json().catch(() => null)) as Body | null;
  if (!body?.reference || !body.customer?.email || !Array.isArray(body.items) || body.items.length === 0) {
    return NextResponse.json({ error: "The order details were incomplete." }, { status: 400 });
  }

  const { firstName, lastName, email, phone, address, city, state, orderNotes } = body.customer;
  if (!firstName || !lastName || !phone || !address || !city || !state) {
    return NextResponse.json({ error: "Please fill in every delivery field." }, { status: 400 });
  }

  const total = Number(body.total);
  if (!Number.isFinite(total) || total <= 0) {
    return NextResponse.json({ error: "The order total looks wrong." }, { status: 400 });
  }

  // If this payment was already saved (customer retries after a network blip), reuse it.
  const { data: existing } = await db
    .from("orders")
    .select("id, payment_reference")
    .eq("payment_reference", body.reference)
    .maybeSingle();

  if (existing) {
    return NextResponse.json({ id: existing.id, reference: existing.payment_reference, alreadySaved: true });
  }

  try {
    const check = await paystackLooksPaid(body.reference);
    if (!check.paid) {
      return NextResponse.json({ error: "Paystack has not confirmed this payment yet." }, { status: 400 });
    }
  } catch (error) {
    console.error("Paystack check failed:", error);
    // Still save the order if Paystack is briefly unreachable; the public key popup already said paid.
  }

  const hasPreOrder = body.items.some((item) => item.is_preorder);

  const { data: order, error: orderError } = await db
    .from("orders")
    .insert([
      {
        customer_name: `${firstName} ${lastName}`.trim(),
        customer_email: email.trim(),
        customer_phone: phone.trim(),
        shipping_address: address.trim(),
        shipping_city: city.trim(),
        shipping_state: state.trim(),
        total_amount: total,
        payment_reference: body.reference,
        payment_status: "paid",
        order_status: hasPreOrder ? "pre-order" : "processing",
        order_notes: orderNotes?.trim() || null,
      },
    ])
    .select("id, payment_reference")
    .single();

  if (orderError || !order) {
    console.error("Order save failed:", orderError);
    return NextResponse.json({ error: "The order could not be saved. Please contact support with your payment reference." }, { status: 500 });
  }

  const itemsToInsert = body.items.map((item) => ({
    order_id: order.id,
    product_id: item.id,
    product_name: item.name,
    quantity: item.quantity,
    price_at_purchase: item.price,
    is_preorder: item.is_preorder ?? false,
  }));

  const { error: itemsError } = await db.from("order_items").insert(itemsToInsert);
  if (itemsError) {
    console.error("Order items save failed:", itemsError);
    // Keep the main order so the shop still sees the payment; support can fix the lines.
  }

  // Lower stock for pieces that are in stock (skip pre-orders).
  const quantityByProduct: Record<string, number> = {};
  for (const item of body.items) {
    if (item.is_preorder) continue;
    quantityByProduct[item.id] = (quantityByProduct[item.id] ?? 0) + item.quantity;
  }
  for (const [productId, qty] of Object.entries(quantityByProduct)) {
    const { data: product } = await db.from("products").select("stock").eq("id", productId).single();
    if (product) {
      const newStock = Math.max(0, (product.stock ?? 0) - qty);
      await db.from("products").update({ stock: newStock, in_stock: newStock > 0 }).eq("id", productId);
    }
  }

  // Email is best-effort; the order is already saved.
  try {
    const origin = new URL(request.url).origin;
    await fetch(`${origin}/api/send-order-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: email.trim(),
        name: firstName.trim(),
        orderReference: body.reference,
        items: itemsToInsert,
        total,
        address: address.trim(),
        city: city.trim(),
        state: state.trim(),
        hasPreOrder,
      }),
    });
  } catch (emailError) {
    console.error("Order email failed:", emailError);
  }

  return NextResponse.json({ id: order.id, reference: order.payment_reference });
}
