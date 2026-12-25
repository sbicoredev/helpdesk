"use client";

import { Field, FieldLabel } from "~/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { toast } from "~/components/ui/toast";
import { ErrorMessage } from "~/constants/error-message";

import { useUpdateTicket } from "../hooks/use-update-ticket";
import type { UpdateTicketInput } from "../schemas";
import type { Assignee, TicketPriority, TicketStatus } from "../types";
import {
  isTicketPriority,
  isTicketStatus,
  TICKET_PRIORITIES,
  TICKET_PRIORITY_LABELS,
  TICKET_STATUS_LABELS,
  TICKET_STATUSES,
} from "../types";

const UNASSIGNED = "unassigned";

const statusItems = TICKET_STATUSES.map((status) => ({
  label: TICKET_STATUS_LABELS[status],
  value: status,
}));
const priorityItems = TICKET_PRIORITIES.map((priority) => ({
  label: TICKET_PRIORITY_LABELS[priority],
  value: priority,
}));

type Changes = Omit<UpdateTicketInput, "ticketId">;

/**
 * Each change is saved as soon as it is picked. While one is in flight the
 * picker shows the new value, so it does not jump back until the page is fresh.
 */
export const TicketProperties = ({
  ticketId,
  status,
  priority,
  assigneeId,
  assignees,
  currentUserId,
}: {
  ticketId: string;
  status: TicketStatus;
  priority: TicketPriority;
  assigneeId: string | null;
  assignees: Assignee[];
  currentUserId: string;
}) => {
  const { mutateAsync, isPending, variables } = useUpdateTicket();

  const save = async (changes: Changes, done: string) => {
    const { validationErrors, serverError } = await mutateAsync({
      ticketId,
      ...changes,
    });
    if (validationErrors) {
      toast.add({ type: "error", description: ErrorMessage.validation.failed });
    } else if (serverError) {
      toast.add({ type: "error", description: serverError });
    } else {
      toast.add({ type: "success", description: done });
    }
  };

  const pending = isPending ? variables : undefined;
  const shownStatus = pending?.status ?? status;
  const shownPriority = pending?.priority ?? priority;
  const shownAssignee =
    pending && pending.assigneeId !== undefined
      ? pending.assigneeId
      : assigneeId;

  const assigneeItems = [
    { label: "Unassigned", value: UNASSIGNED },
    ...assignees.map(({ userId, name }) => ({
      label: userId === currentUserId ? `${name} (you)` : name,
      value: userId,
    })),
  ];

  return (
    <div className="flex flex-col gap-3">
      <Field className="gap-1.5">
        <FieldLabel htmlFor="ticket-status">Status</FieldLabel>
        <Select
          items={statusItems}
          onValueChange={(value) => {
            if (isTicketStatus(value) && value !== status) {
              save({ status: value }, "Status updated.");
            }
          }}
          value={shownStatus}
        >
          <SelectTrigger className="w-full" id="ticket-status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {statusItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field className="gap-1.5">
        <FieldLabel htmlFor="ticket-priority">Priority</FieldLabel>
        <Select
          items={priorityItems}
          onValueChange={(value) => {
            if (isTicketPriority(value) && value !== priority) {
              save({ priority: value }, "Priority updated.");
            }
          }}
          value={shownPriority}
        >
          <SelectTrigger className="w-full" id="ticket-priority">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {priorityItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field className="gap-1.5">
        <FieldLabel htmlFor="ticket-assignee">Assigned to</FieldLabel>
        <Select
          items={assigneeItems}
          onValueChange={(value) => {
            if (typeof value !== "string") {
              return;
            }
            const next = value === UNASSIGNED ? null : value;
            if (next !== assigneeId) {
              save(
                { assigneeId: next },
                next ? "Ticket assigned." : "Ticket unassigned."
              );
            }
          }}
          value={shownAssignee ?? UNASSIGNED}
        >
          <SelectTrigger className="w-full" id="ticket-assignee">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {assigneeItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    </div>
  );
};
