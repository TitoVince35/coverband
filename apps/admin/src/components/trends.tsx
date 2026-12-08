import { useQuery } from "@tanstack/react-query";
import { useDataProvider } from "ra-core";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { AdminDataProvider, AdminTrends, TrendWeek } from "@/lib/data-provider";

const SHORT_DATE = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });
const GIG_DATE = new Intl.DateTimeFormat("en", {
  weekday: "short",
  month: "short",
  day: "numeric",
});

/** A `YYYY-MM-DD` date (a Monday, a gig's day) as a local date, without a time zone shift. */
const day = (date: string) => new Date(`${date}T12:00:00`);

/** The four series, each its own small chart and scale. */
const SERIES: { key: keyof Omit<TrendWeek, "week">; label: string; unit: string }[] = [
  { key: "people", label: "People making changes", unit: "people" },
  { key: "songs", label: "Songs added", unit: "songs" },
  { key: "setlists", label: "Setlists created", unit: "setlists" },
  { key: "gigs", label: "Gigs created", unit: "gigs" },
];

/**
 * One series over the weeks: a bar a week on its own scale, this week's value large, a tooltip on
 * each bar; the first week and "This week" under the bars.
 */
function SmallMultiple({ weeks, series }: { weeks: TrendWeek[]; series: (typeof SERIES)[number] }) {
  const values = weeks.map((week) => week[series.key]);
  const max = Math.max(1, ...values);
  const latest = values.at(-1) ?? 0;
  return (
    <figure className="space-y-2">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-muted-foreground text-sm">{series.label}</span>
        <span className="whitespace-nowrap">
          <span className="font-heading font-semibold text-xl tabular-nums">{latest}</span>
          <span className="ml-1 text-muted-foreground text-xs">this week</span>
        </span>
      </figcaption>
      <div
        className="flex h-20 items-end gap-[2px]"
        role="img"
        aria-label={`${series.label}, weekly: ${values.join(", ")}`}
      >
        {weeks.map((week, index) => {
          const value = values[index] ?? 0;
          const words = `Week of ${SHORT_DATE.format(day(week.week))}: ${value} ${series.unit}`;
          return (
            <div key={week.week} className="group relative flex h-full flex-1 items-end">
              {value > 0 ? (
                <div
                  className="w-full rounded-t-[4px] bg-primary group-hover:opacity-80"
                  style={{ height: `${(value / max) * 100}%` }}
                />
              ) : (
                <div className="h-px w-full bg-border" />
              )}
              <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md border bg-popover px-2 py-1 text-popover-foreground text-xs shadow-sm group-hover:block">
                {words}
              </span>
            </div>
          );
        })}
      </div>
      <div className="flex justify-between text-muted-foreground text-xs">
        <span>{weeks[0] ? SHORT_DATE.format(day(weeks[0].week)) : ""}</span>
        <span>This week</span>
      </div>
    </figure>
  );
}

function TrendsCard({ weeks }: { weeks: TrendWeek[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading font-semibold text-lg">The last 12 weeks</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 xl:grid-cols-4">
          {SERIES.map((series) => (
            <SmallMultiple key={series.key} weeks={weeks} series={series} />
          ))}
        </div>
        <p className="text-muted-foreground text-xs">
          By week, Monday to Sunday; each chart on its own scale. People making changes: anyone who
          added or changed something, reading a note left out.
        </p>
        <details>
          <summary className="cursor-pointer text-sm">As a table</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-muted-foreground">
                  <th className="py-1 pr-4 text-left font-normal">Week of</th>
                  {SERIES.map((series) => (
                    <th key={series.key} className="py-1 pr-4 text-right font-normal">
                      {series.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weeks.map((week) => (
                  <tr key={week.week} className="border-t">
                    <td className="py-1 pr-4">{SHORT_DATE.format(day(week.week))}</td>
                    {SERIES.map((series) => (
                      <td key={series.key} className="py-1 pr-4 text-right">
                        {week[series.key]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </CardContent>
    </Card>
  );
}

function ComingGigsCard({ gigs }: { gigs: AdminTrends["gigs"] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading font-semibold text-lg">
          Gigs in the next 7 days
        </CardTitle>
      </CardHeader>
      <CardContent>
        {gigs.length === 0 ? (
          <p className="text-muted-foreground">No gig in the next 7 days.</p>
        ) : (
          <ul className="divide-y">
            {gigs.map((gig) => (
              <li key={gig.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2">
                <span className="w-32 shrink-0 tabular-nums">
                  {GIG_DATE.format(day(gig.date))}
                  {gig.showTime && <span className="text-muted-foreground"> {gig.showTime}</span>}
                </span>
                <span className="font-medium">{gig.band.name}</span>
                <span className="text-muted-foreground">
                  {[gig.title, gig.venue && `${gig.venue}, ${gig.city}`]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                {gig.status !== "settled" && (
                  <Badge variant="outline" className="ml-auto">
                    {gig.status}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/** The homepage's trends and the coming gigs across bands (#375). */
export function Trends() {
  const dataProvider = useDataProvider<AdminDataProvider>();
  const { data, error } = useQuery({ queryKey: ["trends"], queryFn: () => dataProvider.trends() });
  if (error) {
    return (
      <p role="alert" className="text-destructive">
        The trends couldn't be loaded: {error.message}
      </p>
    );
  }
  if (!data) return <Skeleton className="h-48 w-full" />;
  return (
    <div className="space-y-4">
      <TrendsCard weeks={data.weeks} />
      <ComingGigsCard gigs={data.gigs} />
    </div>
  );
}
