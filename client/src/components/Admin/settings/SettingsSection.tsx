import React from "react";

const SettingsSection: React.FC<{
  id: string;
  title: React.ReactNode;
  hideTitle?: boolean;
  children: React.ReactNode;
}> = ({ id, title, hideTitle, children }) => (
  <fieldset id={id} className="mb-8 min-w-0 scroll-mt-32">
    <legend
      id={`${id}-title`}
      className={
        hideTitle
          ? "sr-only"
          : "mb-4 w-full border-b border-(--mi-tint-x-color) pb-2 text-lg font-semibold"
      }
    >
      {title}
    </legend>
    {children}
  </fieldset>
);

export default SettingsSection;
