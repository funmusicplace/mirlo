interface Paginated<T> {
  results: T[];
  limit: number;
  offset: number;
  pages: number;
}

interface InstanceLogo {
  url: string;
  width: number;
  height: number;
}

interface FontFile {
  id: string;
  url: string;
  format: "woff2" | "woff" | "ttf" | "otf";
  weightMin: number;
  weightMax: number;
  style: "normal" | "italic";
  scripts: string[];
  ascentOverride: number | null;
  descentOverride: number | null;
  byteSize: number;
}

interface Font {
  id: string;
  name: string;
  family: string;
  stack: string;
  css: string;
  files: FontFile[];
}

interface InstanceSettings {
  name: string;
  colors: {
    button: string;
    buttonText: string;
    background: string;
    text: string;
  };
  showHeroOnHome: boolean;
  isClosedToPublicArtistSignup: boolean;
  trustLevelNames: string[];
  languages: { short: string; name: string }[] | null;
  setupStage: "welcome" | "guide" | "done";
  stripePublishableKey?: string | null;
  paypal?: {
    clientId: string;
    attributionId: string;
    sandbox: boolean;
  } | null;
  turnstileSiteKey?: string | null;
  contactEmail?: string | null;
  supportEmail?: string | null;
  logo?: InstanceLogo | null;
  mobileLogo?: InstanceLogo | null;
  favicon?: InstanceLogo | null;
  tintLogo?: boolean;
  showCustomSplash?: boolean;
  splashImage?: { sizes: Record<string, string> } | null;
  splashTitle?: string | null;
  splashSubtitle?: string | null;
  splashTextPosition?: SplashTextPosition;
  supportMessage?: string | null;
  defaultCurrency?: string;
  subsonic?: boolean;
  fonts: { heading: Font | null; body: Font | null };
}

type SplashTextPosition = "left" | "center" | "right";

interface SettingsFromAPI {
  cdnUrl?: string;
  adminSecondFactorRequired?: boolean;
  headingFontId?: string | null;
  bodyFontId?: string | null;
  bucketNames?: { prefix: string };
  settings: {
    platformPercent: number;
    defaultCurrency?: string;
    instanceCustomization?: {
      colors?: {
        button?: string;
        buttonText?: string;
        background?: string;
        text?: string;
      };
      artistId?: string;
      title?: string;
      contactEmail?: string;
      supportEmail?: string;
      purchaseEmail?: string;
      showHeroOnHome?: boolean;
      tintLogo?: boolean;
      showCustomSplash?: boolean;
      splashTitle?: string;
      splashSubtitle?: string;
      splashTextPosition?: SplashTextPosition;
      supportMessage?: string;
    };
    stripe?: {
      key?: string;
      keyConfigured?: boolean;
      keyMode?: "test" | "live" | null;
      publishableKey?: string;
      webhookSigningSecret?: string;
      webhookConnectSigningSecret?: string;
      webhookSecretConfigured?: boolean;
      webhookEndpointId?: string;
    };
    paypal?: {
      enabled?: boolean;
      sandbox?: boolean;
      clientId?: string;
      clientSecret?: string;
      clientSecretConfigured?: boolean;
      partnerMerchantId?: string;
      attributionId?: string;
    };
    emailProvider?: {
      provider?: "sendgrid" | "mailgun" | "postmark" | "smtp";
      fromEmail?: string;
      sendgrid?: {
        apiKey?: string;
        apiKeyConfigured?: boolean;
        webhookPublicKey?: string;
      };
      mailgun?: {
        apiKey?: string;
        apiKeyConfigured?: boolean;
        domain?: string;
      };
      postmark?: {
        apiKey?: string;
        apiKeyConfigured?: boolean;
      };
      smtp?: {
        host?: string;
        port?: number;
        secure?: boolean;
        user?: string;
        password?: string;
        passwordConfigured?: boolean;
      };
    };
    cloudflareTurnstileSecret?: string;
    cloudflareTurnstileSecretConfigured?: boolean;
    cloudflareTurnstileSiteKey?: string;
    featuredArtistIds?: number[];
    trustLevelNames?: string[];
    policyNotifications?: PolicyNotification[];
  };
  terms: string;
  privacyPolicy: string;
  cookiePolicy: string;
  showQueueDashboard: boolean;
  isClosedToPublicArtistSignup: boolean;
  contentPolicy: string;
  defconLevel: number;
}

interface PolicyNotification {
  name: string;
  text: string;
}

interface LoggedInUser {
  email: string;
  accountingEmail?: string;
  name: string;
  id: number;
  urlSlug?: string;
  artists: Artist[];
  editableArtistIds?: number[];
  artistUserSubscriptions?: ArtistUserSubscription[];
  userTrackGroupPurchases?: { trackGroupId: number }[];
  userTrackPurchases?: { trackId: number }[];
  pledges?: {
    fundraiserId: number;
    fundraiser: { goalAmount: number; isAllOrNothing: boolean };
    amount: number;
  }[];
  isAdmin: boolean;
  needsAdminVerification?: boolean;
  currency?: string;
  featureFlags?: string[];
  isLabelAccount: boolean;
  combineSubscriptionEmails?: boolean;
  properties?: { tileBackgroundImage?: boolean };
  wishlist?: {
    trackGroupId: number | null;
    trackId: number | null;
    merchId: string | null;
  }[];
  language?: string;
  canCreateArtists?: boolean;
  merchPurchase?: MerchPurchase[];
}

interface Track {
  title?: string;
  isPlayable?: boolean;
  id: number;
  status: "preview" | "must-own";
  artistId: number;
  trackGroup: TrackGroup;
  trackGroupId: number;
  image?: {
    sizes?: { [key: number]: string };
    updatedAt?: string;
  } | null;
  order: number;
  allowMirloPromo?: boolean;
  allowIndividualSale: boolean;
  description: string;
  minPrice: number; // in cents;
  metadata: { [key: string]: any };
  audio?: {
    url: string;
    createdAt: string;
    duration: number; // in seconds
    uploadState: "STARTED" | "SUCCESS" | "ERROR";
    originalFilename: string;
  };
  isPreview: boolean;
  trackArtists?: {
    role?: string;
    artistId?: number;
    artistName?: string;
    appearsAs: TrackArtistAppearance;
    trackId?: number;
    order: number;
  }[];
  mainArtists?: ArtistLink[];
  featuredArtists?: ArtistLink[];
  mainArtistsSource?: "track" | "release";
  licenseId?: number | null;
  license?: {
    short: string;
    name: string;
    link?: string;
  };
  isrc?: string | null;
  iswc?: string | null;
  urlSlug?: string;
  lyrics?: string;
}

interface Tag {
  tag: string;
}

type TrackArtistAppearance = "MAIN" | "FEATURED" | "CREDITS_ONLY";

interface ArtistLink {
  name: string;
  urlSlug?: string;
  artistId?: number;
  role?: string;
}

interface TrackGroupArtist {
  id: string;
  artistName: string;
  artistId: number | null;
  order: number;
  artist: { id: number; name: string; urlSlug: string } | null;
}

type PayeePayments = { oneOff: boolean; recurring: boolean };

interface TrackGroup {
  payments?: PayeePayments;
  title?: string;
  adminEnabled: boolean;
  hideFromSearch?: boolean;
  catalogNumber?: string;
  upc?: string | null;
  trackGroupArtists?: TrackGroupArtist[];
  releaseArtists?: ArtistLink[];
  releaseArtistsSource?: "credited" | "owner";
  coverImageAlt?: string;
  coverCredit?: string | null;
  id: number;
  releaseDate?: string;
  publishedAt?: string;
  about?: string;
  currency: string;
  isGettable: boolean;
  isIncludedInSubscription?: boolean;
  isSubscriberExclusive?: boolean;
  subscriptionArtist?: { id: number; urlSlug: string; name: string };
  credits?: string;
  artistId?: number;
  artist: Artist;
  tracks: Track[];
  updatedAt: string;
  createdAt: string;
  tags?: string[];
  merch?: Merch[];
  isHiddenTrackGroupForSongDrafts?: boolean;
  paymentToUserId?: number;
  fundraiserId?: number;
  fundraiser?: {
    id: number;
    goalAmount: number;
    minPledge: number;
    isAllOrNothing: boolean;
    endDate: string;
    name?: string;
    description?: string | null;
    status?: "ACTIVE" | "SUCCESSFUL" | "FAILED";
    isPublic?: boolean;
    urlSlug?: string | null;
  } | null;
  paymentToUser?: {
    email: string;
    name?: string;
    id: number;
  };
  cover?: {
    updatedAt: string;
    id: string;
    url: string[];
    sizes?: { [key: number]: string };
  };
  minPrice?: number; // in cents
  suggestedPrice?: number; // in cents
  urlSlug?: string;
  userTrackGroupPurchases?: { userId: number }[];
  platformPercent: number;
  isPriceFixed: boolean;
  downloadableContent?: TrackGroupDownloadableContent[];
  defaultAllowMirloPromo: boolean;
  defaultTrackAllowIndividualSale: boolean;
  defaultTrackMinPrice?: number; // in cents
  defaultIsPreview: boolean;
  isPreorder: boolean;
  scheduleEndOnReleaseDate: boolean;
  makeTracksPreviewableOnRelease: boolean;
  isPublic: boolean;
  hasNotifiedFollowers?: boolean;
  totalTracks?: number;
  deletedAt?: string | null;
}

interface Post {
  title: string;
  id: number;
  urlSlug?: string;
  content: string;
  publishedAt: string;
  artist?: Artist;
  isPublic: boolean;
  artistId?: number;
  isContentHidden: boolean;
  minimumSubscriptionTierId?: number;
  postSubscriptionTiers?: { profileSubscriptionTierId: number }[];
  featuredImageId?: string;
  featuredImage?: { src: string };
  featuredImageCredit?: string | null;
  isDraft: boolean;
  tracks?: {
    postId: number;
    trackId: number;
    isPlayable?: boolean;
    title?: string;
    audioDuration?: number;
  }[];
  trackCount?: number;
}

interface PostImage {
  src: string;
  id: string;
  postId: number;
  featuredForPost?: Post[];
}

type ArtistColors = {
  button?: string;
  buttonText?: string;
  background?: string;
  text?: string;
  // Cascade is handled at the CSS level via a theme.css alias:
  //   --mi-secondary-text-color: var(--mi-text-color)
  secondaryText?: string;
};

interface Notification {
  content: string;
  isRead: boolean;
  spamReportedAt?: string | null;
  id: string;
  createdAt: string;
  notificationType:
    | "NEW_ARTIST_POST"
    | "NEW_ARTIST_ALBUM"
    | "NEW_ARTIST_PREORDER"
    | "USER_BOUGHT_YOUR_ALBUM"
    | "USER_BOUGHT_YOUR_TRACK"
    | "USER_REDEEMED_YOUR_ALBUM"
    | "USER_FOLLOWED_YOU"
    | "USER_SUBSCRIBED_TO_YOU"
    | "LABEL_ADDED_ARTIST"
    | "FUNDRAISER_PLEDGE_CHARGED"
    | "ARTIST_CONTACT_MESSAGE"
    | "PROFILE_MANAGER_INVITE"
    | "AP_MENTION";
  metadata?: {
    ap?: {
      actor: string;
      actorName?: string;
      actorHandle?: string;
      objectId?: string;
      url?: string;
      contentWarning?: string;
    };
  } | null;
  post?: Post;
  relatedUser?: User;
  artist?: Artist;
  artistId?: number;
  subscription?: ArtistUserSubscription;
  trackGroup?: TrackGroup & {
    artist: Artist;
    purchase?: { transaction?: UserTransaction } | null;
  };
}

interface Link {
  url: string;
  linkType?: string;
  linkLabel?: string;
  inHeader?: boolean;
  iconUrl?: string;
}

interface ArtistLabel {
  artistId: number;
  artist: Artist;
  labelUserId: number;
  labelUser: {
    name: string;
    id: number;
    artists?: Artist[];
  };
  isLabelApproved: boolean;
  canLabelManageArtist: boolean;
  canLabelAddReleases: boolean;
  isArtistApproved: boolean;
  isDisplayedOnArtistPage: boolean;
}

interface LocationTag {
  id: number;
  city: string;
  region?: string;
  country: string;
  slug: string;
  createdAt: string;
  updatedAt: string;
}

type ProfileType = "ARTIST" | "LABEL" | "LISTENER";

type ProfileCapability =
  | "releases"
  | "catalogImport"
  | "merch"
  | "support"
  | "tips"
  | "fundraisers"
  | "posts"
  | "roster"
  | "tourDates"
  | "directMessages"
  | "labelMembership"
  | "team"
  | "subscriberImport"
  | "catalogExport"
  | "yearGrid";

interface Artist {
  name: string;
  canImportSubscribers?: boolean;
  maxFreePlays?: number;
  shortDescription?: string;
  bio: string;
  type: ProfileType;
  activityPub: boolean;
  apActorUrl?: string;
  capabilities?: ProfileCapability[];
  payments?: PayeePayments;
  federatedStreaming: boolean;
  allowDirectMessages?: boolean;
  notifyOnSubscriptionEnd?: boolean;
  allowFediverseMentions?: boolean;
  urlSlug?: string;
  userId: number;
  paymentToUserId?: number;
  id: number;
  location?: string;
  enabled: boolean;
  createdAt: string;
  defaultPlatformFee?: number;
  artistLabels?: ArtistLabel[];
  trackGroups: TrackGroup[];
  links?: string[];
  linksJson?: Link[];
  purchaseEntireCatalogMinPrice?: number;
  purchaseEntireCatalogPercentage?: number | null;
  purchaseEntireCatalogEnabled?: boolean;
  posts: Post[];
  tourDates?: {
    date: string;
    location: string;
    ticketsUrl: string;
  }[];
  subscriptionTiers: ArtistSubscriptionTier[];
  artistLocationTags?: {
    locationTag: LocationTag;
  }[];
  properties?: {
    colors?: ArtistColors;
    transparentContainer?: boolean;
    tileBackgroundImage?: boolean;
    titles?: {
      releases?: string;
      merch?: string;
      posts?: string;
      support?: string;
      supportButton?: string;
      roster?: string;
      groupName?: string;
    };
    tabOrder?: Array<"roster" | "releases" | "posts" | "support" | "merch">;
    releasesPerRow?: number;
    emails?: {
      support?: string | null;
      purchase?: string | null;
    };
    showTipOnSupportPage?: boolean;
  };
  announcementText?: string;
  user?: Partial<User> & { artistLabels?: ArtistLabel[] };
  background?: {
    url: string;
    sizes?: { [key: number]: string; original: string };
    updatedAt: string;
  };
  avatar?: {
    url: string;
    sizes?: { [key: string]: string };
    updatedAt: string;
  };
  merch: Merch[];
}

interface User {
  id: number;
  email: string;
  name?: string;
  artists: Artist[];
  updatedAt: string;
  createdAt: string;
  lastSeenAt?: string;
  currency: string;
  stripeAccountId?: string;
}

interface Invite {
  id: string;
  email: string;
  createdAt: string;
  usedAt?: string;
  invitedBy?: {
    id: number;
    email: string;
    name?: string;
  };
  invitedById?: number;
  accountType: "ARTIST" | "LISTENER" | "LABEL";
  usedBy: User;
}

interface UserFromAdmin {
  id: number;
  email: string;
  name?: string;
  artists: Artist[];
  updatedAt: string;
  createdAt: string;
  lastSeenAt?: string;
  stripeAccountId?: string;
  currency: string;
  hasPendingEmailConfirmation: boolean;
  isAdmin: boolean;
  receiveMailingList: boolean;
  isLabelAccount: boolean;
  featureFlags: string[];
  trustLevel: number;
  trustLevelChanges: UserTrustLevelChange[];
  spamStrikes: number;
  canCreateArtists: boolean;
  accountingEmail?: string;
  disabledAt?: string | null;
  emailBouncedAt?: string | null;
  emailBounceReason?: string | null;
}

interface UserTrustLevelChange {
  id: number;
  fromLevel: number;
  toLevel: number;
  reason: "ADMIN" | "PAYMENT_ACCOUNT_VERIFIED" | "SPAM_REPORTED";
  createdAt: string;
  changedBy?: { email: string } | null;
}

interface ArtistFromAdmin {
  id: number;
  name?: string;
  enabled: boolean;
}
interface ArtistSubscriptionTier {
  id: number;
  artistId: number;
  artist: Artist;
  minAmount?: number;
  defaultAmount?: number | null;
  name: string;
  urlSlug?: string | null;
  order?: number | null;
  description: string;
  interval: "MONTH" | "YEAR";
  collectAddress?: boolean;
  isDefaultTier: boolean;
  platformPercent: number;
  digitalDiscountPercent?: number;
  merchDiscountPercent?: number;
  allowVariable?: boolean;
  autoPurchaseAlbums?: boolean;
  hiddenAt?: string | null;
  images: {
    imageId: string;
    image: {
      id: string;
      url: string[];
      sizes: { [key: number]: string };
      updatedAt: string;
    };
  }[];
  releases?: SubscriptionTierRelease[];
  merch?: { tierId: number; merchId: string }[];
  subscriberCount?: number;
}

interface MerchImage {
  id: string;
  merchId: string;
  imageId: string | null;
  position: number;
  url: string[];
  updatedAt: string;
  sizes?: { [key: number]: string };
}

interface SubscriptionTierRelease {
  tierId: number;
  trackGroupId: number;
  trackGroup: TrackGroup & { artist: Artist };
  order?: number | null;
  createdAt: string;
}

interface ArtistUserSubscription {
  id: number;
  amount: number;
  userId: number;
  artistSubscriptionTierId: number;
  artistSubscriptionTier: ArtistSubscriptionTier;
  isPaid?: boolean;
  receiveEmail?: boolean;
  shippingAddress?: {
    name?: string;
    address?: {
      line1?: string;
      line2?: string;
      city?: string;
      state?: string;
      postal_code?: string;
      country?: string;
    };
  };
  artistUserSubscriptionCharges?: {
    id: string;
    transaction?: {
      paymentStatus: string;
    };
  }[];

  deleteReason?: string;
  nextBillingDate?: string;
  expiresAt?: string | null;
}

interface ArtistUserSubscriptionCharge {
  id: string;
  currency: string;
  amountPaid: number;
  artistUserSubscriptionId: number;
  artistUserSubscription: ArtistUserSubscription;
  createdAt: string;
  transaction?: UserTransaction;
}

interface UserWishlistItem {
  id: number;
  userId: number;
  createdAt: string;
  trackGroupId: number | null;
  trackGroup: TrackGroup | null;
  trackId: number | null;
  track: Track | null;
  merchId: string | null;
  merch: Merch | null;
}

interface UserTransaction {
  userId: number | null;
  user: User | null;
  platformCut: number;
  currency: string;
  amount: number;
  createdAt: string;
  id: string;
  trackGroupPurchases?: TrackGroupPurchaseWithTrackGroup[];
  merchPurchases?: MerchPurchaseWithMerch[];
  trackPurchases?: UserTrackPurchase[];
}

interface UserTrackGroupPurchase {
  userId: number;
  user?: User;
  trackGroupId: number;
  trackGroup?: TrackGroup;
  singleDownloadToken?: string;
}

interface UserTrackPurchase {
  userId: number;
  user?: User;
  trackId: number;
  track?: Track;
  pricePaid: number;
  currencyPaid: string;
  datePurchased: string;
}

interface UserArtistTip {
  userId: number | null;
  artistId: number;
  pricePaid: number;
  currencyPaid: string;
  datePurchased: string;
}

type AccountStatus = {
  chargesEnabled: boolean;
  detailsSubmitted: boolean;
  stripeAccountId: string;
  defaultCurrency?: string;
};

type PaymentProcessor = "stripe" | "paypal";

type PaymentAccountStatus = {
  accountId: string;
  canReceivePayments: boolean;
  email?: string | null;
  currency?: string | null;
  scopes?: string[];
  problems?: string[];
};

interface License {
  id: number;
  short: string;
  link?: string;
}
interface ShippingDestination {
  id: string;
  homeCountry: string;
  destinationCountry: string | null;
  merchId: string;
  costUnit: number;
  costExtraUnit: number;
}

interface MerchOption {
  name: string;
  quantityRemaining: number;
  sku: string;
  id: string;
  additionalPrice: number;
  merchOptionType?: MerchOptionType;
  merchOptionTypeId?: string;
}

interface MerchOptionType {
  optionName: string;
  id: string;
  required?: boolean;
  options: MerchOption[];
}

interface Merch {
  artistId: number;
  description: string;
  artist: Artist;
  title: string;
  catalogNumber?: string;
  minPrice: number;
  suggestedPrice?: number | null;
  currency: string;
  urlSlug: string | null;
  quantityRemaining: number;
  id: string;
  includePurchaseTrackGroupId?: number | null;
  includePurchaseTrackGroup?: TrackGroup;
  isPublic: boolean;
  images: MerchImage[];
  shippingDestinations: ShippingDestination[];
  optionTypes?: MerchOptionType[];
  downloadableContent?: MerchDownloadableContent[];
  platformPercent?: number;
  externalUrl?: string | null;
  order?: number | null;
  itemTypeId?: number | null;
  itemType?: MerchItemType | null;
}

interface MerchItemType {
  id: number;
  name: string;
}

interface Fundraiser {
  id: number;
  name: string;
  description?: string | null;
  isAllOrNothing: boolean;
  goalAmount: number;
  minPledge: number;
  endDate: string | null;
  videoUrl?: string | null;
  videoEmbedUrl?: string | null;
  urlSlug?: string | null;
  isPublic?: boolean;
  status?: "ACTIVE" | "SUCCESSFUL" | "FAILED";
  trackGroups: TrackGroup[];
}

interface FundraiserTotals {
  amountRaised: number;
  pledgeCount: number;
}

interface FundraiserImage {
  id: string;
  fundraiserId: number;
  imageId: string;
  position: number;
  url: string[];
  sizes?: { [key: number]: string };
}

interface ManagedFundraiser extends Fundraiser, FundraiserTotals {
  images?: FundraiserImage[];
}

interface PublicFundraiser
  extends Omit<Fundraiser, "trackGroups">, FundraiserTotals {
  currency?: string;
  images: FundraiserImage[];
  recentPledges: { id: number; amount: number; createdAt: string }[];
  trackGroups: Pick<
    TrackGroup,
    "id" | "title" | "urlSlug" | "platformPercent"
  >[];
  artist: Pick<
    Artist,
    | "id"
    | "name"
    | "urlSlug"
    | "userId"
    | "paymentToUserId"
    | "defaultPlatformFee"
    | "avatar"
    | "payments"
  > & { user?: { currency?: string } };
}

interface FundraiserSummary
  extends Omit<Fundraiser, "trackGroups">, FundraiserTotals {
  trackGroups: Pick<TrackGroup, "id" | "title">[];
}

interface FundraiserPledge {
  id: number;
  userId: number;
  fundraiserId: number;
  amount: number;
  createdAt: string;
  cancelledAt: string | null;
  paidAt: string | null;
  user: User;
}

interface Label {
  id: number;
  name: string;
  urlSlug: string;
  profile: Artist;
}

interface MerchPurchase {
  merchId: string;
  id: string;
  merch: Merch;
  user: User | null;
  userId: number | null;
  createdAt: string;
  updatedAt: string;
  quantity: number;
  trackingNumber?: string;
  trackingWebsite?: string;
  options?: MerchOption[];
  fulfillmentStatus: "NO_PROGRESS" | "STARTED" | "SHIPPED" | "COMPLETED";
  shippingAddress?: {
    name?: string;
    address?: {
      line1?: string;
      line2?: string;
      city?: string;
      state?: string;
      postal_code?: string;
      country?: string;
    };
  };
}

interface DownloadableContent {
  id: number;
  createdAt: string;
  updatedAt: string;
  originalFilename: string;
  trackGroups: TrackGroupDownloadableContent[];
  merch: MerchDownloadableContent[];

  downloadUrl?: string;
}

interface MerchDownloadableContent {
  merchId: string;
  merch: Merch;
  downloadableContentId: string;
  downloadableContent: DownloadableContent;
}

interface TrackGroupDownloadableContent {
  trackGroupId: number;
  trackGroup: TrackGroup;
  downloadableContentId: string;
  downloadableContent: DownloadableContent;
}

// Zip Import Types
interface AlbumMeta {
  title?: string;
  year?: number;
  date?: string;
  label?: string;
  genres?: string[];
  albumArtist?: string;
  releaseDate?: string;
  description?: string;
}

interface ExtractedAudioFile {
  file: File;
  title: string;
  artists: string[];
  trackNumber: number | null;
  isrc?: string;
  duration?: number;
  artImageIndex?: number;
}

interface ExtractedImageFile {
  file: File;
  name: string;
  dataUrl?: string; // base64 data URL for preview
  embedded?: boolean;
}

interface ExtractedDownloadableContentFile {
  file: File;
  name: string;
}

interface PreScanResult {
  audioFiles: ExtractedAudioFile[];
  imageFiles: ExtractedImageFile[];
  downloadableContentFiles: ExtractedDownloadableContentFile[];
  invalidFiles: { name: string; reason: string }[];
  albumMeta: AlbumMeta;
}

type YearGrid = {
  year: number;
  headline: string | null;
  description: string | null;
  rows: number[];
  storyImageUrl?: string | null;
  ogImageUrl?: string | null;
} & (
  | { kind: "ARTISTS"; items: Artist[] }
  | { kind: "RELEASES"; items: TrackGroup[] }
);

type SupportSource =
  | "purchase"
  | "free"
  | "merch"
  | "tip"
  | "subscription"
  | "pledge"
  | "favorite"
  | "download"
  | "play";

type SupportSummary = {
  paid: boolean;
  sources: SupportSource[];
  plays: number;
  firstAt: string;
  lastAt: string;
};

type SupportedProfile = SupportSummary & {
  profile: Artist;
  releases: (SupportSummary & { trackGroup: TrackGroup })[];
};

type SavedYearGrid = {
  year: number;
  kind: YearGrid["kind"];
  headline: string | null;
  description: string | null;
  items: number[];
  publishedAt: string | null;
};
