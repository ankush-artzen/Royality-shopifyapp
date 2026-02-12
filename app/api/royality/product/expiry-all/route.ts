import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db/prisma-connect";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const shop = searchParams.get("shop");

    if (!shop) {
      return NextResponse.json({ error: "Missing shop" }, { status: 400 });
    }

    //   const result = await prisma.productRoyalty.updateMany({
    //     where: {
    //       shop,
    //       inArchive: false,
    //       expiry: {
    //         lt: new Date(),
    //       },
    //     },
    //     data: {
    //       inArchive: true,
    //       status: "archived",
    //     },
    //   });
    const now = new Date();

    const result = await prisma.productRoyalty.updateMany({
      where: {
        shop,
        inArchive: true,

        expiry: {
          not: null,
          lt: now,
        },
      },
      data: {
        inArchive: true,
        status: "archived",
      },
    });

    return NextResponse.json({
      success: true,
      archivedCount: result.count,
    });
  } catch (err: any) {
    console.error("Expiry-all error:", err);
    return NextResponse.json(
      { error: err.message || "Internal server error" },
      { status: 500 },
    );
  }
}

//for max productssss
// export async function PATCH(req: NextRequest) {
//   try {
//     if (req.method !== "PATCH") {
//       return NextResponse.json(
//         { error: "Method not allowed" },
//         { status: 405 },
//       );
//     }

//     const { searchParams } = new URL(req.url);
//     const shop = searchParams.get("shop");

//     if (!shop ) {
//       return NextResponse.json(
//         { error: "Invalid or missing shop" },
//         { status: 400 },
//       );
//     }

//     console.log(` [Expiry] Starting batch archiving for shop: ${shop}`);
//     const startTime = Date.now();

//     const BATCH_SIZE = 250;
//     const MAX_EXECUTION_TIME = 10 * 1000;
//     let totalArchived = 0;
//     let batchesProcessed = 0;
//     const MAX_BATCHES = 40;

//     while (batchesProcessed < MAX_BATCHES) {
//       if (Date.now() - startTime > MAX_EXECUTION_TIME) {
//         console.log(
//           ` [Expiry] Timeout reached after ${batchesProcessed} batches`,
//         );
//         break;
//       }

//       const expiredProducts = await prisma.productRoyalty.findMany({
//         where: {
//           shop,
//           expiry: {
//             not: null,
//             lt: new Date(),
//           },
//           inArchive: false,
//           status: {
//             not: "archived",
//           },
//         },
//         select: {
//           id: true,
//         },
//         take: BATCH_SIZE,
//         orderBy: {
//           expiry: "asc",
//         },
//       });

//       if (expiredProducts.length === 0) {
//         break;
//       }

//       const batchIds = expiredProducts.map((p) => p.id);

//       const result = await prisma.$transaction(async (tx) => {
//         return await tx.productRoyalty.updateMany({
//           where: {
//             id: {
//               in: batchIds,
//             },
//           },
//           data: {
//             inArchive: true,
//             status: "archived",
//             updatedAt: new Date(),
//           },
//         });
//       });

//       totalArchived += result.count;
//       batchesProcessed++;

//       console.log(
//         `[Expiry] Batch ${batchesProcessed}: Archived ${result.count} records`,
//       );

//       if (expiredProducts.length < BATCH_SIZE) {
//         break;
//       }

//       if (result.count > 0) {
//         await new Promise((resolve) => setTimeout(resolve, 50));
//       }
//     }

//     const executionTime = Date.now() - startTime;
//     console.log(
//       ` [Expiry] Completed: Archived ${totalArchived} records in ${executionTime}ms`,
//     );

//     if (totalArchived === 0) {
//       return NextResponse.json({
//         success: true,
//         message: "No expired records found to archive",
//         archivedCount: 0,
//         executionTime,
//       });
//     }

//     return NextResponse.json({
//       success: true,
//       message: "Expired products archived successfully",
//       archivedCount: totalArchived,
//       batchesProcessed,
//       executionTime,
//     });
//   } catch (err: any) {
//     console.error(" [Expiry] Batch archival error:", err);

//     return NextResponse.json(
//       {
//         success: false,
//         error: "Internal server error",
//         details:
//           process.env.NODE_ENV === "development" ? err.message : undefined,
//       },
//       { status: 500 },
//     );
//   }
// }
export async function PATCH(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const shop = searchParams.get("shop");
    console.log("shopppp", shop);
    if (!shop) {
      return NextResponse.json({ error: "Missing shop" }, { status: 400 });
    }

    console.log("🗂️ [Expiry] Archiving expired products for:", shop);

    const result = await prisma.productRoyalty.updateMany({
      where: {
        shop,
        expiry: { not: null, lt: new Date() },
        inArchive: false,
        status: { not: "archived" },
      },
      data: {
        inArchive: true,
        status: "archived",
        updatedAt: new Date(),
      },
    });

    return NextResponse.json({
      success: true,
      message: "Expired products archived",
      archivedCount: result.count,
    });
  } catch (err: any) {
    console.error("❌ [Expiry] Error archiving expired products:", err);

    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
