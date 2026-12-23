"use client";
import { t } from "@/i18n";
import { printed, useApple } from "@/kit";
import { useLocale } from "@/use-locale";

/** Most charts are screenshots, and those need no file: said where there is a keyboard. */
export function PasteHint() {
  useLocale();
  const apple = useApple();
  return <p className="quiet paste-hint">{t("or paste a screenshot with {keys}", { keys: printed("mod+v", apple).join(apple ? "" : "+") })}</p>;
}
