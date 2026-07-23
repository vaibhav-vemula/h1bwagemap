import { NextRequest, NextResponse } from "next/server";
import { getWageLevelsForOccupation } from "@/lib/queries";

export async function GET(request: NextRequest) {
  const socCode = request.nextUrl.searchParams.get("soc");
  if (!socCode) {
    return NextResponse.json({ error: "Missing required query param: soc" }, { status: 400 });
  }

  try {
    const rows = await getWageLevelsForOccupation(socCode);
    return NextResponse.json({ rows });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load wage levels" },
      { status: 500 },
    );
  }
}
