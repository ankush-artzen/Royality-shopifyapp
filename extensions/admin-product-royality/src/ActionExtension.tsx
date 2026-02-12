import {
  reactExtension,
  useApi,
  AdminAction,
  BlockStack,
  InlineStack,
  Button,
  Select,
  DateField,
  TextField,
  Text,
  Banner,
  Checkbox,
  DatePicker,
} from "@shopify/ui-extensions-react/admin";
import { useState, useEffect } from "react";
import "../assets/styles.css";
const APP_URL = "https://royal-app-shop-nine.vercel.app";
const TARGET = "admin.product-details.action.render";

export default reactExtension(TARGET, () => <RoyalProductAction />);

function RoyalProductAction() {
  const { i18n, close, data } = useApi(TARGET);

  // Get product ID from the selected product
  const productId = data.selected?.[0]?.id;

  const [productTitle, setProductTitle] = useState("Product");
  const [designers, setDesigners] = useState<
    Array<{ label: string; value: string }>
  >([]);
  const [designerId, setDesignerId] = useState("");
  const [royalty, setRoyalty] = useState("10");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [shop, setShop] = useState<string>("");
  const [hasExpiry, setHasExpiry] = useState(false);
  const [expiry, setExpiry] = useState("");
  const [existingRoyal, setExistingRoyal] = useState<any>(null);
  const [isUpdateMode, setIsUpdateMode] = useState(false);
  const formatExpiryDisplay = (value: string) => {
    if (!value || !value.includes("T")) return "";

    const date = new Date(value);

    const dateStr = date.toLocaleDateString();
    const timeStr = date.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

    // timezone offset
    const offset = -date.getTimezoneOffset();
    const sign = offset >= 0 ? "+" : "-";
    const hours = String(Math.floor(Math.abs(offset) / 60)).padStart(2, "0");
    const minutes = String(Math.abs(offset) % 60).padStart(2, "0");

    return `${dateStr} • ${timeStr} (${tz}, GMT${sign}${hours}:${minutes})`;
  };

  useEffect(() => {
    if (!productId) return;

    (async () => {
      try {
        // Fetch product title
        const productQuery = {
          query: `query Product($id: ID!) {
            product(id: $id) { id title }
          }`,
          variables: { id: productId },
        };

        const productRes = await fetch("shopify:admin/api/graphql.json", {
          method: "POST",
          body: JSON.stringify(productQuery),
        });

        if (productRes.ok) {
          const productData = await productRes.json();
          setProductTitle(productData.data?.product?.title || "Product");
        }

        // Fetch shop
        const shopQuery = {
          query: `query { shop { myshopifyDomain } }`,
        };

        const shopRes = await fetch("shopify:admin/api/graphql.json", {
          method: "POST",
          body: JSON.stringify(shopQuery),
        });

        if (shopRes.ok) {
          const shopData = await shopRes.json();
          const domain = shopData.data?.shop?.myshopifyDomain;
          if (domain) setShop(domain);
        }
      } catch (err) {
        console.error("Error loading product/shop:", err);
      }
    })();
  }, [productId]);

  useEffect(() => {
    if (!productId || !shop) return;

    (async () => {
      try {
        const pid = productId.split("/").pop();

        const checkRes = await fetch(
          `${APP_URL}/api/royality/check?productId=${pid}&shop=${shop}`,
        );

        const checkJson = await checkRes.json();

        if (checkJson.exists) {
          const existing = checkJson.data;

          setExistingRoyal(existing);
          setIsUpdateMode(true);

          setDesignerId(existing.designerId);
          setRoyalty(String(existing.royality));

          if (existing.expiry) {
            const dt = new Date(existing.expiry);
            setExpiry(
              `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
                dt.getDate(),
              ).padStart(
                2,
                "0",
              )}T${String(dt.getHours()).padStart(2, "0")}:${String(
                dt.getMinutes(),
              ).padStart(2, "0")}`,
            );
            setHasExpiry(true);
          } else {
            setHasExpiry(false);
            setExpiry("");
          }
        } else {
          // New product → empty form
          setIsUpdateMode(false);
          setDesignerId("");
          setRoyalty("10");
          setExpiry("");
          setHasExpiry(false);
        }
      } catch (err) {
        console.error("Error checking royalty:", err);
      }
    })();
  }, [productId, shop]);

  const handleSubmit = async () => {
    console.log("handleSubmit called", {
      isUpdateMode,
      productId,
      designerId,
      royalty,
    });

    if (!productId) {
      setError("Product ID is missing");
      return;
    }

    if (!designerId || designerId === "") {
      setError("Please select a designer");
      return;
    }

    const numericRoyalty = parseFloat(royalty);
    if (isNaN(numericRoyalty) || numericRoyalty < 0 || numericRoyalty > 100) {
      setError("Royalty must be between 0 and 100");
      return;
    }

    // Validate expiry
    // let expiryISO: string | null = null;

    // if (hasExpiry) {
    //   if (!expiry) {
    //     setError("Please select an expiry date");
    //     return;
    //   }

    //   const dt = new Date(expiry);
    //   if (isNaN(dt.getTime())) {
    //     setError("Invalid expiry date format");
    //     return;
    //   }

    //   expiryISO = dt.toISOString();
    // }
    let expiryISO: string | null = null;

    if (hasExpiry) {
      if (expiry && expiry.trim() !== "") {
        const dt = new Date(expiry);
        if (!isNaN(dt.getTime())) {
          expiryISO = dt.toISOString();
        } else {
          setError("Invalid expiry date");
          return;
        }
      } else {
        // expiry selected YES but no date entered → treat as null
        expiryISO = null;
      }
    } else {
      // User selected "No expiry"
      expiryISO = null;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      if (!shop) {
        // Try to fetch shop info if not already loaded
        const shopQuery = {
          query: `query {
            shop {
              myshopifyDomain
            }
          }`,
        };

        const shopRes = await fetch("shopify:admin/api/graphql.json", {
          method: "POST",
          body: JSON.stringify(shopQuery),
        });

        if (shopRes.ok) {
          const shopData = await shopRes.json();
          if (shopData.data?.shop?.myshopifyDomain) {
            setShop(shopData.data.shop.myshopifyDomain);
          }
        }
      }

      if (!shop) {
        throw new Error("Shop information is missing. Please try again.");
      }

      // Fetch product details
      const productQuery = {
        query: `query Product($id: ID!) {
          product(id: $id) {
            id
            title
            featuredImage {
              url
            }
            variants(first: 1) {
              edges {
                node {
                  price
                }
              }
            }
          }
        }`,
        variables: { id: productId },
      };

      const productRes = await fetch("shopify:admin/api/graphql.json", {
        method: "POST",
        body: JSON.stringify(productQuery),
      });

      if (!productRes.ok) {
        throw new Error("Failed to fetch product details");
      }

      const productData = await productRes.json();
      const product = productData.data?.product;

      if (!product) {
        throw new Error("Product not found");
      }

      // Prepare payload
      const payload = {
        designerId,
        productId: product.id.split("/").pop() || productId,
        title: product.title,
        image: product.featuredImage?.url || null,
        royality: numericRoyalty,
        price: parseFloat(product.variants?.edges?.[0]?.node?.price || "0"),
        shopifyId: product.id.split("/").pop() || productId,
        expiry: expiryISO,
      };

      let endpoint: string;
      let method: string;

      if (isUpdateMode && existingRoyal) {
        // Update existing royalty
        endpoint = `${APP_URL}/api/royality/product/${existingRoyal.shopifyId}/edit?shop=${shop}`;
        method = "PUT";
      } else {
        // Create new royalty
        endpoint = `${APP_URL}/api/royality/product/create?shop=${shop}`;
        method = "POST";
      }

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const result = await res.json();

      if (res.ok) {
        if (isUpdateMode) {
          setSuccess(result.message || "Royalty updated successfully!");
        } else {
          setSuccess(result.message || "Product added to Royal successfully!");
        }

        // Refresh the existing data
        if (isUpdateMode) {
          const updatedData = { ...existingRoyal, ...payload };
          setExistingRoyal(updatedData);
        } else {
          // Set as existing for next time
          setExistingRoyal({ ...payload, id: result.id });
          setIsUpdateMode(true);
        }

        // Close after a short delay
        setTimeout(() => {
          close();
        }, 1500);
      } else {
        setError(
          result.error ||
            `Failed to ${isUpdateMode ? "update" : "add"} royalty`,
        );
      }
    } catch (err: any) {
      console.error(
        `Error ${isUpdateMode ? "updating" : "adding"} royalty:`,
        err,
      );
      setError(err.message || "An error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AdminAction
      primaryAction={
        <Button
          onPress={handleSubmit}
          disabled={!productId || !designerId || loading}
        >
          {loading
            ? isUpdateMode
              ? "Updating..."
              : "Adding..."
            : isUpdateMode
              ? "Update Royalty"
              : "Add to Royal"}
        </Button>
      }
      secondaryAction={
        <Button
          onPress={() => {
            console.log("closeeee");
            close();
          }}
        >
          Cancel
        </Button>
      }
    >
      <BlockStack gap="base">
        <Text fontWeight="bold">
          {isUpdateMode ? "Update Product Royalty" : "Add Product to Royal"}
        </Text>

        <Text>Product: {productTitle}</Text>

        {/* {isUpdateMode && existingRoyal && (
          <Banner tone="info" title="This product already has a royalty assigned">
            <BlockStack>
              <Text>
                Designer: <b>{existingRoyal.designerId}</b>
              </Text>
              <Text>
                Current Royalty: <b>{existingRoyal.royality}%</b>
              </Text>
              <Text>
                Expiry:{" "}
                <b>
                  {existingRoyal.expiry
                    ? new Date(existingRoyal.expiry).toLocaleDateString() + ' ' + 
                      new Date(existingRoyal.expiry).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})
                    : "No expiry"}
                </b>
              </Text>
              <Text>You can update the royalty or expiry below.</Text>
            </BlockStack>
          </Banner>
        )} */}
        {isUpdateMode && existingRoyal && (
          <Banner tone="info" title="Royalty already assigned to this product">
            <BlockStack>
              <Text>
                <Text fontWeight="bold">Designer:</Text>{" "}
                <Text>{existingRoyal.designerId}</Text>
              </Text>

              <Text>
                <Text fontWeight="bold">Current Royalty:</Text>{" "}
                <Text>{existingRoyal.royality}%</Text>
              </Text>

              <Text>
                <Text fontWeight="bold">Expiry:</Text>{" "}
                <Text>
                  {existingRoyal.expiry
                    ? `${new Date(existingRoyal.expiry).toLocaleDateString()} • ${new Date(
                        existingRoyal.expiry,
                      ).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}`
                    : "No expiry"}
                </Text>
              </Text>

              <Text>
                You can modify the royalty Percentage or expiry date below.
              </Text>
            </BlockStack>
          </Banner>
        )}

        {error && (
          <Banner tone="critical" title="Error">
            {error}
          </Banner>
        )}

        {success && (
          <Banner tone="success" title="Success">
            {success}
          </Banner>
        )}

        {/* {designers.length === 0 && !error && <Text>Loading designers...</Text>} */}

        <TextField
          label="Enter Designer ID"
          value={designerId}
          onChange={(value) => {
            const sanitized = String(value || "")
              .toUpperCase()
              .replace(/\s/g, "")
              .slice(0, 11);

            setDesignerId(sanitized);

            if (sanitized.length === 11) {
              setError(null);
            }
          }}
          disabled={loading || isUpdateMode}
        />

        <TextField
          label="Royalty Percentage (%)"
          value={royalty}
          onChange={(value) => {
            const numericValue = value.replace(/[^0-9.]/g, "");
            if (
              numericValue === "" ||
              (!isNaN(parseFloat(numericValue)) &&
                parseFloat(numericValue) >= 0 &&
                parseFloat(numericValue) <= 100)
            ) {
              setRoyalty(numericValue);
            }
          }}
        />

        <BlockStack gap="base">
          {/* <Text fontWeight="bold">Expiry Date & Time</Text> */}
          <Checkbox
            label="Set Expiry Date"
            value={hasExpiry}
            onChange={(value) => {
              if (value) {
                setHasExpiry(value);
              } else {
                setHasExpiry(false);
                // setExpiry(null);
              }
            }}
          />
          {hasExpiry && (
            <BlockStack gap="base">
              <DatePicker
                selected={expiry ? expiry.split("T")[0] : undefined}
                onChange={(selected) => {
                  if (!selected) return;

                  const dateOnly = selected.toString();
                  const time = expiry.includes("T")
                    ? expiry.split("T")[1]
                    : "00:00";

                  setExpiry(`${dateOnly}T${time}`);
                }}
              />
              {expiry && (
                <Text fontWeight="bold">
                  Selected Date: <b>{expiry.split("T")[0]}</b>
                </Text>
              )}

              <InlineStack gap="base" blockAlignment="center">
                <Select
                  label="Hour"
                  value={expiry.split("T")[1]?.split(":")[0] || "00"}
                  options={Array.from({ length: 24 }, (_, i) => {
                    const hour = String(i).padStart(2, "0");
                    return { label: hour, value: hour };
                  })}
                  onChange={(hour) => {
                    const datePart = expiry.split("T")[0] || "";
                    const minutes = expiry.split("T")[1]?.split(":")[1] || "00";
                    setExpiry(`${datePart}T${hour}:${minutes}`);
                  }}
                />

                <Select
                  label="Minutes"
                  value={expiry.split("T")[1]?.split(":")[1] || "00"}
                  options={Array.from({ length: 61 }, (_, i) => {
                    const min = String(i).padStart(2, "0");
                    return { label: min, value: min };
                  })}
                  onChange={(minutes) => {
                    const m = parseInt(minutes);
                    if (isNaN(m) || m < 0 || m > 60) {
                      setError("Minutes must be between 00 and 60");
                      return;
                    }

                    setError(null);

                    const datePart = expiry.split("T")[0] || "";
                    const hour = expiry.split("T")[1]?.split(":")[0] || "00";
                    setExpiry(`${datePart}T${hour}:${minutes}`);
                  }}
                />
              </InlineStack>
            </BlockStack>
          )}
        </BlockStack>
      </BlockStack>
    </AdminAction>
  );
}
