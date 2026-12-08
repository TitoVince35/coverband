import { X } from "lucide-react";
import { useListContext, useRecordContext } from "ra-core";
import { DataTable } from "@/components/admin/data-table";
import { DateField } from "@/components/admin/date-field";
import { List } from "@/components/admin/list";
import { SelectInput } from "@/components/admin/select-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { type JournalEntry, journalSentence } from "@/lib/journal";

/** An entry of the activity feed (#374): a journal entry, its band and who did it. */
type FeedEntry = JournalEntry & {
  actorId: string | null;
  band: { id: string; name: string } | null;
};

/** The kinds of events the feed filters by (the API's `ACTIVITY_KINDS`). */
const KINDS = [
  { id: "songs", name: "Songs" },
  { id: "setlists", name: "Setlists" },
  { id: "gigs", name: "Gigs, venues and contacts" },
  { id: "members", name: "Members and bands" },
  { id: "account", name: "Accounts and notes" },
];

/** Where the feed opens filtered by a band or a user (the band's and the user's pages link here). */
export const activityLink = (filter: { bandId: string } | { actorId: string }) =>
  `#/activity?filter=${encodeURIComponent(JSON.stringify(filter))}`;

/** A cell that filters the feed by its value: a band, or who did it. */
function FilterButton({ label, filter }: { label: string; filter: Record<string, string> }) {
  const { filterValues, setFilters } = useListContext();
  return (
    <Button
      variant="link"
      className="h-auto p-0 text-foreground"
      onClick={(event) => {
        event.stopPropagation();
        setFilters({ ...filterValues, ...filter });
      }}
    >
      {label}
    </Button>
  );
}

function Band() {
  const entry = useRecordContext<FeedEntry>();
  if (!entry?.band) return <span className="text-muted-foreground">—</span>;
  return <FilterButton label={entry.band.name} filter={{ bandId: entry.band.id }} />;
}

function Who() {
  const entry = useRecordContext<FeedEntry>();
  if (!entry) return null;
  if (!entry.actorId) return <span className="text-muted-foreground">Someone</span>;
  return <FilterButton label={entry.actorName ?? "Someone"} filter={{ actorId: entry.actorId }} />;
}

function What() {
  const entry = useRecordContext<FeedEntry>();
  return entry ? <>{journalSentence(entry, { outsideBand: entry.band === null })}</> : null;
}

/** The band and the user the feed is filtered by, each removable. */
function ActiveFilters() {
  const { filterValues, setFilters, data } = useListContext<FeedEntry>();
  const chips: { key: "bandId" | "actorId"; label: string }[] = [];
  if (filterValues.bandId) {
    const name = data?.find((entry) => entry.band?.id === filterValues.bandId)?.band?.name;
    chips.push({ key: "bandId", label: `Band: ${name ?? "this band"}` });
  }
  if (filterValues.actorId) {
    const name = data?.find((entry) => entry.actorId === filterValues.actorId)?.actorName;
    chips.push({ key: "actorId", label: `By: ${name ?? "this user"}` });
  }
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {chips.map((chip) => (
        <Badge key={chip.key} variant="secondary" className="gap-1">
          {chip.label}
          <button
            type="button"
            aria-label={`Remove the filter ${chip.label}`}
            onClick={() => {
              const { [chip.key]: _, ...rest } = filterValues;
              setFilters(rest);
            }}
          >
            <X className="size-3" />
          </button>
        </Badge>
      ))}
    </div>
  );
}

/**
 * What happens in the app (#374): every band's events and the account events, newest first, in
 * the band journal's sentences; filtered by kind, and by a band or a user (click one).
 */
export function ActivityList() {
  return (
    <List
      title="Activity"
      exporter={false}
      actions={false}
      filters={[<SelectInput key="kind" source="kind" label="Kind" choices={KINDS} alwaysOn />]}
      perPage={50}
      empty={false}
    >
      <div className="space-y-3">
        <ActiveFilters />
        <DataTable bulkActionButtons={false} rowClick={false}>
          <DataTable.Col source="createdAt" label="When" disableSort>
            <DateField source="createdAt" showTime />
          </DataTable.Col>
          <DataTable.Col label="Band" disableSort>
            <Band />
          </DataTable.Col>
          <DataTable.Col label="Who" disableSort>
            <Who />
          </DataTable.Col>
          <DataTable.Col label="What" disableSort>
            <What />
          </DataTable.Col>
        </DataTable>
      </div>
    </List>
  );
}
