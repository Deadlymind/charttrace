import { describe, expect, test } from "vitest";
import { dayOf, daysBetween, daysIn, isDay, markSteps, pointSteps, readDay, stepNear, writeDay } from "./dates";

const read = (text: string, years = false) => {
  const day = readDay(text, years);
  return Number.isNaN(day) ? null : writeDay(day);
};

describe("dates", () => {
  test("are read the way people write them", () => {
    const march: Record<string, string> = {
      "2024-03-31": "2024-03-31",
      "2024/3/31": "2024-03-31",
      "2024.03.31": "2024-03-31",
      "2024-03": "2024-03-01",
      "31.3.2024": "2024-03-31",
      "31. 03. 2024": "2024-03-31",
      "3/2024": "2024-03-01",
      "3/31/2024": "2024-03-31",
      "31/3/2024": "2024-03-31",
      "Mar 2024": "2024-03-01",
      "March 31, 2024": "2024-03-31",
      "31st March 2024": "2024-03-31",
      "mar '24": "2024-03-01",
      "Mar ’99": "1999-03-01",
      "Q3 2024": "2024-07-01",
      "2024 Q1": "2024-01-01",
    };
    for (const [text, day] of Object.entries(march)) expect(read(text), text).toBe(day);
  });

  test("are read in the languages of the app", () => {
    for (const text of ["März 2024", "mars 2024", "marzo de 2024", "março de 2024", "maart 2024", "marzec 2024", "1 marca 2024", "март 2024", "1 марта 2024 г.", "Mart 2024", "Maret 2024", "2024年3月", "2024년 3월 1일", "मार्च 2024", "مارس ٢٠٢٤"]) expect(read(text), text).toBe("2024-03-01");
  });

  test("that do not exist or can be read in two ways are refused", () => {
    for (const text of ["", "2023-02-29", "2024-13", "31.4.2024", "3/4/2024", "Mar 24", "Mar", "Marble 2024", "Mar Apr 2024", "12.5", "2024", "Q5 2024", "1 2 March 2024"]) expect(read(text), text).toBeNull();
    expect(read("2024-02-29")).toBe("2024-02-29");
    expect(read("2024", true)).toBe("2024-01-01");
    expect(read("24", true)).toBeNull();
  });

  test("count days in a straight line through leap years and before 1970", () => {
    expect(dayOf(1970)).toBe(0);
    expect(dayOf(1969, 12, 31)).toBe(-1);
    expect(dayOf(2024, 3) - dayOf(2024, 2)).toBe(29);
    expect(dayOf(1900, 3) - dayOf(1900, 2)).toBe(28);
    expect(writeDay(dayOf(33, 4, 3))).toBe("0033-04-03");
    expect(writeDay(dayOf(2024, 3, 9) + 0.4)).toBe("2024-03-09");
    expect([writeDay(0, "month"), writeDay(0, "year")]).toEqual(["1970-01", "1970"]);
    expect([isDay(dayOf(9999, 12, 31)), isDay(dayOf(9999, 12, 31) + 1), isDay(dayOf(1) - 1), isDay(Number.NaN)]).toEqual([true, false, false, false]);
  });

  test("steps follow the calendar", () => {
    const between = (from: string, to: string, unit: "day" | "month", count: number) => daysBetween(readDay(from), readDay(to), { unit, count }).map((day) => writeDay(day));
    expect(between("2023-12-15", "2024-04-01", "month", 1)).toEqual(["2024-01-01", "2024-02-01", "2024-03-01", "2024-04-01"]);
    expect(between("2024-04-01", "2023-12-15", "month", 3)).toEqual(["2024-01-01", "2024-04-01"]);
    // Mondays
    expect(between("2024-02-27", "2024-03-12", "day", 7)).toEqual(["2024-03-04", "2024-03-11"]);
    expect(between("1960-06-01", "1991-01-01", "month", 120)).toEqual(["1970-01-01", "1980-01-01", "1990-01-01"]);
    expect(daysBetween(0, 1e9, { unit: "day", count: 1 })).toEqual([]);
    expect(daysBetween(Number.NaN, 5, { unit: "month", count: 1 })).toEqual([]);
  });

  test("the step for a span is the one that comes closest", () => {
    const name = ({ unit, count }: { unit: string; count: number }) => `${count} ${unit}`;
    expect([1, 5, 30, 91, 365, 3000].map((days) => name(stepNear(days, pointSteps)))).toEqual(["1 day", "7 day", "1 month", "3 month", "12 month", "120 month"]);
    expect(name(stepNear(170, markSteps))).toBe("6 month");
    expect(daysIn({ unit: "month", count: 12 })).toBeCloseTo(365.2425, 9);
  });
});
