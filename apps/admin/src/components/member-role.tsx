import { useMutation } from "@tanstack/react-query";
import { useDataProvider, useNotify, useRefresh } from "ra-core";
import { useState } from "react";
import { Confirm } from "@/components/admin/confirm";
import { Button } from "@/components/ui/button";
import type { AdminDataProvider } from "@/lib/data-provider";

type Props = {
  band: { id: string; name: string };
  member: { userId: string; name: string; role: string };
};

/**
 * Switches a member's role (#385): band leader ↔ musician, confirmed. For support cases (the only
 * band leader gone, a member promoted by mistake); the API refuses to leave a band without a band
 * leader.
 */
export function MemberRoleButton({ band, member }: Props) {
  const dataProvider = useDataProvider<AdminDataProvider>();
  const notify = useNotify();
  const refresh = useRefresh();
  const [confirming, setConfirming] = useState(false);
  const leader = member.role === "leader";

  const change = useMutation({
    mutationFn: () =>
      dataProvider.setMemberRole(band.id, member.userId, leader ? "musician" : "leader"),
    onSuccess: () => {
      setConfirming(false);
      notify(leader ? `${member.name} is now a musician` : `${member.name} is now a band leader`, {
        type: "success",
      });
      refresh();
    },
    onError: (error) => {
      setConfirming(false);
      notify(error.message, { type: "error" });
    },
  });

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setConfirming(true)}>
        {leader ? "Make musician" : "Make band leader"}
      </Button>
      <Confirm
        isOpen={confirming}
        loading={change.isPending}
        title={
          leader
            ? `Make ${member.name} a musician in ${band.name}?`
            : `Make ${member.name} a band leader of ${band.name}?`
        }
        content={
          leader
            ? "They lose the band leader's rights: inviting, the band's settings, deleting what others added."
            : "They get the band leader's rights: inviting, the band's settings, deleting what others added."
        }
        confirm={leader ? "Make musician" : "Make band leader"}
        onConfirm={() => change.mutate()}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}
