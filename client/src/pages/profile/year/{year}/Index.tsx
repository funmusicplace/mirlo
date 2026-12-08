import { useQuery, useQueryClient } from "@tanstack/react-query";
import NotFound from "components/404";
import { checkIfFeatureEnabled } from "components/common/FeatureFlag";
import ListenerProfileSetup from "components/YearGrid/ListenerProfileSetup";
import YearGridEditor from "components/YearGrid/YearGridEditor";
import { ManagedArtist, queryListenerProfile } from "queries";
import React from "react";
import { useParams } from "react-router-dom";
import { useAuthContext } from "state/AuthContext";

const ListenerYear: React.FC<{
  user: LoggedInUser;
  year: string;
  listenerProfile: ManagedArtist | null;
}> = ({ user, year, listenerProfile }) => {
  const queryClient = useQueryClient();
  const [isSettingUp, setIsSettingUp] = React.useState(!listenerProfile);

  const finishSetup = async () => {
    await queryClient.invalidateQueries({
      queryKey: queryListenerProfile().queryKey,
    });
    setIsSettingUp(false);
  };

  if (isSettingUp || !listenerProfile) {
    return (
      <ListenerProfileSetup currentName={user.name} onDone={finishSetup} />
    );
  }
  return (
    <YearGridEditor profile={listenerProfile} userId={user.id} year={year} />
  );
};

const YearGridEditorPage: React.FC = () => {
  const { year = "" } = useParams();
  const { user } = useAuthContext();
  const { data: listenerProfile, isPending } = useQuery(queryListenerProfile());

  if (
    !/^\d{4}$/.test(year) ||
    !checkIfFeatureEnabled(user ?? null, "yearGrid")
  ) {
    return <NotFound />;
  }
  if (!user || isPending) {
    return null;
  }
  return (
    <ListenerYear
      user={user}
      year={year}
      listenerProfile={listenerProfile ?? null}
    />
  );
};

export default YearGridEditorPage;
