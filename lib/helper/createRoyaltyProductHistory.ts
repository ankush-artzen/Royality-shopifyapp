export async function createRoyaltyProductHistory({
  tx,
  shop,
  royaltyOrder,
  lineItemsToAdd,
  allRoyalties,
}: {
  tx: any;
  shop: string;
  royaltyOrder: any;
  lineItemsToAdd: any[];
  allRoyalties: any[];
}) {
  const existingHistories = await tx.royaltyProductHistory.findMany({
    where: {
      shop,
      royaltyOrderId: royaltyOrder.id,
    },
  });
  console.log("existingHistories------", existingHistories);

  const existingMap = new Set(
    existingHistories.map((h: any) => h.productRoyaltyId),
  );
  console.log("existingMap------", existingMap);

  const newItems = lineItemsToAdd.filter(
    (li) => !existingMap.has(li.productRoyaltyId),
  );
  console.log("newItems``````````", newItems);
  if (!newItems.length) {
    console.log("⏭ No new royalty product history needed");
    return;
  }

  await tx.royaltyProductHistory.createMany({
    data: newItems.map((li) => {
      const royalty = allRoyalties.find((r) => r.id === li.productRoyaltyId);

      const isExpired =
        royalty?.expiry && new Date(royalty.expiry).getTime() < Date.now();

      return {
        shop,
        productId: li.productId,
        title: li.title,
        variantId: li.variantId || "",
        status: royalty?.inArchive || isExpired ? "disabled" : "enabled",
        expiry: Boolean(isExpired),
        productRoyaltyId: li.productRoyaltyId,
        royaltyOrderId: royaltyOrder.id,
      };
    }),
  });

  console.log(`✅ Created ${newItems.length} new royalty product histories`);
}
