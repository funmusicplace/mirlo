export type AccountFormData = {
  name: string;
  isLabelAccount: boolean;
  combineSubscriptionEmails: boolean;
  newEmail?: string;
  password?: string;
  urlSlug?: string;
  properties?: LoggedInUser["properties"];
  accountingEmail?: string;
};
