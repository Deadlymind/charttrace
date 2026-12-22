"use client";
import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { readKey, removeKey, toast } from "@/kit";
import { asideOf } from "@/kit/keep";
import { draftName, handoverKey } from "@/editor/handover";
import { useLocale } from "@/use-locale";

/** Removes the chart that the editor keeps on this device. */
export function ClearWork() {
  const language = useLocale();
  const [saved, setSaved] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    readKey<{ at: number }>(draftName).then(
      (draft) => setSaved(draft?.at ?? null),
      () => setSaved(null),
    );
  }, []);
  const clear = async () => {
    try {
      // The second one is the version of another tab, if there was one.
      await Promise.all([draftName, asideOf(draftName), handoverKey].map(removeKey));
      setSaved(null);
      toast.success(t("Cleared the saved work"));
    } catch {
      toast.error(t("The saved work could not be cleared."), { description: t("Clear the site data in the settings of your browser instead.") });
    }
  };
  return (
    <div className="clear-work">
      <p role="status">{saved === undefined ? t("Looking for saved work …") : saved === null ? t("There is no saved chart in this browser.") : t("A chart is saved in this browser, last changed on {date}.", { date: new Date(saved).toLocaleString(language, { dateStyle: "long", timeStyle: "short" }) })}</p>
      <button type="button" className="button" onClick={clear} disabled={!saved}>
        Clear saved work
      </button>
    </div>
  );
}
