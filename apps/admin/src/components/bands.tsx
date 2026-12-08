import { type Instrument, instrumentLabel } from "@coverband/shared";
import { useRecordContext } from "ra-core";
import { activityLink } from "@/components/activity";
import { DataTable } from "@/components/admin/data-table";
import { DateField } from "@/components/admin/date-field";
import { List } from "@/components/admin/list";
import { SearchInput } from "@/components/admin/search-input";
import { Show } from "@/components/admin/show";
import { ToggleFilterButton } from "@/components/admin/toggle-filter-button";
import { BandActions } from "@/components/band-actions";
import { BandInviteButton } from "@/components/invitations";
import { MemberRoleButton } from "@/components/member-role";
import { StorageRing } from "@/components/storage-ring";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { type JournalEntry, journalSentence } from "@/lib/journal";

type BandRow = {
  id: string;
  name: string;
  disabledAt: string | null;
  members: number;
  leaders: { id: string; name: string }[];
  lastActivityAt: string | null;
};

type BandDetails = {
  id: string;
  name: string;
  disabledAt: string | null;
  genre: string | null;
  createdAt: string;
  lineup: {
    userId: string;
    name: string;
    role: string;
    instruments: Instrument[];
    joinedAt: string;
  }[];
  songs: number;
  documents: number;
  storage: { usedBytes: number; quotaBytes: number };
  journal: JournalEntry[];
  setlists: {
    current: number;
    archived: number;
    lastEdited: { title: string; updatedAt: string } | null;
  };
  gigs: {
    upcoming: number;
    past: number;
    next: { date: string; title: string | null; venue: string | null; status: string } | null;
  };
  venues: number;
  contacts: number;
  lastActivityAt: string | null;
};

const DATE = new Intl.DateTimeFormat("en", { dateStyle: "medium" });
const DATE_TIME = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

/** "Suspended" for a disabled band (#248), nothing for an active one. */
function Status() {
  const band = useRecordContext<BandRow>();
  return band?.disabledAt ? <Badge variant="destructive">Suspended</Badge> : null;
}

/** A gig's date (`YYYY-MM-DD`, the band's local day) in words, without a time zone shift. */
const formatGigDate = (date: string) => DATE.format(new Date(`${date}T12:00:00`));

/** When the band last did something (#371), or "Never". */
function LastActivity() {
  const band = useRecordContext<BandRow>();
  if (!band?.lastActivityAt) return <span className="text-muted-foreground">Never</span>;
  return <>{DATE.format(new Date(band.lastActivityAt))}</>;
}

function Leaders() {
  const band = useRecordContext<BandRow>();
  if (!band?.leaders.length) return <span className="text-muted-foreground">None</span>;
  return <>{band.leaders.map((leader) => leader.name).join(", ")}</>;
}

/**
 * Every band (#247): searched by name, sorted by name, creation date, member count or last
 * activity (#371); "Quiet for 30 days" keeps those with no activity since.
 */
export function BandList() {
  return (
    <List
      filters={[<SearchInput key="q" source="q" placeholder="Search by name" alwaysOn />]}
      sort={{ field: "name", order: "ASC" }}
      exporter={false}
      actions={
        <ToggleFilterButton
          label="Quiet for 30 days"
          value={{ quiet: "true" }}
          className="w-auto border-border"
        />
      }
    >
      <DataTable bulkActionButtons={false} rowClick="show">
        <DataTable.Col source="name" label="Band" />
        <DataTable.Col source="createdAt" label="Created">
          <DateField source="createdAt" />
        </DataTable.Col>
        <DataTable.Col label="Band leaders" disableSort>
          <Leaders />
        </DataTable.Col>
        <DataTable.NumberCol source="members" label="Members" />
        <DataTable.Col source="lastActivity" label="Last activity">
          <LastActivity />
        </DataTable.Col>
        <DataTable.Col label="Status" disableSort>
          <Status />
        </DataTable.Col>
      </DataTable>
    </List>
  );
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-baseline justify-between gap-4">
        <CardTitle className="font-heading font-semibold text-lg">{title}</CardTitle>
        {action}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** Labelled figures, as the repertoire's. */
function Figures({ rows }: { rows: [string, number][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-6 gap-y-2">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-heading font-semibold text-xl tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function BandPage() {
  const band = useRecordContext<BandDetails | BandRow>();
  // react-admin first shows the list's row (no details) while the band's page loads.
  if (!band || !("lineup" in band)) return <Skeleton className="h-64 w-full" />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-muted-foreground">
          {band.genre ?? "No genre"} · created {DATE.format(new Date(band.createdAt))} · last
          activity {band.lastActivityAt ? DATE.format(new Date(band.lastActivityAt)) : "never"}
          {band.disabledAt && (
            <span className="ml-2 text-destructive">
              · suspended since {DATE.format(new Date(band.disabledAt))}
            </span>
          )}
        </p>
        <BandActions band={band} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Section title="Lineup" action={<BandInviteButton band={band} />}>
          {band.lineup.length === 0 ? (
            <p className="text-muted-foreground">No members.</p>
          ) : (
            <ul className="space-y-3">
              {band.lineup.map((member) => (
                <li key={member.userId} className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {member.name}
                      {member.role === "leader" && (
                        <span className="ml-2 text-muted-foreground text-sm">band leader</span>
                      )}
                    </p>
                    <p className="text-muted-foreground text-sm">
                      {member.instruments.map((i) => instrumentLabel(i, "en")).join(", ") ||
                        "No instruments"}
                    </p>
                  </div>
                  <MemberRoleButton band={band} member={member} />
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Repertoire">
          <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-6 gap-y-2">
            <dt className="text-muted-foreground">Songs</dt>
            <dd className="font-heading font-semibold text-xl tabular-nums">{band.songs}</dd>
            <dt className="text-muted-foreground">Documents</dt>
            <dd className="font-heading font-semibold text-xl tabular-nums">{band.documents}</dd>
          </dl>
        </Section>
        <Section title="Documents storage">
          <StorageRing used={band.storage.usedBytes} total={band.storage.quotaBytes} />
        </Section>
        <Section title="Setlists">
          <Figures
            rows={[
              ["Current", band.setlists.current],
              ["Archived", band.setlists.archived],
            ]}
          />
          <p className="mt-3 text-muted-foreground text-sm">
            {band.setlists.lastEdited
              ? `Last edited: ${band.setlists.lastEdited.title}, ${DATE.format(new Date(band.setlists.lastEdited.updatedAt))}`
              : "No setlists yet."}
          </p>
        </Section>
        <Section title="Gigs">
          <Figures
            rows={[
              ["Upcoming", band.gigs.upcoming],
              ["Past", band.gigs.past],
            ]}
          />
          <p className="mt-3 text-muted-foreground text-sm">
            {band.gigs.next
              ? `Next: ${formatGigDate(band.gigs.next.date)}, ${[band.gigs.next.title, band.gigs.next.venue].filter(Boolean).join(" at ")} (${band.gigs.next.status})`
              : "No upcoming gig."}
          </p>
        </Section>
        <Section title="Venues and contacts">
          <Figures
            rows={[
              ["Venues", band.venues],
              ["Contacts", band.contacts],
            ]}
          />
        </Section>
      </div>
      <Section
        title="Latest activity"
        action={
          <a href={activityLink({ bandId: band.id })} className="text-sm underline">
            All its activity
          </a>
        }
      >
        {band.journal.length === 0 ? (
          <p className="text-muted-foreground">Nothing has happened yet.</p>
        ) : (
          <ul className="space-y-2">
            {band.journal.map((entry) => (
              <li key={entry.id} className="flex flex-wrap gap-x-3">
                <span className="text-muted-foreground tabular-nums">
                  {DATE_TIME.format(new Date(entry.createdAt))}
                </span>
                <span>{journalSentence(entry)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

function BandTitle() {
  return <>{useRecordContext<BandRow>()?.name}</>;
}

/**
 * A band's page (#247): lineup, repertoire, storage out of its quota, setlists, gigs, venues and
 * contacts (#371), latest activity.
 */
export function BandShow() {
  return (
    <Show actions={false} title={<BandTitle />}>
      <BandPage />
    </Show>
  );
}
