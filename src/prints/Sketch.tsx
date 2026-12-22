import { placeOn, type Print } from "./prints";

/** A pencil sketch of a print. It is part of the page itself and stands in until the print has been drawn. */
export function Sketch({ print, className }: { print: Print; className?: string }) {
  const { plot, series, width, height } = print;
  const flat = (value: number) => Math.round(value * 10) / 10;
  return (
    <svg className={className ? `sketch ${className}` : "sketch"} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" fill="none" stroke="#7b6847" strokeWidth="2" strokeLinejoin="round">
      <path d={`M${plot.left} ${plot.top}V${plot.bottom}H${plot.right}`} />
      {series.map(({ name, kind, truth }, index) => {
        if (kind === "line") {
          const points = truth.map(([x, y]) => placeOn(print, x, y));
          return <path key={name} d={points.map(({ x, y }, at) => `${at ? "L" : "M"}${flat(x)} ${flat(y)}`).join("")} />;
        }
        if (kind === "dots") {
          return truth.map(([x, y]) => {
            const place = placeOn(print, x, y);
            return <circle key={`${x} ${y}`} cx={flat(place.x)} cy={flat(place.y)} r="4.6" fill="#7b6847" stroke="none" />;
          });
        }
        const room = (plot.right - plot.left) / truth.length;
        const wide = (room * 0.76) / series.length;
        return truth.map(([x, y]) => {
          const top = placeOn(print, 0, y).y;
          return <path key={`${name} ${x}`} d={`M${flat(plot.left + (x - 1) * room + 6 + index * wide)} ${plot.bottom}V${flat(top)}h${flat(wide)}V${plot.bottom}`} />;
        });
      })}
    </svg>
  );
}
