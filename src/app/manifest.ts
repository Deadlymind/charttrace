import { appManifest } from "@/kit/manifest";
import { product } from "./product";

export const dynamic = "force-static";
export default function manifest() {
  return appManifest("charttrace", { description: product.about, themeColor: "#fffdfa", backgroundColor: "#fffdfa" });
}
