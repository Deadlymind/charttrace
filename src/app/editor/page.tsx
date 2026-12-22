import { Editor } from "@/editor/Editor";
import { pageMetadata } from "../meta";

export const metadata = pageMetadata("/editor/", "Editor", "Read the numbers out of a picture of a chart: lines, bars, dots, linear and logarithmic axes.");

export default function Page() {
  return <Editor />;
}
