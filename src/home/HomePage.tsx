"use client";
import { t } from "@/i18n";
import { readableSize, toast, useIntake, writeKey } from "@/kit";
import { acceptedPictures, type Handover, handoverKey, largestPicture } from "@/editor/handover";
import { useLocale } from "@/use-locale";
import { Damage } from "./Damage";
import { Drawer } from "./Drawer";
import { Hero } from "./Hero";
import { TakeAway } from "./TakeAway";
import { useHats } from "./useHats";
import "./home.css";

export function HomePage() {
  useLocale();
  const hats = useHats();
  /** Leaves something on this device for the editor to pick up. */
  const hand = async (what: Handover) => {
    try {
      await writeKey(handoverKey, what);
      location.assign("/editor/");
    } catch {
      toast.error(t("This browser does not let ChartTrace hand the picture over."), { description: t("Open the editor and choose the picture there.") });
    }
  };
  const intake = useIntake({
    accept: acceptedPictures,
    dropText: t("Drop to read this chart"),
    onFiles: ([file]) => {
      if (file.size > largestPicture) toast.error(t("This picture is too large."), { description: t("It has {size}. ChartTrace takes pictures of up to 32 MB.", { size: readableSize(file.size) }) });
      else void hand({ file });
    },
  });
  return (
    <>
      <Hero hats={hats} onOpen={intake.pick} onContinue={() => void hand({ print: "hats", values: [...hats.values] })} />
      <Drawer />
      <Damage />
      <TakeAway hats={hats} onOpen={intake.pick} />
      {intake.field}
    </>
  );
}
