import { supabase } from "./supabase";

// Gets the pieces for the home page on the server, so they are already in the page
// when it opens. If the shop cannot be reached, nothing is returned and each
// section loads its own pieces in the browser like before.
async function load(flag: "is_new_arrival" | "is_bestseller" | "on_sale", limit: number) {
  try {
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .eq(flag, true)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error || !data) return undefined;
    return data;
  } catch {
    return undefined;
  }
}

export async function getHomeProducts() {
  const [newArrivals, bestsellers, onSale] = await Promise.all([
    load("is_new_arrival", 12),
    load("is_bestseller", 8),
    load("on_sale", 10),
  ]);
  return { newArrivals, bestsellers, onSale };
}
