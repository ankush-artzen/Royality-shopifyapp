// import { NextResponse } from "next/server";
// import prisma from "@/lib/db/prisma-connect";

// export async function GET() {
//   try {
//     const royalIds = await prisma.user.findMany({
//       select: { royalId: true },
//       orderBy: { createdAt: "desc" }, // optional sorting
//     });

//     return NextResponse.json(
//       {
//         success: true,
//         data: royalIds.map(u => u.royalId), // returns only an array of strings
//       },
//       { status: 200 }
//     );
//   } catch (error) {
//     console.error("Error fetching royalIds:", error);
//     return NextResponse.json(
//       {
//         success: false,
//         message: "Failed to fetch royalIds",
//       },
//       { status: 500 }
//     );
//   }
// }
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db/prisma-connect";

// Allowed Shopify origins
const allowedOrigins = [
  "https://admin.shopify.com",
  "https://extensions.shopifycdn.com",
  "https://shopifycloud.com",
];

// CORS helper
function cors(response: NextResponse, origin: string | null) {
  const headers = response.headers;

  if (origin && allowedOrigins.some((o) => origin.includes(o))) {
    headers.set("Access-Control-Allow-Origin", origin);
  } else {
    headers.set("Access-Control-Allow-Origin", "https://admin.shopify.com");
  }

  headers.set("Access-Control-Allow-Credentials", "true");
  headers.set("Access-Control-Allow-Methods", "GET, OPTIONS");
  headers.set(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Shopify-Access-Token",
  );
  headers.set("Vary", "Origin");

  return response;
}
export const dynamic = "force-dynamic";

export function OPTIONS(req: NextRequest) {
  const origin = req.headers.get("origin");

  const res = new NextResponse(null, {
    status: 204,
  });

  return cors(res, origin);
}

// GET – fetch royalIds
// export async function GET(req: NextRequest) {
//   try {
//     const origin = req.headers.get("origin");

//     const royalIds = await prisma.user.findMany({
//       select: { royalId: true },
//       orderBy: { createdAt: "desc" },
//     });

//     const res = NextResponse.json(
//       {
//         success: true,
//         data: royalIds.map((u) => u.royalId),
//       },
//       { status: 200 }
//     );

//     return cors(res, origin);
//   } catch (error) {
//     console.error("❌ Error fetching royalIds:", error);

//     return NextResponse.json(
//       {
//         success: false,
//         message: "Failed to fetch royalIds",
//       },
//       { status: 500 }
//     );
//   }
// }

export async function GET(req: NextRequest) {
  try {
    const origin = req.headers.get("origin");

    const royalIds = await prisma.user.findMany({
      where: {
        royalId: {
          startsWith: "RA",
          not: {
            startsWith: "RAM",
          },
        },
      },
      select: { royalId: true },
      orderBy: { createdAt: "desc" },
    });

    const res = NextResponse.json(
      {
        success: true,
        data: royalIds.map((u) => u.royalId),
      },
      { status: 200 },
    );

    return cors(res, origin);
  } catch (error) {
    console.error("❌ Error fetching royalIds:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to fetch royalIds",
      },
      { status: 500 },
    );
  }
}
