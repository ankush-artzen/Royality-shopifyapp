import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db/prisma-connect";
import {
  ROYALTY,
  ERROR_MESSAGES_edit,
  SUCCESS_MESSAGES,
} from "@/lib/constants/constants";

export const dynamic = "force-dynamic";

/* 🔐 Allowed Shopify origins */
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
    origin && isAllowedOrigin(origin) ? origin : "https://admin.shopify.com",
  );

  res.headers.set("Access-Control-Allow-Methods", "PUT, OPTIONS");
  res.headers.set(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Shopify-Access-Token",
  );
  res.headers.set("Vary", "Origin");

  return res;
}
export async function OPTIONS(req: NextRequest) {
  const res = new NextResponse(null, { status: 204 });
  return applyCors(res, req.headers.get("origin"));
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  const origin = req.headers.get("origin");

  try {
    const { id } = params;
    const { searchParams } = new URL(req.url);
    const shop = searchParams.get("shop");

    if (!shop) {
      return applyCors(
        NextResponse.json(
          { error: ERROR_MESSAGES_edit.MISSING_SHOP },
          { status: 400 },
        ),
        origin,
      );
    }

    if (!id) {
      return applyCors(
        NextResponse.json(
          { error: ERROR_MESSAGES_edit.MISSING_PRODUCT_ID },
          { status: 400 },
        ),
        origin,
      );
    }

    const body = await req.json();
    // const { Royality, expiry } = body;
    const { Royality, royality, expiry } = body;

    const royaltyValue = Royality ?? royality;

    const updateData: any = {};

    if (royaltyValue !== undefined) {
      const numericRoyalty = parseFloat(royaltyValue);

      if (
        isNaN(numericRoyalty) ||
        numericRoyalty < ROYALTY.MIN ||
        numericRoyalty > ROYALTY.MAX
      ) {
        return applyCors(
          NextResponse.json(
            { error: ERROR_MESSAGES_edit.INVALID_ROYALTY },
            { status: 400 },
          ),
          origin,
        );
      }

      updateData.royality = numericRoyalty;
    }

    // if (expiry !== undefined) {
    //   const parsed = new Date(expiry);
    //   if (isNaN(parsed.getTime())) {
    //     return applyCors(
    //       NextResponse.json(
    //         { error: "Invalid expiry date format" },
    //         { status: 400 },
    //       ),
    //       origin,
    //     );
    //   }
    //   updateData.expiry = parsed;
    // }
    if (expiry === null) {
      updateData.expiry = null;
    }
    
    if (typeof expiry === "string") {
      const parsed = new Date(expiry);
    
      if (isNaN(parsed.getTime())) {
        return applyCors(
          NextResponse.json(
            { error: "Invalid expiry date format" },
            { status: 400 },
          ),
          origin,
        );
      }
    
      updateData.expiry = parsed;
    }
    
    if (!Object.keys(updateData).length) {
      return applyCors(
        NextResponse.json(
          { error: "No valid fields provided" },
          { status: 400 },
        ),
        origin,
      );
    }

    const royalty = await prisma.productRoyalty.findFirst({
      where: { shopifyId: id, shop },
    });

    if (!royalty) {
      return applyCors(
        NextResponse.json(
          { error: ERROR_MESSAGES_edit.ROYALTY_NOT_FOUND },
          { status: 404 },
        ),
        origin,
      );
    }

    const updatedRoyalty = await prisma.productRoyalty.update({
      where: { id: royalty.id },
      data: updateData,
    });

    return applyCors(
      NextResponse.json({
        message: SUCCESS_MESSAGES.ROYALTY_UPDATED,
        royalty: updatedRoyalty,
      }),
      origin,
    );
  } catch (error: any) {
    console.error("❌ Error updating royalty:", error);

    return applyCors(
      NextResponse.json(
        { error: ERROR_MESSAGES_edit.INTERNAL_SERVER_ERROR },
        { status: 500 },
      ),
      origin,
    );
  }
}
