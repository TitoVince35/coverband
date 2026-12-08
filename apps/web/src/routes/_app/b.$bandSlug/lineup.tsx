import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { EditInstrumentsDialog } from "@/components/instruments/edit-instruments-dialog";
import { InstrumentTags } from "@/components/instruments/instrument-tags";
import { InvitationsList } from "@/components/invitations/invitations-list";
import { InviteDialog } from "@/components/invitations/invite-dialog";
import { MemberRoleMenu } from "@/components/lineup/member-role-menu";
import { ListSkeleton } from "@/components/loading";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { UserAvatar } from "@/components/user-avatar";
import { useLanguage } from "@/i18n/use-language";
import { bandInvitations, bandQuery, membersQuery } from "@/lib/bands";
import { errorMessage, replacesData } from "@/lib/errors";
import { lineupOrder } from "@/lib/lineup";

// Lineup: every member with their instruments and role; each member edits their own instruments
// (#77). The band leader also invites musicians, makes a musician band leader and steps down
// while another band leader remains (#384).
export const Route = createFileRoute("/_app/b/$bandSlug/lineup")({
  component: LineupPage,
});

function LineupPage() {
  const { t } = useTranslation();
  const language = useLanguage();
  const { bandSlug } = Route.useParams();
  const { user } = Route.useRouteContext();
  const band = useQuery(bandQuery(bandSlug));
  const members = useQuery(membersQuery(bandSlug));
  const isLeader = band.data?.membership.role === "leader";
  const invitations = bandInvitations(bandSlug);

  return (
    <section className="space-y-6">
      <div className="flex items-center gap-4">
        <h2 className="flex-1 font-heading font-semibold text-lg">{t("lineup.title")}</h2>
        {isLeader && band.data && (
          <InviteDialog
            label={t("lineup.invite.new")}
            title={t("lineup.invite.title")}
            description={t("lineup.invite.description", { band: band.data.band.name })}
            invite={invitations.invite}
            invalidates={invitations.queryKey}
          />
        )}
      </div>
      <Card>
        <CardContent>
          {members.isPending ? (
            <ListSkeleton withIcon />
          ) : members.data === undefined || replacesData(members.error) ? (
            <p role="alert" className="text-destructive text-sm">
              {errorMessage(t, members.error)}
            </p>
          ) : (
            <ul className="divide-y" aria-label={t("lineup.title")}>
              {lineupOrder(members.data, user.id, language).map((member) => {
                const fullName = [member.firstName, member.lastName].filter(Boolean).join(" ");
                return (
                  <li key={member.userId} className="flex items-center gap-3 py-3">
                    <UserAvatar
                      user={{ id: member.userId, name: member.name }}
                      src={member.avatarUrl}
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{member.name}</span>
                        {member.userId === user.id && (
                          <span className="text-muted-foreground text-xs">({t("lineup.you")})</span>
                        )}
                        {member.role === "leader" && (
                          <Badge>
                            <span className="inline-block first-letter:uppercase">
                              {t("band.roles.leader")}
                            </span>
                          </Badge>
                        )}
                      </div>
                      {fullName && fullName !== member.name && (
                        <p className="text-muted-foreground text-sm">{fullName}</p>
                      )}
                      <InstrumentTags instruments={member.instruments} />
                    </div>
                    {member.userId === user.id && band.data && (
                      <EditInstrumentsDialog
                        band={band.data.band}
                        instruments={member.instruments}
                      />
                    )}
                    {isLeader && band.data && (
                      <MemberRoleMenu
                        band={band.data.band}
                        member={member}
                        isSelf={member.userId === user.id}
                        otherLeader={members.data.some(
                          (other) => other.role === "leader" && other.userId !== member.userId,
                        )}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
      {isLeader && (
        <InvitationsList
          queryKey={invitations.queryKey}
          list={invitations.list}
          resend={invitations.resend}
          revoke={invitations.revoke}
        />
      )}
    </section>
  );
}
