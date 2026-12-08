import { APP_NAME } from "@coverband/shared";
import { Activity, Guitar, MailPlus, Megaphone, UserPlus, Users } from "lucide-react";
import { Resource } from "ra-core";
import { ActivityList } from "@/components/activity";
import { Admin } from "@/components/admin/admin";
import { BandList, BandShow } from "@/components/bands";
import { Dashboard } from "@/components/dashboard";
import { BandInvitationList, InvitationList } from "@/components/invitations";
import { NotificationList } from "@/components/notifications";
import { UserList, UserShow } from "@/components/users";
import { authProvider } from "@/lib/auth-provider";
import { dataProvider } from "@/lib/data-provider";

/** The admin console (#246): Shadcn Admin Kit on our `/api/admin` routes, admins only. */
export function App() {
  return (
    <Admin
      title={`${APP_NAME} admin`}
      authProvider={authProvider}
      dataProvider={dataProvider}
      dashboard={Dashboard}
      requireAuth
      // It would load an image from Marmelab's server, which the security policy blocks anyway.
      disableTelemetry
    >
      <Resource
        name="bands"
        options={{ label: "Bands" }}
        list={BandList}
        show={BandShow}
        recordRepresentation="name"
        icon={Guitar}
      />
      <Resource
        name="users"
        options={{ label: "Users" }}
        list={UserList}
        show={UserShow}
        recordRepresentation="name"
        icon={Users}
      />
      <Resource
        name="activity"
        options={{ label: "Activity" }}
        list={ActivityList}
        icon={Activity}
      />
      <Resource
        name="invitations"
        options={{ label: "Leader invitations" }}
        list={InvitationList}
        icon={MailPlus}
      />
      <Resource
        name="band-invitations"
        options={{ label: "Musician invitations" }}
        list={BandInvitationList}
        icon={UserPlus}
      />
      <Resource
        name="notifications"
        options={{ label: "Notifications" }}
        list={NotificationList}
        icon={Megaphone}
      />
    </Admin>
  );
}
