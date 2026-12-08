import { type BandRole, LANGUAGES, type Language } from "@coverband/shared";
import { useMutation } from "@tanstack/react-query";
import { MailPlus, RotateCw, X } from "lucide-react";
import { useDataProvider, useNotify, useRecordContext, useRefresh } from "ra-core";
import { useState } from "react";
import { Confirm } from "@/components/admin/confirm";
import { DataTable } from "@/components/admin/data-table";
import { DateField } from "@/components/admin/date-field";
import { List } from "@/components/admin/list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AdminDataProvider } from "@/lib/data-provider";

type Invitation = {
  id: string;
  email: string;
  language: Language;
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
  status: "pending" | "expired";
  /** A band's invitation (#372): the band it's for, and the role it gives (#386). */
  band?: { id: string; name: string };
  role?: BandRole;
};

/** The two lists: new bands' leader invitations (#250) and every band's invitations (#372). */
type InvitationResource = "invitations" | "band-invitations";

/** Invites a band leader (#250): an email with a link to create their band, valid 48 hours. */
function InviteButton() {
  const dataProvider = useDataProvider<AdminDataProvider>();
  const notify = useNotify();
  const refresh = useRefresh();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [language, setLanguage] = useState<Language>("fr");
  const invite = useMutation({
    mutationFn: () => dataProvider.create("invitations", { data: { email, language } }),
    onSuccess: () => {
      setOpen(false);
      notify(`Invitation sent to ${email.trim().toLowerCase()}`, { type: "success" });
      refresh();
    },
    onError: (error: Error) => notify(error.message, { type: "error" }),
  });

  return (
    <>
      <Button
        onClick={() => {
          setEmail("");
          setOpen(true);
        }}
      >
        <MailPlus />
        Invite a band leader
      </Button>
      <Dialog open={open} onOpenChange={(next) => !invite.isPending && setOpen(next)}>
        <DialogContent>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              invite.mutate();
            }}
          >
            <DialogHeader>
              <DialogTitle>Invite a band leader</DialogTitle>
              <DialogDescription>
                They'll receive an email to create their band. The link is valid for 48 hours.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="invite-email">Email</Label>
              <Input
                id="invite-email"
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="invite-language">Email's language</Label>
              <select
                id="invite-language"
                value={language}
                onChange={(event) => setLanguage(event.target.value as Language)}
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
              >
                {Object.entries(LANGUAGES).map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                disabled={invite.isPending}
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={invite.isPending}>
                Send invitation
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * Invites someone into a band (#386), as a musician or a band leader: an email with a link to join
 * it, valid 48 hours. On the band's page.
 */
export function BandInviteButton({ band }: { band: { id: string; name: string } }) {
  const dataProvider = useDataProvider<AdminDataProvider>();
  const notify = useNotify();
  const refresh = useRefresh();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<BandRole>("musician");
  const [language, setLanguage] = useState<Language>("fr");
  const invite = useMutation({
    mutationFn: () =>
      dataProvider.create("band-invitations", {
        data: { bandId: band.id, email, role, language },
      }),
    onSuccess: () => {
      setOpen(false);
      notify(`Invitation sent to ${email.trim().toLowerCase()}`, { type: "success" });
      refresh();
    },
    onError: (error: Error) => notify(error.message, { type: "error" }),
  });
  const select = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm";

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setEmail("");
          setRole("musician");
          setOpen(true);
        }}
      >
        <MailPlus />
        Invite
      </Button>
      <Dialog open={open} onOpenChange={(next) => !invite.isPending && setOpen(next)}>
        <DialogContent>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              invite.mutate();
            }}
          >
            <DialogHeader>
              <DialogTitle>Invite someone into {band.name}</DialogTitle>
              <DialogDescription>
                They'll receive an email to join the band, an account too if they have none. The
                link is valid for 48 hours; its band leaders see the invitation in their lineup.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="band-invite-email">Email</Label>
              <Input
                id="band-invite-email"
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="band-invite-role">Role</Label>
              <select
                id="band-invite-role"
                value={role}
                onChange={(event) => setRole(event.target.value as BandRole)}
                className={select}
              >
                <option value="musician">Musician</option>
                <option value="leader">Band leader</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="band-invite-language">Email's language</Label>
              <select
                id="band-invite-language"
                value={language}
                onChange={(event) => setLanguage(event.target.value as Language)}
                className={select}
              >
                {Object.entries(LANGUAGES).map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                disabled={invite.isPending}
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={invite.isPending}>
                Send invitation
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function RoleName() {
  const role = useRecordContext<Invitation>()?.role;
  return <>{role === "leader" ? "Band leader" : "Musician"}</>;
}

function Status() {
  const invitation = useRecordContext<Invitation>();
  if (!invitation) return null;
  return invitation.status === "expired" ? (
    <Badge variant="outline">Expired</Badge>
  ) : (
    <Badge variant="secondary">Pending</Badge>
  );
}

/** Sending again (a new link, 48 more hours) and revoking (the link stops working). */
function RowActions({ resource }: { resource: InvitationResource }) {
  const invitation = useRecordContext<Invitation>();
  const dataProvider = useDataProvider<AdminDataProvider>();
  const notify = useNotify();
  const refresh = useRefresh();
  const [revoking, setRevoking] = useState(false);
  const onError = (error: Error) => notify(error.message, { type: "error" });
  const resend = useMutation({
    mutationFn: (id: string) => dataProvider.resendInvitation(resource, id),
    onSuccess: () => {
      notify(`Invitation sent again to ${invitation?.email}`, { type: "success" });
      refresh();
    },
    onError,
  });
  const revoke = useMutation({
    mutationFn: (invitation: Invitation) =>
      dataProvider.delete(resource, { id: invitation.id, previousData: invitation }),
    onSuccess: () => {
      setRevoking(false);
      notify("Invitation revoked", { type: "success" });
      refresh();
    },
    onError,
  });
  if (!invitation) return null;
  return (
    // The row opens nothing: clicks here stay here.
    // biome-ignore lint/a11y/noStaticElementInteractions: only stops the row's click.
    // biome-ignore lint/a11y/useKeyWithClickEvents: the buttons inside handle the keyboard.
    <div className="flex justify-end gap-2" onClick={(event) => event.stopPropagation()}>
      <Button
        variant="outline"
        size="sm"
        disabled={resend.isPending}
        onClick={() => resend.mutate(invitation.id)}
      >
        <RotateCw />
        Send again
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setRevoking(true)}>
        <X />
        Revoke
      </Button>
      <Confirm
        isOpen={revoking}
        loading={revoke.isPending}
        title={`Revoke the invitation to ${invitation.email}?`}
        content="Its link stops working."
        confirm="Revoke"
        confirmColor="warning"
        onConfirm={() => revoke.mutate(invitation)}
        onClose={() => setRevoking(false)}
      />
    </div>
  );
}

/** Band leader invitations still open (#250): pending or expired, newest first. */
export function InvitationList() {
  return (
    <List
      title="Band leader invitations"
      exporter={false}
      actions={<InviteButton />}
      pagination={false}
      empty={false}
    >
      <DataTable bulkActionButtons={false} rowClick={false}>
        <DataTable.Col source="email" label="Email" disableSort />
        <DataTable.Col source="language" label="Language" disableSort />
        <DataTable.Col source="invitedBy" label="Invited by" disableSort />
        <DataTable.Col source="createdAt" label="Sent" disableSort>
          <DateField source="createdAt" showTime />
        </DataTable.Col>
        <DataTable.Col label="Status" disableSort>
          <Status />
        </DataTable.Col>
        <DataTable.Col label="" disableSort>
          <RowActions resource="invitations" />
        </DataTable.Col>
      </DataTable>
    </List>
  );
}

function BandName() {
  return <>{useRecordContext<Invitation>()?.band?.name}</>;
}

/**
 * Every band's invitations still open (#372): musicians invited by their band leaders, anyone
 * invited by an admin (#386, with their role); pending or expired, newest first; sent again or
 * revoked here as the band leader would.
 */
export function BandInvitationList() {
  return (
    <List
      title="Band invitations"
      exporter={false}
      actions={false}
      pagination={false}
      empty={false}
    >
      <DataTable bulkActionButtons={false} rowClick={false}>
        <DataTable.Col label="Band" disableSort>
          <BandName />
        </DataTable.Col>
        <DataTable.Col source="email" label="Email" disableSort />
        <DataTable.Col label="Role" disableSort>
          <RoleName />
        </DataTable.Col>
        <DataTable.Col source="language" label="Language" disableSort />
        <DataTable.Col source="invitedBy" label="Invited by" disableSort />
        <DataTable.Col source="createdAt" label="Sent" disableSort>
          <DateField source="createdAt" showTime />
        </DataTable.Col>
        <DataTable.Col label="Status" disableSort>
          <Status />
        </DataTable.Col>
        <DataTable.Col label="" disableSort>
          <RowActions resource="band-invitations" />
        </DataTable.Col>
      </DataTable>
    </List>
  );
}
