import { render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { PriorityChart, TargetOutcomesChart } from "./dashboard-charts";

const row = (name: string) =>
  within(screen.getByRole("row", { name: new RegExp(name, "u") }))
    .getAllByRole("cell", { hidden: true })
    .map((cell) => cell.textContent);

describe("dashboard charts", () => {
  beforeAll(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      }
    );
  });

  it("gives the priority counts as a table too", () => {
    render(<PriorityChart priorities={[{ priority: "urgent", count: 3 }]} />);

    screen.getByText("View as table").click();

    expect(row("Urgent")).toEqual(["3"]);
  });

  it("gives met and missed targets as a table too", () => {
    render(
      <TargetOutcomesChart
        outcomes={{
          firstReplyMet: 7,
          firstReplyMissed: 2,
          resolutionMet: 5,
          resolutionMissed: 1,
        }}
      />
    );

    screen.getByText("View as table").click();

    expect(row("First reply")).toEqual(["7", "2"]);
    expect(row("Resolution")).toEqual(["5", "1"]);
  });
});
