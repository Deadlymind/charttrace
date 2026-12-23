import { DesignNote } from "@/design/DesignSwitch";
import { pageMetadata } from "../meta";
import { ClearWork } from "./ClearWork";
import "../pages.css";

export const metadata = pageMetadata("/privacy/", "Privacy", "Pictures are read in your browser and never uploaded. What ChartTrace keeps on your device, and how to clear it.");

export default function Page() {
  return (
    <article className="wide article entries">
      <h1>Privacy</h1>
      <p className="lead">Your charts stay on your device. ChartTrace has no server that could receive them.</p>
      <section>
        <h2>Your pictures</h2>
        <p>A picture you open is read by the page itself, in your browser. It is not uploaded, and neither are the numbers. There are no accounts, no advertising and no tracking.</p>
      </section>
      <section>
        <h2>What this browser keeps</h2>
        <p>So that you can go on where you stopped, the editor stores your last chart, with its picture and points, in the storage of this browser. Your language and theme are stored the same way. Other people who use this browser profile can see them.</p>
        <ClearWork />
        <DesignNote />
      </section>
      <section>
        <h2>Files you save or send</h2>
        <p>A saved table holds the numbers and the names you gave to the series. A project file also holds the picture. If you send a table to another Loadout app, it goes straight from this tab to the other one.</p>
      </section>
      <section>
        <h2>The website itself</h2>
        <p>Like every website, the server that delivers these pages sees your internet address and which page you asked for. The fonts come from the same server.</p>
      </section>
    </article>
  );
}
