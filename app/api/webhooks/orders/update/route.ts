import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { generatedSignature } from "@/lib/helper/hmacSignature";
import prisma from "@/lib/db/prisma-connect";
import { createRoyaltyTransactionForOrder } from "@/lib/helper/createRoyaltyTransactionForOrder";
import { convertCurrency } from "@/lib/config/currency-utils";
import { createRoyaltyProductHistory } from "@/lib/helper/createRoyaltyProductHistory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  console.log("Orders webhook hit at", new Date().toISOString());

  try {
    const shop = req.headers.get("x-shopify-shop-domain");
    const hmacHeader = req.headers.get("x-shopify-hmac-sha256")?.trim();
    const topic = req.headers.get("x-shopify-topic") || "unknown";

    if (!shop) {
      console.error(" Missing x-shopify-shop-domain header");
      return NextResponse.json(
        { success: false, message: "Missing shop header" },
        { status: 400 },
      );
    }

    if (!hmacHeader) {
      console.error(" Missing x-shopify-hmac-sha256 header");
      return NextResponse.json(
        { success: false, message: "Missing signature header" },
        { status: 400 },
      );
    }

    //  Get raw body text — important for exact HMAC match on Vercel
    const rawBodyText = await req.text();
    const bodyBuffer = Buffer.from(rawBodyText, "utf8");

    //  Compute expected digest (Base64)
    const expectedBase64 = generatedSignature(bodyBuffer);

    // Compare digests securely
    const headerBuf = Buffer.from(hmacHeader, "base64");
    const expectedBuf = Buffer.from(expectedBase64, "base64");

    const sameLength = headerBuf.length === expectedBuf.length;
    const digestsMatch =
      sameLength && crypto.timingSafeEqual(headerBuf, expectedBuf);

    if (!digestsMatch) {
      console.error(" HMAC mismatch — unauthorized webhook");
      return NextResponse.json(
        { success: false, message: "Unauthorized webhook" },
        { status: 401 },
      );
    }

    console.log("HMAC verification successful");

    // import crypto from "node:crypto";
    // import { NextRequest, NextResponse } from "next/server";
    // import { generatedSignature } from "@/lib/helper/hmacSignature";
    // import prisma from "@/lib/db/prisma-connect";
    // import { createRoyaltyTransactionForOrder } from "@/lib/helper/createRoyaltyTransactionForOrder";
    // import { convertCurrency } from "@/lib/config/currency-utils";
    // import { createRoyaltyProductHistory } from "@/lib/helper/createRoyaltyProductHistory";

    // export const runtime = "nodejs";
    // export const dynamic = "force-dynamic";

    // export async function POST(req: NextRequest) {
    //   console.log(" Orders webhook hit at", new Date().toISOString());

    //   try {
    //     const rawShop =
    //       req.headers.get("x-shopify-shop-domain") ||
    //       new URL(req.url).searchParams.get("shop");

    //     if (!rawShop) throw new Error("Missing shop");

    //     const shop = rawShop.replace(/^https?:\/\//, "");

    //     // const shop = req.headers.get("x-shopify-shop-domain");
    //     console.log("shop---------------------------------", shop);
    //     const topic = req.headers.get("x-shopify-topic") || "unknown";

    //     // const hmacHeader = req.headers.get("x-shopify-hmac-sha256")?.trim();

    //     if (!shop) {
    //       console.error(" Missing x-shopify-shop-domain header");
    //       return NextResponse.json(
    //         { success: false, message: "Missing shop header" },
    //         { status: 400 },
    //       );
    //     }

    //     // if (!hmacHeader) {
    //     //   console.error(" Missing x-shopify-hmac-sha256 header");
    //     //   return NextResponse.json(
    //     //     { success: false, message: "Missing signature header" },
    //     //     { status: 400 }
    //     //   );
    //     // }

    //     // Read raw body
    //     const rawBodyText = await req.text();
    //     const bodyBuffer = Buffer.from(rawBodyText, "utf8");

    //     // const expectedBase64 = generatedSignature(bodyBuffer);
    //     // const headerBuf = Buffer.from(hmacHeader!, "base64");
    //     // const expectedBuf = Buffer.from(expectedBase64, "base64");

    //     // const sameLength = headerBuf.length === expectedBuf.length;
    //     // const digestsMatch =
    //     //   sameLength && crypto.timingSafeEqual(headerBuf, expectedBuf);

    //     // if (!digestsMatch) {
    //     //   console.error(" HMAC mismatch — unauthorized webhook");
    //     //   return NextResponse.json(
    //     //     { success: false, message: "Unauthorized webhook" },
    //     //     { status: 401 }
    //     //   );
    //     // }

    //     console.log(" 🔓 HMAC check skipped (Postman testing)");

    //  Parse body safely from raw text
    const body = JSON.parse(rawBodyText);
    console.log(" Incoming webhook:", topic, "Order ID:", body.id);

    const orderId = body.id?.toString();
    const orderName = body.name;
    const currency = body.currency || "USD";
    const createdAt = new Date(body.created_at);
    const storeCurrency = body.presentment_currency || currency;
    const lineItemIds = body.line_items.map((li: any) => li.id?.toString());
    // console.log("lineItem___-----------------", lineItemIds);

    console.log(" Incoming order update:", {
      id: orderId,
      financial_status: body.financial_status,
      fulfillment_status: body.fulfillment_status,
    });

    const existingOrder = await prisma.royaltyOrder.findUnique({
      where: { shop_orderId: { shop, orderId } },
    });

    // console.log("existing********ordeer**************", !!existingOrder);

    const productIds: string[] = body.line_items
      ?.map((item: ShopifyLineItem) => item.product_id?.toString())
      .filter(Boolean) as string[];

    if (!productIds?.length) {
      return NextResponse.json({
        success: true,
        message: `Order ${orderId} has no valid products`,
      });
    }

    const productIdGids = productIds.map((id) => `gid://shopify/Product/${id}`);
    let newLineItems: any[] = [];

    if (!existingOrder) {
      const result = await prisma.$transaction(
        async (tx) => {
          // Get royalty config
          const allRoyalties = await tx.productRoyalty.findMany({
            where: {
              shop,
              // inArchive: false,
              OR: [
                { shopifyId: { in: productIds } },
                { shopifyId: { in: productIdGids } },
              ],
            },
          });

          const royaltiesMap = new Map<string, typeof allRoyalties>();
          allRoyalties.forEach((royalty) => {
            const numericId = royalty.shopifyId.includes("gid://")
              ? royalty.shopifyId.replace("gid://shopify/Product/", "")
              : royalty.shopifyId;

            if (!royaltiesMap.has(numericId)) royaltiesMap.set(numericId, []);
            royaltiesMap.get(numericId)!.push(royalty);
          });

          const lineItemsToAdd: any[] = [];
          const royaltyUpdates: Array<{
            id: string;
            quantity: number;
            amount: number;
          }> = [];

          // Process line items
          for (const item of body.line_items) {
            const productId = item.product_id?.toString();

            if (!productId) continue;

            // const royalties = royaltiesMap.get(productId) || [];
            // if (!royalties.length) continue;
            // const royalties = (royaltiesMap.get(productId) || []).filter(
            //   (r) => !r.inArchive,
            // );
            const royalties = royaltiesMap.get(productId) || [];
            if (!royalties.length) continue;
            if (!royalties.length) continue;

            const quantity = item.quantity;
            const unitPrice = parseFloat(item.price);
            const lineTotal = unitPrice * quantity;

            for (const royalty of royalties) {
              // Calculate royalty in original currency
              const royaltyAmount = (lineTotal * royalty.royality) / 100;

              // Convert to store currency if different
              let storeRoyaltyAmount = royaltyAmount;
              if (currency !== storeCurrency) {
                storeRoyaltyAmount = await convertCurrency(
                  royaltyAmount,
                  currency,
                  storeCurrency,
                );
              }

              // Convert unit price to store currency if different
              let storeUnitPrice = unitPrice;
              if (currency !== storeCurrency) {
                storeUnitPrice = await convertCurrency(
                  unitPrice,
                  currency,
                  storeCurrency,
                );
              }

              lineItemsToAdd.push({
                lineItemId: item.id?.toString(),
                productId: royalty.productId,
                title: item.title,
                productRoyaltyId: royalty.id,

                variantId: item.variant_id?.toString() || "",
                variantTitle: item.variant_title || null,
                designerId: royalty.designerId,
                productRoyaltyAmount: storeRoyaltyAmount,
                quantity,
                unitPrice: storeUnitPrice,
                royaltyPercentage: royalty.royality,
              });

              royaltyUpdates.push({
                id: royalty.id,
                quantity,
                amount: storeRoyaltyAmount,
              });
            }
          }

          if (lineItemsToAdd.length === 0) return null;
          for (const li of lineItemsToAdd) {
            if (li.designerId && li.royaltyPercentage !== undefined) {
              await tx.notification.create({
                data: {
                  type: "royalty_order",
                  message: `Order created for "${shop}" product Name  "${li.title}" at ${li.royaltyPercentage}% royalty`,
                  shop,
                  designerId: li.designerId,
                },
              });
              // console.log(
              //   `royalty notification created for ${li.title} (Designer: ${li.designerId})`,
              // );
            }
          }

          // Update product royalties
          await Promise.all(
            royaltyUpdates.map(async (update) => {
              const productRoyalty = await tx.productRoyalty.findUnique({
                where: { id: update.id },
              });

              // Force TypeScript to treat totalRoyaltyEarned as object
              const prev = (productRoyalty?.totalRoyaltyEarned as {
                amount: number;
                currency: string;
                usdAmount: number;
              }) || { amount: 0, currency: storeCurrency, usdAmount: 0 };

              // Convert current royalty to USD
              // const usdAmount = await convertCurrency(
              //   update.amount,
              //   storeCurrency,
              //   "USD",
              // );
              const usdAmount =
                storeCurrency === "USD"
                  ? update.amount
                  : await convertCurrency(update.amount, storeCurrency, "USD");

              const newTotal = {
                amount: prev.amount + update.amount,
                currency: storeCurrency,
                usdAmount: prev.usdAmount + usdAmount,
              };

              return tx.productRoyalty.update({
                where: { id: update.id },
                data: {
                  totalSold: { increment: update.quantity },
                  totalRoyaltyEarned: newTotal,
                },
              });
            }),
          );

          const calculatedRoyaltyAmount = lineItemsToAdd.reduce(
            (sum, li) => sum + li.productRoyaltyAmount,
            0,
          );

          // Convert royalty amount to USD
          let convertedcurrencyamountroyality = calculatedRoyaltyAmount;
          if (storeCurrency !== "USD") {
            convertedcurrencyamountroyality = await convertCurrency(
              calculatedRoyaltyAmount,
              storeCurrency,
              "USD",
            );
          }

          // Calculate total order amount
          const totalOrderAmount = body.line_items.reduce(
            (sum: number, li: any) => sum + parseFloat(li.price) * li.quantity,
            0,
          );

          // Convert order total to store currency
          let orderProductTotalAmount = totalOrderAmount;
          if (currency !== storeCurrency) {
            orderProductTotalAmount = await convertCurrency(
              totalOrderAmount,
              currency,
              storeCurrency,
            );
          }

          // return tx.royaltyOrder.create({
          //   data: {
          //     shop,
          //     orderId,
          //     orderName,
          //     currency,
          //     lineItem: lineItemsToAdd,
          //     calculatedRoyaltyAmount,
          //     convertedCurrencyAmountRoyality: convertedcurrencyamountroyality,
          //     orderProductTotalAmount,
          //     createdAt,
          //   },
          // });
          const royaltyOrder = await tx.royaltyOrder.create({
            data: {
              shop,
              orderId,
              orderName,
              currency,
              lineItem: lineItemsToAdd.map(
                ({ productRoyaltyId, ...rest }) => rest,
              ),
              calculatedRoyaltyAmount,
              convertedCurrencyAmountRoyality: convertedcurrencyamountroyality,
              orderProductTotalAmount,
              createdAt,
            },
          });

          await createRoyaltyProductHistory({
            tx,
            shop,
            royaltyOrder,
            lineItemsToAdd,
            allRoyalties,
          });
          // console.log(
          //   "``````````````******````````createRoyaltyProductHistory",
          //   createRoyaltyProductHistory,
          // );
          return royaltyOrder;
        },
        { timeout: 20000, maxWait: 20000 },
      );
    } else {
      console.log("existing**********************");

      const allRoyalties = await prisma.productRoyalty.findMany({
        where: {
          shop,
          OR: [
            { shopifyId: { in: productIds } },
            { shopifyId: { in: productIdGids } },
          ],
        },
      });

      await createRoyaltyProductHistory({
        tx: prisma,
        shop,
        royaltyOrder: existingOrder,
        lineItemsToAdd: body.line_items
          .map((item: any) => {
            const royalty = allRoyalties.find(
              (r: any) => r.productId === item.product_id?.toString(),
            );

            if (!royalty) return null;

            return {
              productId: item.product_id?.toString(),
              title: item.title,
              variantId: item.variant_id?.toString() || "",
              lineItemId: item.id?.toString(),
              productRoyaltyId: royalty.id,
            };
          })
          .filter(Boolean),
        allRoyalties,
      });

      const existingLineItemIds: string[] =
        (existingOrder?.lineItem
          ?.map((item) => item.lineItemId?.toString())
          .filter(Boolean) as string[]) || [];

      // console.log(
      //   ` Existing lineItem IDs in order ${orderId}:`,
      //   existingLineItemIds,
      // );

      const incomingLineItemIds: string[] = body.line_items
        ?.map(
          (item: ShopifyLineItem) =>
            item.id?.toString() || item.line_item_id?.toString(),
        )
        .filter(Boolean) as string[];

      console.log(` Incoming lineItem IDs from webhook:`, incomingLineItemIds);

      // Find new lineItem IDs that don't exist in current order
      const newLineItemIds = incomingLineItemIds.filter(
        (id) => !existingLineItemIds.includes(id),
      );

      if (newLineItemIds.length) {
        // console.log(
        //   ` Found ${newLineItemIds.length} new line items:`,
        //   newLineItemIds,
        // );

        // Process only the new line items
        const newLineItems = body.line_items.filter((item: ShopifyLineItem) => {
          const lineItemId =
            item.id?.toString() || item.line_item_id?.toString();
          return lineItemId && newLineItemIds.includes(lineItemId);
        });
        if (!newLineItems.length) {
          // console.log("✅ No new line items found");
          return NextResponse.json({ success: true });
        }

        // console.log(
        //   "Processing new line items:",
        //   newLineItems.map((li: any) => ({
        //     lineItemId: li.id || li.line_item_id,
        //     productId: li.product_id,
        //     variantId: li.variant_id,
        //     title: li.title,
        //   })),
        // );

        // Now process these newLineItems...
      }
      // Find new variant IDs that don't exist in current order
      // const newVariantIds = incomingVariantIds.filter(
      //   (id) => !existingVariantIds.includes(id),
      // );
      /* ---------------------------------------------------- */
      /* 🔎 EXISTING ORDER LINE ITEM MAP (BY lineItemId) */
      /* ---------------------------------------------------- */
      const existingLineItemMap = new Map(
        (existingOrder?.lineItem || []).map((li) => [
          li.lineItemId?.toString(),
          li,
        ]),
      );

      /* ---------------------------------------------------- */
      /* 🆕 NEW LINE ITEMS (NOT IN DB) */
      /* ---------------------------------------------------- */
      const newLineItems = body.line_items.filter((item: any) => {
        const lineItemId = item.id?.toString();
        return lineItemId && !existingLineItemMap.has(lineItemId);
      });

      // console.log("newLineItems", newLineItems);
      const updatedLineItemsArray = body.line_items.filter(
        (item: { id: { toString: () => any }; quantity: any; price: any }) => {
          const lineItemId = item.id?.toString();
          if (!lineItemId || !existingLineItemIds.includes(lineItemId))
            return false;

          const existingItem = existingOrder.lineItem.find(
            (li) => li.lineItemId?.toString() === lineItemId,
          );
          if (!existingItem) return false;

          return (
            Number(item.quantity) !== Number(existingItem.quantity) ||
            Number(item.price) !== Number(existingItem.unitPrice)
          );
        },
      );

      // console.log(
      //   "🔄 Updated line items (quantity/price changed):",
      //   updatedLineItemsArray.length,
      // );

      /* ---------------------------------------------------- */
      if (!newLineItems.length && !updatedLineItemsArray.length) {
        // console.log("✅ No new or updated line items");
      }
      const newlineItemIds = body.line_items
        .filter((item: ShopifyLineItem) => {
          const lineItemId = item.id?.toString();
          if (!lineItemId) return false;

          const existing = existingOrder.lineItem.find(
            (li) => li.lineItemId?.toString() === lineItemId,
          );

          if (!existing) return true;

          if (
            Number(item.quantity) !== Number(existing.quantity) ||
            Number(item.price) !== Number(existing.unitPrice)
          ) {
            return true;
          }

          return false;
        })
        .map((item: ShopifyLineItem) => item.id!.toString());

      if (newlineItemIds.length) {
        console.log("*****************new", newlineItemIds);

        // Filter items by their line item ID
        const lineItemsToProcess = body.line_items?.filter(
          (item: ShopifyLineItem) =>
            item.id && newlineItemIds.includes(item.id.toString()),
        );

        const productIds: string[] = lineItemsToProcess.map(
          (item: ShopifyLineItem) => item.product_id?.toString(),
        );

        // console.log("*****************new productIds", productIds);

        const allRoyalties = await prisma.productRoyalty.findMany({
          where: {
            shop,
            // inArchive: false,
            OR: [
              { shopifyId: { in: productIds } },
              { shopifyId: { in: productIdGids } },
            ],
          },
        });

        if (allRoyalties.length) {
          // console.log("allroyalties**********", allRoyalties);

          const lineItems = [...existingOrder.lineItem];
          let totalOrderAmount = existingOrder?.orderProductTotalAmount || 0;
          let totalRoyaltyAmount = existingOrder.calculatedRoyaltyAmount || 0;

          for (const royalty of allRoyalties) {
            const matchedItems = lineItemsToProcess.filter(
              (item: ShopifyLineItem) =>
                item.product_id?.toString() === royalty.productId.toString(),
            );

            for (const item of matchedItems) {
              const quantity = Number(item.quantity) || 0;
              const unitPrice = Number(item.price) || 0;
              const lineTotal = unitPrice * quantity;

              const royaltyAmount = (lineTotal * royalty.royality) / 100;

              let storeRoyaltyAmount = royaltyAmount;
              if (currency !== storeCurrency) {
                storeRoyaltyAmount = await convertCurrency(
                  royaltyAmount,
                  currency,
                  storeCurrency,
                );
              }

              totalOrderAmount += lineTotal;
              totalRoyaltyAmount += storeRoyaltyAmount;

              lineItems.push({
                lineItemId: item.id.toString(),
                productId: royalty.productId,
                title: royalty.title,
                variantId: item.variant_id?.toString() || "",
                variantTitle: item.variant_title || "",
                designerId: royalty.designerId,
                productRoyaltyAmount: storeRoyaltyAmount,
                quantity,
                unitPrice,
                royaltyPercentage: royalty.royality,
              });
            }
          }

          let convertedCurrencyAmountRoyality = totalRoyaltyAmount;
          let orderProductTotalAmount = totalOrderAmount;
          if (storeCurrency !== "USD") {
            convertedCurrencyAmountRoyality = await convertCurrency(
              totalRoyaltyAmount,
              storeCurrency,
              "USD",
            );
          }

          console.log("*currency", currency, storeCurrency);

          if (currency !== storeCurrency) {
            // Only convert for new items, or if this is a new order
            orderProductTotalAmount = await convertCurrency(
              totalOrderAmount,
              currency,
              storeCurrency,
            );
          }
          const lineItemsToAdd: any[] = [];

          for (const royalty of allRoyalties) {
            const matchedItems = lineItemsToProcess.filter(
              (item: ShopifyLineItem) =>
                item.product_id?.toString() === royalty.productId.toString(),
            );

            for (const item of matchedItems) {
              lineItemsToAdd.push({
                productId: royalty.productId,
                title: item.title,
                variantId: item.variant_id?.toString() || "",
                productRoyaltyId: royalty.id,
                designerId: royalty.designerId,
                lineItemId: item.id?.toString(),
              });
            }
          }
          // console.log({
          //   lineItem: lineItems,
          //   calculatedRoyaltyAmount: totalRoyaltyAmount,
          //   convertedCurrencyAmountRoyality,
          //   orderProductTotalAmount,
          //   currency: storeCurrency,
          // });

          await prisma.royaltyOrder.update({
            where: { shop_orderId: { shop, orderId } },
            data: {
              lineItem: lineItems,
              calculatedRoyaltyAmount: totalRoyaltyAmount,
              convertedCurrencyAmountRoyality,
              orderProductTotalAmount,
              currency: storeCurrency,
            },
          });
        }
      }
    }

    if (
      body.financial_status !== "paid" ||
      body.fulfillment_status !== "fulfilled"
    ) {
      // console.log(
      //   ` Skipping order ${orderId} → financial_status=${body.financial_status}, fulfillment_status=${body.fulfillment_status}`,
      // );
      return NextResponse.json({
        success: true,
        message: `Skipping order ${orderId} until paid + fulfilled`,
      });
    }

    const allRoyalties = await prisma.productRoyalty.findMany({
      where: {
        shop,
        // inArchive: false,
        OR: [
          { shopifyId: { in: productIds } },
          { shopifyId: { in: productIdGids } },
        ],
      },
    });

    if (!allRoyalties.length) {
      return NextResponse.json({
        success: true,
        message: `Order ${orderId} has no royalty setup`,
      });
    }

    // Build lookup map by numeric productId
    const royaltiesMap = new Map<string, typeof allRoyalties>();
    allRoyalties.forEach((royalty) => {
      const numericId = royalty.shopifyId.includes("gid://")
        ? royalty.shopifyId.replace("gid://shopify/Product/", "")
        : royalty.shopifyId;

      if (!royaltiesMap.has(numericId)) royaltiesMap.set(numericId, []);
      royaltiesMap.get(numericId)!.push(royalty);
    });

    // Prepare line items for royalty transactions and orders
    const lineItemsToAdd: any[] = [];
    for (const item of body.line_items as ShopifyLineItem[]) {
      const productIdNumeric = item.product_id?.toString();
      if (!productIdNumeric) continue;

      const royalties = royaltiesMap.get(productIdNumeric) || [];
      // .filter(
      //   (r) => !r.inArchive,
      // );
      if (!royalties.length) continue;

      const quantity = Number(item.quantity) || 0;
      const unitPrice = Number(item.price) || 0;
      const lineTotal = unitPrice * quantity;

      for (const royalty of royalties) {
        // Check expiry date before processing
        // if (royalty.expiry) {
        //   const expiryDate = new Date(royalty.expiry);
        //   if (expiryDate.getTime() < Date.now()) {
        //     console.log(
        //       `⚠️ Skipping expired royalty for product ${productIdNumeric} - ${item.title}`,
        //     );
        //     continue;
        //   }
        // }

        const history = await prisma.royaltyProductHistory.findFirst({
          where: {
            shop,
            royaltyOrderId: existingOrder?.id,
            status: "enabled",
            expiry: false,
          },
        });
        console.log("==============history-----------", history);

        console.log("==============shop-----------", shop);

        if (!history) {
          console.log(
            `⏭️ Skipping transaction for expired/disabled product ${existingOrder?.id} - ${shop}`,
          );
          continue;
        }
        const royaltyAmount = (lineTotal * royalty.royality) / 100;

        let storeRoyaltyAmount = royaltyAmount;
        if (currency !== storeCurrency) {
          storeRoyaltyAmount = await convertCurrency(
            royaltyAmount,
            currency,
            storeCurrency,
          );
        }

        lineItemsToAdd.push({
          productId: royalty.productId,
          title: item.title,
          lineItemId: item.id?.toString(),

          variantId: item.variant_id?.toString() || "",
          variantTitle: item.variant_title || "",
          designerId: royalty.designerId,
          productRoyaltyAmount: {
            original: royaltyAmount,
            store: storeRoyaltyAmount,
          },
          quantity,
          unitPrice,
          royaltyPercentage: royalty.royality,
          expiry: royalty.expiry,
        });
      }
    }

    if (!lineItemsToAdd.length) {
      return NextResponse.json({
        success: true,
        message: `Order ${orderId} has no valid royalty items (may be expired)`,
      });
    }

    const transactionResults = await Promise.allSettled(
      lineItemsToAdd.map(async (li) => {
        let history = await prisma.royaltyProductHistory.findFirst({
          where: {
            shop,
            royaltyOrderId: existingOrder?.id,
            productId: li.productId,
            variantId: li.variantId,
            status: "enabled",
            expiry: false,
          },
        });
        console.log("history*******************", history);
        if (!history) {
          const productRoyalty = await prisma.productRoyalty.findFirst({
            where: {
              shop,
              productId: li.productId,
              designerId: li.designerId,
              inArchive: false,
            },
          });

          if (!productRoyalty) {
            console.log(`⏭️ Skipping ${li.title} → No royalty config found`);
            return null;
          }

          if (
            productRoyalty.expiry &&
            new Date(productRoyalty.expiry).getTime() < Date.now()
          ) {
            console.log(`⚠️ Skipping ${li.title} → royalty expired`);
            return null;
          }

          // Optional: you can ALSO create history here if you want persistence
        }

        // if (li.expiry) {
        //   const expiryDate = new Date(li.expiry);
        //   if (expiryDate.getTime() < Date.now()) {
        //     console.log(
        //       `⚠️ Skipping transaction for ${li.title} → royalty expired`,
        //     );
        //     return null;
        //   }
        // }

        try {
          await createRoyaltyTransactionForOrder({
            shop,
            orderId,
            orderName,
            productId: li.productId,
            variantId: li.variantId,
            lineItemId: li.lineItemId,
            description: `Royalty payment for order ${orderName} - ${li.title}`,
            price: li.productRoyaltyAmount.store,
            currency: storeCurrency,
            royaltyPercentage: li.royaltyPercentage,
            designerId: li.designerId,
            shopifyTransactionChargeId: "",
          });
          // console.log(` Created transaction for ${li.title}`);
        } catch (error: any) {
          if (
            error.message?.includes("already exists") ||
            error.message?.includes("Transaction already exists")
          ) {
            // console.log(
            //   `⚠️ Transaction already exists for ${li.title} → Skipping`,
            // );
            return null;
          }
          console.error(` Error creating transaction for ${li.title}:`, error);
          throw error;
        }
      }),
    );

    const failedTransactions = transactionResults.filter(
      (r): r is PromiseRejectedResult => r.status === "rejected",
    );

    if (failedTransactions.length > 0) {
      console.warn(
        `⚠️ ${failedTransactions.length} royalty transactions failed for order ${orderId}`,
      );
      return NextResponse.json(
        {
          success: false,
          message: `${failedTransactions.length} transactions failed`,
        },
        { status: 500 },
      );
    }

    const successfulTransactions = transactionResults.filter(
      (r) => r.status === "fulfilled" && r.value !== null,
    ).length;

    console.log(
      ` Order ${orderId} processed with ${successfulTransactions} royalty transactions created`,
    );

    return NextResponse.json({
      success: true,
      royaltyOrder: {
        orderId,
        orderName,
        totalItems: lineItemsToAdd.length,
        transactionsCreated: successfulTransactions,
      },
    });
  } catch (error: any) {
    console.error(" Error processing order webhook:", error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Internal Server Error",
        message: "Failed to process order webhook",
      },
      { status: 500 },
    );
  }
}
