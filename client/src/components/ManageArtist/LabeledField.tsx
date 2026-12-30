import React from "react";

const LabeledField: React.FC<{
  label: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({ label, className = "", children }) => (
  <div className={`flex flex-col items-start gap-0.5 text-sm ${className}`}>
    <span className="text-xs text-(--mi-secondary-text-color)">{label}</span>
    {children}
  </div>
);

export default LabeledField;
