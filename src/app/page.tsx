import { HomePage } from "@/home/HomePage";
import { product } from "./product";

export default function Page() {
  return (
    <>
      <script type="application/ld+json">
        {JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: product.name,
          url: product.url,
          description: product.headline,
          applicationCategory: "UtilitiesApplication",
          operatingSystem: "Any",
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        })}
      </script>
      <HomePage />
    </>
  );
}
