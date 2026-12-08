import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Crown, EllipsisVertical, UserRound } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { setMemberRole } from "@/lib/bands";
import { errorMessage } from "@/lib/errors";
import { useOnline } from "@/lib/online";

type Props = {
  band: { name: string; slug: string };
  member: { userId: string; name: string; role: "leader" | "musician" };
  /** The member is the one looking. */
  isSelf: boolean;
  /** Another band leader than this member: they may step down. */
  otherLeader: boolean;
};

/**
 * A band leader's actions on a lineup row (#384): make a musician band leader, or step down
 * themselves while another band leader remains. Nothing on another leader's row: changing their
 * role is an admin's.
 */
export function MemberRoleMenu({ band, member, isSelf, otherLeader }: Props) {
  const { t } = useTranslation();
  const online = useOnline();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const promoting = member.role === "musician";

  const change = useMutation({
    networkMode: "always",
    mutationFn: () => setMemberRole(band.slug, member.userId, promoting ? "leader" : "musician"),
    onSuccess: async () => {
      toast.success(
        promoting ? t("lineup.role.promoted", { name: member.name }) : t("lineup.role.steppedDown"),
      );
      await queryClient.invalidateQueries({ queryKey: ["bands"] });
    },
    onError: (error) => toast.error(errorMessage(t, error)),
  });

  if (!promoting && !isSelf) return null;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("lineup.role.actions", { name: member.name })}
            pending={change.isPending}
          >
            <EllipsisVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-w-72 min-w-48">
          {promoting ? (
            <DropdownMenuItem disabled={!online} onSelect={() => setConfirming(true)}>
              <Crown />
              {t("lineup.role.promote")}
            </DropdownMenuItem>
          ) : (
            <>
              <DropdownMenuItem
                disabled={!online || !otherLeader}
                onSelect={() => setConfirming(true)}
              >
                <UserRound />
                {t("lineup.role.stepDown")}
              </DropdownMenuItem>
              {!otherLeader && (
                <DropdownMenuLabel className="font-normal text-muted-foreground text-xs">
                  {t("lineup.role.onlyLeader")}
                </DropdownMenuLabel>
              )}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {promoting
                ? t("lineup.role.promoteTitle", { name: member.name })
                : t("lineup.role.stepDownTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {promoting
                ? t("lineup.role.promoteDescription")
                : t("lineup.role.stepDownDescription", { band: band.name })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => change.mutate()}>
              {promoting ? t("lineup.role.promoteConfirm") : t("lineup.role.stepDownConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
