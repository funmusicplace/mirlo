import SettingsSection from "components/common/SettingsSection";
import React from "react";

import { SETTINGS_SECTIONS } from "./settingsForm";

const AdminSettingsSection: React.FC<
  React.ComponentProps<typeof SettingsSection> & {
    id: (typeof SETTINGS_SECTIONS)[number]["id"];
  }
> = (props) => <SettingsSection {...props} />;

export default AdminSettingsSection;
