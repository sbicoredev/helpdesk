import type { TicketViewer } from "./types";

const names = new Intl.ListFormat("en", {
  style: "long",
  type: "conjunction",
});

export type ViewerSummary = {
  /** Who has started a reply, e.g. "Bob and Fay are replying". */
  replying: string | null;
  /** Who is only reading, e.g. "Sam is also viewing this ticket". */
  viewing: string | null;
};

const phrase = (people: TicketViewer[], one: string, many: string) => {
  if (people.length === 0) {
    return null;
  }
  const verb = people.length === 1 ? one : many;
  return `${names.format(people.map((person) => person.name))} ${verb}`;
};

export const summarizeViewers = (viewers: TicketViewer[]): ViewerSummary => ({
  replying: phrase(
    viewers.filter((viewer) => viewer.isReplying),
    "is replying",
    "are replying"
  ),
  viewing: phrase(
    viewers.filter((viewer) => !viewer.isReplying),
    "is also viewing this ticket",
    "are also viewing this ticket"
  ),
});
