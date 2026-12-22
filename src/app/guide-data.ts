export const guide = {
  kind: "Data extraction",
  input: "PNG, JPG, WebP",
  output: "CSV, TSV, JSON",
  steps: [
    "Choose two points on each axis and enter their known values.",
    "Click individual points or choose a line by colour.",
    "Check the estimates against the chart before saving the table.",
  ],
  question: "How accurate is the result?",
  answer:
    "The values are estimates. Line thickness, image resolution and calibration all affect precision.",
} as const;
