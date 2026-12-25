import Link from "next/link";

import { Button, buttonVariants } from "~/components/ui/button";
import { Input } from "~/components/ui/input";

import { SEARCH_MAX_LENGTH } from "../search-query";
import type { TicketFilters } from "../ticket-filters";
import { ticketListHref } from "../ticket-filters";

/**
 * A plain form that submits to the list's own address, so a search has a URL
 * like a filter has and needs no script. The filters and the order travel along
 * as hidden fields; the page does not, so a new search starts at the first
 * page.
 */
export const TicketSearch = ({ filters }: { filters: TicketFilters }) => {
  const { query, ...kept } = filters;

  return (
    <search>
      <form
        action="/dashboard/tickets"
        className="flex items-center gap-2"
        method="get"
      >
        {Object.entries(kept).map(([name, value]) => (
          <input key={name} name={name} type="hidden" value={value} />
        ))}
        <Input
          aria-label="Search tickets"
          className="w-full min-w-0 sm:w-80"
          defaultValue={query}
          maxLength={SEARCH_MAX_LENGTH}
          name="q"
          placeholder="Words, a ticket number or an email address"
          type="search"
        />
        <Button type="submit" variant="outline">
          Search
        </Button>
        {query ? (
          <Link
            className={buttonVariants({ variant: "ghost" })}
            href={ticketListHref(kept)}
          >
            Clear search
          </Link>
        ) : null}
      </form>
    </search>
  );
};
