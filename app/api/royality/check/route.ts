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

function applyCors(res: NextResponse, origin: string | null) {
  res.headers.set(
    "Access-Control-Allow-Origin",
    origin && isAllowedOrigin(origin)
      ? origin
      : "https://admin.shopify.com"
  );

  res.headers.set("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.headers.set(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Shopify-Access-Token"
  );
  res.headers.set("Vary", "Origin");

  return res;
}

/* ✅ OPTIONS preflight (VERY IMPORTANT for Shopify) */
export async function OPTIONS(req: NextRequest) {
  const res = new NextResponse(null, { status: 204 });
  return applyCors(res, req.headers.get("origin"));
}

export async function GET(req: NextRequest) {
  const origin = req.headers.get("origin");

  try {
    const { searchParams } = new URL(req.url);

    const shop = searchParams.get("shop");
    const productId = searchParams.get("productId");
    const designerId = searchParams.get("designerId");

    if (!shop || !productId) {
      const res = NextResponse.json(
        { error: "Missing required parameters: shop, productId" },
        { status: 400 }
      );
      return applyCors(res, origin);
    }

    const where: any = { shop, productId };
    if (designerId) where.designerId = designerId;

    const royalty = await prisma.productRoyalty.findFirst({ where });

    const res = NextResponse.json({
      exists: Boolean(royalty),
      data: royalty ?? null,
    });

    return applyCors(res, origin);
  } catch (err: any) {
    console.error("Error checking royalty:", err);

    const res = NextResponse.json(
      { error: err.message || "Internal Server Error" },
      { status: 500 }
    );
    return applyCors(res, origin);
  }
}
