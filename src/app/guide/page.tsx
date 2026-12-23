import { pageMetadata } from "../meta";
import { GuideFigure } from "./Figure";
import "../pages.css";

export const metadata = pageMetadata("/guide/", "How it works", "Set four pins on the axes, click a line, a bar or a dot, check the reading against the picture and save the numbers.");

const steps = [
  {
    title: "Open the picture",
    text: ["Choose a PNG, JPG or WebP, drop it on the page, or paste a screenshot. A photo that lies askew is turned straight.", "The larger the chart is in the picture, the better. Enlarge it on screen before you take the screenshot."],
  },
  {
    title: "Tell it what the axes say",
    text: ["ChartTrace looks for the axes, puts four pins on them and reads the numbers printed beside them. Check these values, or type in your own. Dates are fine too: 2024-03-31, Mar 2024 or 31.3.2024.", "Drag a pin to move it. Pins belong on two marks of each axis, as far apart as possible. Turn on the logarithmic scale if equal steps multiply the value.", "Names along an axis are counted from 1 on. Type them once, or paste them from a spreadsheet, and they stand in the table."],
  },
  {
    title: "Click what you want to read",
    text: ["Click a line, a bar or a dot, and ChartTrace picks the tool for it. Line follows a colour from end to end. Bars and Dots find everything that looks like the one you clicked. By hand sets a point wherever you click.", "Each chart holds up to six series. Points can be dragged, nudged with the arrow keys, added and deleted."],
  },
  {
    title: "Check the reading",
    text: ["Where ChartTrace is not sure, a sign stands beside the series, with the reason. Compare that place with the picture, then press “I have checked it”.", "The tracing paper lays the result over the original. The check measures the distance between the two along the whole line and shows where it is largest.", "It also tells you how close a single reading is likely to be. That is worked out from your picture: a thick, dusty line is read less exactly than a thin, clean one."],
  },
  {
    title: "Save the numbers",
    text: ["Save a CSV, TSV or JSON file, copy the table, or send it to ChartSnap and draw the chart anew.", "The project file holds the picture together with all your work, to go on later or on another computer."],
  },
];

const arrows = ["←", "↑", "↓", "→"];
const keys: [string, string[]][] = [
  ["Open a chart", ["Ctrl", "O"]],
  ["Save the table", ["Ctrl", "S"]],
  ["Undo", ["Ctrl", "Z"]],
  ["Redo", ["Ctrl", "Shift", "Z"]],
  ["Move the crosshair or a chosen point by one pixel", arrows],
  ["Move by ten pixels", ["Shift", ...arrows]],
  ["Click at the crosshair", ["Enter"]],
  ["Enlarge, reduce or fit the picture", ["+", "−", "0"]],
  ["Delete the chosen point", ["Delete"]],
];

export default function Page() {
  return (
    <article className="wide article guide">
      <h1>How it works</h1>
      <p className="lead guide-lead">Four pins and one click. The rest is measuring.</p>
      <GuideFigure />
      <ol className="guide-steps">
        {steps.map(({ title, text }) => (
          <li key={title}>
            <h2>{title}</h2>
            {text.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </li>
        ))}
      </ol>
      <section className="guide-keys">
        <h2>On the keyboard</h2>
        <dl>
          {keys.map(([does, combination]) => (
            <div key={does}>
              <dt>{does}</dt>
              <dd translate="no">
                {combination.map((key) => (
                  <kbd key={key}>{key}</kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
        <p className="quiet">On a Mac, use the Command key instead of Ctrl.</p>
      </section>
      <div className="row">
        <a href="/editor/" className="button main">
          Open the editor
        </a>
        <a href="/faq/">FAQ</a>
      </div>
    </article>
  );
}
