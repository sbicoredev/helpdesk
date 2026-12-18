import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { TargetState } from "../target-state";
import { TargetStatus } from "./target-status";

const show = (state: TargetState) =>
  render(<TargetStatus label="Resolution" state={state} />);

describe("TargetStatus", () => {
  it.each([
    [{ kind: "remaining", seconds: 7500 }, "2 h 5 min left"],
    [{ kind: "paused", seconds: 3600 }, "Paused, 1 h left"],
    [{ kind: "met" }, "Met"],
    [{ kind: "missed", lateSeconds: 90_000 }, "Missed by 1 d 1 h"],
  ] as const)("says %j in words", (state, text) => {
    show(state);

    expect(screen.getByText("Resolution")).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});
