"use client";

import type { PropsWithChildren } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  XAxis,
  YAxis,
} from "recharts";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import type { ChartConfig } from "~/components/ui/chart";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "~/components/ui/chart";

import type { TicketPriority } from "../types";
import { TARGET_REPORT_DAYS, TICKET_PRIORITY_LABELS } from "../types";

// Checked for colour-blind separation against the card in both themes.
const BLUE = { light: "#257de0", dark: "#338ced" };
const ORANGE = { light: "#f47230", dark: "#e76624" };

const TREND = {
  filed: { label: "Filed", theme: BLUE },
  resolved: { label: "Resolved", theme: ORANGE },
} satisfies ChartConfig;

const OPEN = {
  count: { label: "Unresolved", theme: BLUE },
} satisfies ChartConfig;

const OUTCOMES = {
  met: { label: "Met", color: "#0aac23" },
  missed: { label: "Missed", color: "#dc3c3d" },
} satisfies ChartConfig;

/** Recharts outlines the hovered band in light grey; only its fill is wanted. */
const NO_OUTLINE = { stroke: "none" };

const formatDay = (day: string) =>
  new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`));

/** A chart with its numbers as a table, for whoever cannot read the bars. */
const ChartCard = ({
  title,
  description,
  columns,
  rows,
  className,
  children,
}: PropsWithChildren<{
  title: string;
  description: string;
  columns: string[];
  rows: (string | number)[][];
  className?: string;
}>) => (
  <section aria-label={title} className={className}>
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-base lg:text-base">{title}</h2>
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {children}
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            View as table
          </summary>
          <table className="mt-2 w-full text-left tabular-nums">
            <thead className="text-muted-foreground">
              <tr className="border-b">
                {columns.map((column) => (
                  <th className="py-1 font-medium" key={column} scope="col">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map(([label, ...values]) => (
                <tr key={label}>
                  <th className="py-1 font-normal" scope="row">
                    {label}
                  </th>
                  {values.map((value, index) => (
                    <td className="py-1" key={columns[index + 1]}>
                      {value}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </CardContent>
    </Card>
  </section>
);

export const TicketTrendChart = ({
  daily,
  className,
}: {
  daily: { day: string; filed: number; resolved: number }[];
  className?: string;
}) => (
  <ChartCard
    className={className}
    columns={["Day", "Filed", "Resolved"]}
    description={`Per day (UTC) over the last ${TARGET_REPORT_DAYS} days. Reopened tickets are not counted as resolved.`}
    rows={daily.map(({ day, filed, resolved }) => [
      formatDay(day),
      filed,
      resolved,
    ])}
    title="New and resolved"
  >
    <ChartContainer className="aspect-auto h-64 w-full" config={TREND}>
      <BarChart accessibilityLayer barGap={2} data={daily}>
        <CartesianGrid vertical={false} />
        <XAxis
          axisLine={false}
          dataKey="day"
          minTickGap={24}
          tickFormatter={formatDay}
          tickLine={false}
        />
        <YAxis
          allowDecimals={false}
          axisLine={false}
          tickLine={false}
          width={24}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) =>
                formatDay(String(payload[0]?.payload.day))
              }
            />
          }
          cursor={NO_OUTLINE}
        />
        <ChartLegend content={<ChartLegendContent />} />
        {(["filed", "resolved"] as const).map((key) => (
          <Bar
            dataKey={key}
            fill={`var(--color-${key})`}
            isAnimationActive={false}
            key={key}
            maxBarSize={24}
            radius={[4, 4, 0, 0]}
          />
        ))}
      </BarChart>
    </ChartContainer>
  </ChartCard>
);

/** One horizontal bar per name, with its number at the end. */
const UnresolvedBars = ({
  data,
}: {
  data: { label: string; count: number }[];
}) => (
  <ChartContainer className="aspect-auto h-48 w-full" config={OPEN}>
    <BarChart
      accessibilityLayer
      data={data}
      layout="vertical"
      margin={{ right: 24 }}
    >
      <XAxis allowDecimals={false} hide type="number" />
      <YAxis
        axisLine={false}
        dataKey="label"
        tickLine={false}
        type="category"
        width={88}
      />
      <ChartTooltip content={<ChartTooltipContent />} cursor={NO_OUTLINE} />
      <Bar
        dataKey="count"
        fill="var(--color-count)"
        isAnimationActive={false}
        maxBarSize={24}
        radius={[0, 4, 4, 0]}
      >
        <LabelList
          className="fill-foreground"
          dataKey="count"
          position="right"
        />
      </Bar>
    </BarChart>
  </ChartContainer>
);

export const PriorityChart = ({
  priorities,
}: {
  priorities: { priority: TicketPriority; count: number }[];
}) => {
  const data = priorities.map(({ priority, count }) => ({
    label: TICKET_PRIORITY_LABELS[priority],
    count,
  }));
  return (
    <ChartCard
      columns={["Priority", "Unresolved"]}
      description="Unresolved tickets now."
      rows={data.map(({ label, count }) => [label, count])}
      title="Open by priority"
    >
      <UnresolvedBars data={data} />
    </ChartCard>
  );
};

export const WorkloadChart = ({
  workload,
}: {
  workload: { id: string; name: string; count: number }[];
}) => (
  <ChartCard
    columns={["Assignee", "Unresolved"]}
    description="Unresolved tickets now, by who has them."
    rows={workload.map(({ name, count }) => [name, count])}
    title="Workload"
  >
    <UnresolvedBars
      data={workload.map(({ name, count }) => ({ label: name, count }))}
    />
  </ChartCard>
);

export const TargetOutcomesChart = ({
  outcomes,
}: {
  outcomes: {
    firstReplyMet: number;
    firstReplyMissed: number;
    resolutionMet: number;
    resolutionMissed: number;
  };
}) => {
  const data = [
    {
      target: "First reply",
      met: outcomes.firstReplyMet,
      missed: outcomes.firstReplyMissed,
    },
    {
      target: "Resolution",
      met: outcomes.resolutionMet,
      missed: outcomes.resolutionMissed,
    },
  ];
  return (
    <ChartCard
      columns={["Target", "Met", "Missed"]}
      description={`Tickets filed in the last ${TARGET_REPORT_DAYS} days. A target that can still be met is not counted.`}
      rows={data.map(({ target, met, missed }) => [target, met, missed])}
      title="Target performance"
    >
      <ChartContainer className="aspect-auto h-48 w-full" config={OUTCOMES}>
        <BarChart
          accessibilityLayer
          barGap={2}
          data={data}
          layout="vertical"
          margin={{ right: 24 }}
        >
          <XAxis allowDecimals={false} hide type="number" />
          <YAxis
            axisLine={false}
            dataKey="target"
            tickLine={false}
            type="category"
            width={88}
          />
          <ChartTooltip content={<ChartTooltipContent />} cursor={NO_OUTLINE} />
          <ChartLegend content={<ChartLegendContent />} />
          {(["met", "missed"] as const).map((key) => (
            <Bar
              dataKey={key}
              fill={`var(--color-${key})`}
              isAnimationActive={false}
              key={key}
              maxBarSize={24}
              radius={[0, 4, 4, 0]}
            >
              <LabelList
                className="fill-foreground"
                dataKey={key}
                position="right"
              />
            </Bar>
          ))}
        </BarChart>
      </ChartContainer>
    </ChartCard>
  );
};
