declare global {
  namespace PrismaJson {
    // you can use classes, interfaces, types, etc.
    type ArtistLink = {
      linkLabel: any;
      linkType: any;
      url: string;
      name: string;
    };
    type Settings = {
      platformPercent: number;
      defaultCurrency?: string;
      stripe?: {
        key?: string;
        publishableKey?: string;
        webhookSigningSecret?: string;
        webhookConnectSigningSecret?: string;
        webhookEndpointId?: string;
      };
      paypal?: {
        enabled?: boolean;
        sandbox?: boolean;
        clientId?: string;
        clientSecret?: string;
        partnerMerchantId?: string;
        attributionId?: string;
      };
      emailProvider?: {
        provider?: "sendgrid" | "mailgun" | "postmark" | "smtp";
        fromEmail?: string;
        sendgrid?: {
          apiKey?: string;
          webhookPublicKey?: string;
        };
        mailgun?: {
          apiKey?: string;
          domain?: string;
        };
        postmark?: {
          apiKey?: string;
        };
        smtp?: {
          host?: string;
          port?: number;
          secure?: boolean;
          user?: string;
          password?: string;
        };
      };
      s3?: {
        keyId?: string;
        applicationKey?: string;
        keyName?: string;
        endpoint?: string;
        region?: string;
      };
      instanceCustomization?: {
        title?: string;
        contactEmail?: string;
        supportEmail?: string;
        artistId?: string;
        purchaseEmail?: string;
        showHeroOnHome?: boolean;
        tintLogo?: boolean;
        showCustomSplash?: boolean;
        splashTitle?: string;
        splashSubtitle?: string;
        splashTextPosition?: "left" | "center" | "right";
        supportMessage?: string;
        colors?: {
          button?: string;
          buttonText?: string;
          background?: string;
          text?: string;
          body?: string;
        };
      };
      featuredArtistIds?: number[];
      cloudflareTurnstileSecret?: string;
      cloudflareTurnstileSiteKey?: string;
      trustLevelNames?: string[];
      policyNotifications?: { name: string; text: string }[];
    };
    type Properties = {
      colors?: {
        button?: string;
        buttonText?: string;
        background?: string;
        text?: string;
      };
      emails?: {
        support?: string;
        purchase?: string;
      };
      titles?: {
        releases?: string;
        merch?: string;
        about?: string;
        posts?: string;
        roster?: string;
        groupName?: string;
        support?: string;
      };
      tileBackgroundImage?: boolean;
    };
    type NotificationMetaData = {
      ap: {
        actor: string;
        actorName?: string;
        actorHandle?: string;
        objectId?: string;
        url?: string;
        contentWarning?: string;
      };
    };
  }
}

export {};
