import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toast } from "~/components/ui/toast";

import type { ResponseTarget } from "../types";
import { ResponseTargetsForm } from "./response-targets-form";

const mutateAsync = vi.hoisted(() => vi.fn());
vi.mock("../hooks/use-update-response-targets", () => ({
  useUpdateResponseTargets: () => ({ mutateAsync }),
}));
vi.mock("~/components/ui/toast", () => ({ toast: { add: vi.fn() } }));

const targets: ResponseTarget[] = [
  { priority: "urgent", firstResponseMinutes: 60, resolutionMinutes: 480 },
  { priority: "high", firstResponseMinutes: 240, resolutionMinutes: 1440 },
  { priority: "normal", firstResponseMinutes: 480, resolutionMinutes: 4320 },
  { priority: "low", firstResponseMinutes: 1440, resolutionMinutes: 10_080 },
];

const field = (name: string) => screen.getByRole("spinbutton", { name });

const type = async (
  user: ReturnType<typeof userEvent.setup>,
  name: string,
  value: string
) => {
  const input = field(name);
  await user.clear(input);
  await user.type(input, value);
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe("ResponseTargetsForm", () => {
  it("shows the current targets, most urgent first, with a readable length", () => {
    render(<ResponseTargetsForm targets={targets} />);

    expect(field("Urgent: first reply, in minutes")).toHaveValue(60);
    expect(field("Low: resolution, in minutes")).toHaveValue(10_080);
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((row) => row.querySelector("th")?.textContent)).toEqual([
      "Urgent",
      "High",
      "Normal",
      "Low",
    ]);
    expect(screen.getByText("7 d")).toBeInTheDocument();
    expect(screen.getByText("1 h")).toBeInTheDocument();
  });

  it("saves the four targets with the edited number", async () => {
    mutateAsync.mockResolvedValue({});
    const user = userEvent.setup();
    render(<ResponseTargetsForm targets={targets} />);

    await type(user, "Normal: first reply, in minutes", "120");
    await user.click(screen.getByRole("button", { name: "Save targets" }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledOnce());
    expect(mutateAsync).toHaveBeenCalledWith({
      targets: targets.map((target) =>
        target.priority === "normal"
          ? { ...target, firstResponseMinutes: 120 }
          : target
      ),
    });
    await waitFor(() =>
      expect(toast.add).toHaveBeenCalledWith({
        type: "success",
        description: "Response targets saved.",
      })
    );
  });

  it("does not send a first reply that is due after the resolution", async () => {
    const user = userEvent.setup();
    render(<ResponseTargetsForm targets={targets} />);

    await type(user, "Urgent: first reply, in minutes", "500");
    await user.click(screen.getByRole("button", { name: "Save targets" }));

    expect(
      await screen.findByText(
        "The first reply cannot be due after the resolution"
      )
    ).toBeInTheDocument();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("does not send an empty field", async () => {
    const user = userEvent.setup();
    render(<ResponseTargetsForm targets={targets} />);

    await user.clear(field("Low: resolution, in minutes"));
    await user.click(screen.getByRole("button", { name: "Save targets" }));

    expect(
      await screen.findByText("Enter a number of minutes")
    ).toBeInTheDocument();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it("shows what the server said when it refuses", async () => {
    mutateAsync.mockResolvedValue({
      serverError: "Only the owner and admins can change response targets.",
    });
    const user = userEvent.setup();
    render(<ResponseTargetsForm targets={targets} />);

    await user.click(screen.getByRole("button", { name: "Save targets" }));

    expect(
      await screen.findByText(
        "Only the owner and admins can change response targets."
      )
    ).toBeInTheDocument();
    expect(toast.add).not.toHaveBeenCalled();
  });
});
