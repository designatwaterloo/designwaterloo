import { NextResponse } from "next/server";
import { getPublicMembers } from "@/lib/supabase/public-members";

// The number beside "Directory" in the menu.
export async function GET() {
  try {
    const { length: count } = await getPublicMembers();
    return NextResponse.json({ count }, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch {
    return NextResponse.json({ error: "Unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
