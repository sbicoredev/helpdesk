import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";

import { TARGET_REPORT_DAYS } from "../types";

type Outcomes = {
  firstReplyMet: number;
  firstReplyMissed: number;
  resolutionMet: number;
  resolutionMissed: number;
};

export const TargetOutcomes = ({ outcomes }: { outcomes: Outcomes }) => (
  <section aria-label="Target performance">
    <Card>
      <CardHeader>
        <CardTitle>
          <h3 className="text-lg font-medium">Target performance</h3>
        </CardTitle>
        <CardDescription>
          Tickets filed in the last {TARGET_REPORT_DAYS} days. A target that can
          still be met is not counted.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <table className="w-full text-left text-sm">
          <thead className="text-muted-foreground">
            <tr className="border-b">
              <th className="py-2 font-medium" scope="col">
                Target
              </th>
              <th className="py-2 text-end font-medium" scope="col">
                Met
              </th>
              <th className="py-2 text-end font-medium" scope="col">
                Missed
              </th>
            </tr>
          </thead>
          <tbody className="divide-y tabular-nums">
            <tr>
              <th className="py-3 font-medium" scope="row">
                First reply
              </th>
              <td className="py-3 text-end">{outcomes.firstReplyMet}</td>
              <td className="py-3 text-end">{outcomes.firstReplyMissed}</td>
            </tr>
            <tr>
              <th className="py-3 font-medium" scope="row">
                Resolution
              </th>
              <td className="py-3 text-end">{outcomes.resolutionMet}</td>
              <td className="py-3 text-end">{outcomes.resolutionMissed}</td>
            </tr>
          </tbody>
        </table>
      </CardContent>
    </Card>
  </section>
);
