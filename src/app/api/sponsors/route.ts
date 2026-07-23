import { NextRequest, NextResponse } from "next/server";
import { getSponsorInsights } from "@/lib/queries";

export async function GET(request: NextRequest) {
  const countyFips = request.nextUrl.searchParams.get("county");
  const socCode = request.nextUrl.searchParams.get("soc");
  if (!countyFips || !socCode) {
    return NextResponse.json(
      { error: "Missing required query params: county, soc" },
      { status: 400 },
    );
  }

  try {
    const sponsors = await getSponsorInsights(countyFips, socCode);
    return NextResponse.json({ sponsors });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load sponsor insights" },
      { status: 500 },
    );
  }
}
