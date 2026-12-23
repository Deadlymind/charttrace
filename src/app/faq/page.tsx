import { pageMetadata } from "../meta";
import "../pages.css";

export const metadata = pageMetadata("/faq/", "FAQ", "How accurate a reading is, which charts ChartTrace can read, where files are processed and how to keep your work.");

const questions: { question: string; answer: string[] }[] = [
  {
    question: "How accurate is the result?",
    answer: ["On a clean picture the middle of a line is found to about a tenth of a pixel. What that means in numbers depends on the picture: if 400 pixels stand for 100 degrees, one pixel is a quarter of a degree.", "The editor tells you what one pixel is worth on your chart, and measures how far the result lies from the line it was read from. The values remain estimates: they are as good as the picture and the pins."],
  },
  {
    question: "Does it notice when it is wrong?",
    answer: ["Mostly. Where a reading is in doubt, a sign appears beside the series and a sentence at the save button: a line may go on behind another one, a bar may be missing, a dot may belong to the key. The doubt stays until you have looked and pressed “I have checked it”.", "That does not catch everything. Lay the tracing paper over the picture before you use the numbers: a wrong point stands out at once."],
  },
  {
    question: "Which charts can it read?",
    answer: ["Line charts, area charts, bar charts and histograms, scatter charts, and anything else that has two straight axes, if you set the points by hand. Axes can be linear or logarithmic, and hold numbers, dates or names.", "Where bars stand on others, each value is the length of one bar. If you need the running total, choose “Where it ends” in the settings of the bars. Of an area that lies on another one you get the upper edge, the sum of both, and ChartTrace says so."],
  },
  {
    question: "What can it not read?",
    answer: ["Pie charts, radar charts, maps and charts drawn in perspective. Two lines of exactly the same colour that run on top of each other cannot be told apart either: there, set the points by hand. Dots in exactly the same place count as one."],
  },
  {
    question: "Can I photograph a page?",
    answer: ["Yes, from straight above. A picture that is more than three degrees askew is turned straight before it is read, and Undo brings back the one you opened. A page that is bent or seen from the side stays as it is.", "A photo is read less well than a screenshot. Compare the four values and the result with the picture."],
  },
  {
    question: "Can it open a PDF?",
    answer: ["Not directly. Enlarge the page until the chart fills your screen, take a screenshot and paste it into the editor."],
  },
  {
    question: "Does it read the numbers on the axes?",
    answer: ["It tries to, and in a clear picture it mostly succeeds. ChartTrace compares the printed digits with those of many typefaces. Thousands, percentages and currency signs are fine too. If 8.000 can mean eight or eight thousand, it asks you.", "It fills in a value only if at least three printed numbers fit one even scale, so a single slip does not decide. It can still be wrong: compare the four values with the picture before you go on. Slanted, tiny, cut off or handwritten numbers are left to you."],
  },
  {
    question: "What about names along an axis?",
    answer: ["ChartTrace does not read words. It counts them: the first month, country or product is 1, the next one 2. Type the names once, or paste a row or a column from a spreadsheet, and the table shows them in place of the count."],
  },
  {
    question: "Can an axis carry dates?",
    answer: ["Yes. Type both dates at the pins, for example 2024-03-31 or Mar 2024, and ChartTrace counts the days between them. The points then stand on the first of each month, or on whatever step you choose, and the table holds dates that every spreadsheet understands. Times of day are not supported."],
  },
  {
    question: "Can the table have decimal commas?",
    answer: ["Yes. Next to the file format you choose between 12.5 and 12,5. With a comma, semicolons part the cells of a CSV file, as spreadsheets expect it where numbers are written that way. At first the choice follows the region your browser is set to."],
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
