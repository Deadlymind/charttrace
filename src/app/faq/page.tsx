import { pageMetadata } from "../meta";
import "../pages.css";

export const metadata = pageMetadata("/faq/", "FAQ", "How accurate a reading is, which charts ChartTrace can read, where files are processed and how to keep your work.");

const questions: { question: string; answer: string[] }[] = [
  {
    question: "How accurate is the result?",
    answer: ["On a clean picture the middle of a line is found to about a tenth of a pixel. What that means in numbers depends on the picture: if 400 pixels stand for 100 degrees, one pixel is a quarter of a degree.", "The editor tells you what one pixel is worth on your chart, and measures how far the result lies from the line it was read from. The values remain estimates: they are as good as the picture and the pins."],
  },
  {
    question: "Which charts can it read?",
    answer: ["Line charts, area charts, bar charts and histograms, scatter charts, and anything else that has two straight axes, if you set the points by hand. Axes can be linear or logarithmic, and the page may lie a little askew.", "Of an area that lies on another one, and of bars that stand on others, you get the upper edge: the sum of everything below it. ChartTrace says so when it sees one."],
  },
  {
    question: "What can it not read?",
    answer: ["Pie charts, radar charts, maps and charts drawn in perspective. Two series of exactly the same colour that run on top of each other cannot be told apart either: there, set the points by hand."],
  },
  {
    question: "Can it open a PDF?",
    answer: ["Not directly. Enlarge the page until the chart fills your screen, take a screenshot and paste it into the editor."],
  },
  {
    question: "Does it read the numbers on the axes?",
    answer: ["It tries to, and in a clear picture it mostly succeeds. ChartTrace compares the printed digits with those of many typefaces. Thousands, percentages and currency signs are fine too.", "It fills in a value only if at least three printed numbers fit one even scale, so a single slip does not decide. It can still be wrong: compare the four values with the picture before you go on. Slanted, tiny or handwritten numbers are left to you."],
  },
  {
    question: "Can an axis carry dates?",
    answer: ["Yes. Type both dates at the pins, for example 2024-03-31 or Mar 2024, and ChartTrace counts the days between them. The points then stand on the first of each month, or on whatever step you choose, and the table holds dates that every spreadsheet understands. Times of day are not supported."],
  },
  {
    question: "Where are my files processed?",
    answer: ["In this browser, on your device. There is no upload and no account. Once you have opened ChartTrace, it also works without a connection."],
  },
  {
    question: "How do I keep my work?",
    answer: ["The editor remembers the last chart and everything you did to it, and brings it back the next time you open it in this browser. To keep more than one, or to go on elsewhere, save a project file."],
  },
];

export default function Page() {
  return (
    <article className="wide article entries faq">
      <h1>FAQ</h1>
      {questions.map(({ question, answer }) => (
        <section key={question}>
          <h2>{question}</h2>
          {answer.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </section>
      ))}
      <div className="row">
        <a href="/editor/" className="button main">
          Open the editor
        </a>
        <a href="/guide/">How it works</a>
      </div>
    </article>
  );
}
