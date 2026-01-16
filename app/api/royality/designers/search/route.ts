import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db/prisma-connect";

export const dynamic = "force-dynamic";

const ALLOWED_ORIGINS = new Set([
  "https://admin.shopify.com",
  "https://extensions.shopifycdn.com",
  "https://shopifycloud.com",
]);

function isAllowedOrigin(origin: string) {
  try {
    const url = new URL(origin);
    return ALLOWED_ORIGINS.has(`${url.protocol}//${url.host}`);
  } catch {
    return false;
  }
}

function cors(res: NextResponse, origin: string | null) {
  if (origin && isAllowedOrigin(origin)) {
    res.headers.set("Access-Control-Allow-Origin", origin);
  } else {
    res.headers.set("Access-Control-Allow-Origin", "https://admin.shopify.com");
  }

  res.headers.set("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.headers.set(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Shopify-Access-Token"
  );
  res.headers.set("Vary", "Origin");

  return res;
}

export function OPTIONS(req: NextRequest) {
  return cors(new NextResponse(null, { status: 204 }), req.headers.get("origin"));
}

export async function GET(req: NextRequest) {
  try {
    const origin = req.headers.get("origin");
    const { searchParams } = new URL(req.url);

    const q = (searchParams.get("q") || "").toUpperCase().trim();

    if (q.length < 2) {
      return cors(
        NextResponse.json({ success: true, data: [] }),
        origin
      );
    }

    const royalIds = await prisma.user.findMany({
      where: {
        role: { not: "merchant" },
        royalId: {
          startsWith: q, 
          mode: "insensitive",
        },
      },
      select: { royalId: true },
      orderBy: { royalId: "asc" },
      take: 10,
    });
    
    return cors(
      NextResponse.json({
        success: true,
        data: royalIds.map((u) => u.royalId),
      }),
      origin
    );
  } catch (err) {
    console.error("❌ Error fetching royalIds:", err);
    return NextResponse.json(
      { success: false, message: "Failed to fetch royalIds" },
      { status: 500 }
    );
  }
}
