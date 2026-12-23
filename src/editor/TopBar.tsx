"use client";
import { Archive, ChevronDown, FolderOpen, Images, ImageUp, Redo2, Save, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import { PasteHint } from "@/paste-hint";
import { type PrintId, printIds, printOf } from "@/prints/prints";
import { scanOf } from "@/prints/render";
import { useLocale } from "@/use-locale";
import type { Editor } from "./useEditor";
import type { Work } from "./work";
import { titleOf } from "./words";

function Thumb({ id }: { id: PrintId }) {
  const sheet = useRef<HTMLCanvasElement>(null);
  const language = useLocale();
  const print = printOf(id);
  useEffect(() => {
    let gone = false;
    void language;
    scanOf(printOf(id), 2)
      .then(({ canvas }) => {
        const pen = sheet.current?.getContext("2d");
        if (gone || !pen || !sheet.current) return;
        pen.imageSmoothingQuality = "high";
        pen.drawImage(canvas, 0, 0, sheet.current.width, sheet.current.height);
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [id, language]);
  return <canvas ref={sheet} width={220} height={Math.round((220 * print.height) / print.width)} />;
}

/** Places a popover below its button, inside the window. */
function drop(menu: HTMLElement | null, button: HTMLElement | null): void {
  if (!menu || !button) return;
  const box = button.getBoundingClientRect();
  const width = menu.offsetWidth;
  const left = document.documentElement.dir === "rtl" ? box.right - width : box.left;
  menu.style.top = `${box.bottom + 6}px`;
  menu.style.left = `${Math.max(8, Math.min(left, window.innerWidth - width - 8))}px`;
}

type Props = { editor: Editor; work: Work; onOpen: () => void; onSaveProject: () => void };

export function TopBar({ editor, work, onOpen, onSaveProject }: Props) {
  const language = useLocale();
  const { history, edit, openPrint, draft } = editor;
  const samples = useRef<HTMLDivElement>(null);
  const samplesButton = useRef<HTMLButtonElement>(null);
  const file = useRef<HTMLDivElement>(null);
  const fileButton = useRef<HTMLButtonElement>(null);
  const [showing, setShowing] = useState(false);
  const choose = (run: () => void) => () => {
    file.current?.hidePopover();
    samples.current?.hidePopover();
    run();
  };
  /** What this browser has of the work just now. */
  const kept = () => {
    if (draft.refused) return t("This browser does not let ChartTrace keep your work. Save a project before you leave.");
    if (draft.pending) return t("Saving your last change …");
    if (!draft.savedAt) return t("Your work is kept in this browser as you go.");
    return t("Kept in this browser at {time}.", { time: new Date(draft.savedAt).toLocaleTimeString(language, { hour: "2-digit", minute: "2-digit" }) });
  };
  return (
    <div className="desk-bar">
      <input
        className="title-field"
        aria-label={t("Title")}
        value={work.title}
        placeholder={titleOf(work)}
        maxLength={120}
        data-user-content=""
        onChange={(event) => edit((now) => ({ ...now, title: event.target.value }), "title")}
      />
      <div className="desk-tools">
        <button type="button" className="button small open-chart" onClick={onOpen}>
          <ImageUp size={18} strokeWidth={1.9} aria-hidden="true" />
          <span>Open chart</span>
        </button>
        <PasteHint />
        <button ref={samplesButton} type="button" className="button small plain" popoverTarget="samples">
          <Images size={18} strokeWidth={1.9} aria-hidden="true" />
          <span>Samples</span>
          <ChevronDown size={16} strokeWidth={2} className="fold" aria-hidden="true" />
        </button>
        <button ref={fileButton} type="button" className="button small plain" popoverTarget="project">
          <Archive size={18} strokeWidth={1.9} aria-hidden="true" />
          <span>Project</span>
          <ChevronDown size={16} strokeWidth={2} className="fold" aria-hidden="true" />
        </button>
        <span className="desk-undo">
          <button type="button" className="icon-button" aria-label={t("Undo")} disabled={!history.canUndo} onClick={history.undo}>
            <Undo2 size={19} strokeWidth={1.9} aria-hidden="true" />
          </button>
          <button type="button" className="icon-button" aria-label={t("Redo")} disabled={!history.canRedo} onClick={history.redo}>
            <Redo2 size={19} strokeWidth={1.9} aria-hidden="true" />
          </button>
        </span>
      </div>
      <div
        ref={samples}
        id="samples"
        popover="auto"
        className="sheet-menu samples"
        onToggle={(event) => {
          const open = event.newState === "open";
          setShowing(open);
          if (open) drop(samples.current, samplesButton.current);
        }}
      >
        {printIds.map((id) => (
          <button key={id} type="button" onClick={choose(() => void openPrint(id, false))}>
            {showing && <Thumb id={id} />}
            <span>{t(printOf(id).title)}</span>
          </button>
        ))}
      </div>
      <div
        ref={file}
        id="project"
        popover="auto"
        className="sheet-menu"
        onToggle={(event) => {
          if (event.newState === "open") drop(file.current, fileButton.current);
        }}
      >
        <button type="button" onClick={choose(onSaveProject)}>
          <Save size={18} strokeWidth={1.8} aria-hidden="true" />
          Save project
        </button>
        <button type="button" onClick={choose(onOpen)}>
          <FolderOpen size={18} strokeWidth={1.8} aria-hidden="true" />
          Open project
        </button>
        <p className="quiet">A project file holds the picture and all your work on it.</p>
        <p className="quiet">{kept()}</p>
      </div>
    </div>
  );
}
