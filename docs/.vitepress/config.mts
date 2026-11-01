import { defineConfig } from "vitepress";

// https://vitepress.dev/reference/site-config
export default defineConfig({
  // Use Canonical URL, but only the path and with no trailing /
  // End result is like: `/en/latest`
  base: process.env.READTHEDOCS_CANONICAL_URL
    ? new URL(process.env.READTHEDOCS_CANONICAL_URL).pathname.replace(/\/$/, "")
    : "",
  title: "Mirlo",
  description:
    "Documentation for the open source music sales and patronage platform.",
  themeConfig: {
    // https://vitepress.dev/reference/default-theme-config
    search: {
      provider: "local",
    },
    nav: [
      { text: "Home", link: "/" },
      { text: "FAQ", link: "/faq" },
      { text: "Features", link: "/features" },
      { text: "Troubleshooting", link: "/troubleshooting" },
    ],
    editLink: {
      pattern: "https://github.com/funmusicplace/mirlo/edit/main/docs/:path",
    },
    i18nRouting: true,
    sidebar: [
      {
        text: "Features",
        link: "/features",
        items: [
          { text: "For artists", link: "/features/for-artists" },
          { text: "For labels", link: "/features/for-labels" },
          { text: "For listeners", link: "/features/for-listeners" },
        ],
      },
      { text: "FAQ", link: "/faq" },
      { text: "Troubleshooting", link: "/troubleshooting" },
      {
        text: "How Tos",
        link: "/how-tos",
        items: [
          {
            text: "Setting up an artist account",
            link: "/how-tos/setting-up-an-artist-account",
          },
          { text: "Fundraisers", link: "/how-tos/fundraisers" },  
          {
            text: "Subscriber-only releases",
            link: "/how-tos/subscriber-only-releases",
          },
          { text: "Label Guide", link: "/how-tos/label-accounts" },
          {
            text: "Accepting more payment types",
            link: "/how-tos/accepting-more-payment-types",
          },
          {
            text: "The social web and discovery",
            link: "/how-tos/social-web-and-discovery",
          },
          {
            text: "Making your own album art",
            link: "/how-tos/making-your-own-album-art",
          },
          {
            text: "Customizing your profile",
            link: "/how-tos/customizing-mirlo",
          },
          {
            text: "Listening in Subsonic apps",
            link: "/how-tos/listening-in-subsonic-apps",
          },
        ],
      },
      {
        text: "Developers: using the API",
        link: "/api",
        items: [
          {
            text: "Catalog feeds and streaming (Canimus)",
            link: "/api/canimus",
          },
          { text: "Sign in with Mirlo", link: "/api/oauth" },
          { text: "Setting up Sign in with Mirlo", link: "/api/oauth-setup" },
        ],
      },
      {
        text: "Payouts",
        link: "/payouts",
      },
      {
        text: "Hosting Mirlo",
        link: "/hosting",
        items: [
          {
            text: "Step-by-step installation",
            link: "/hosting/manual-install",
          },
          {
            text: "Hetzner deployment",
            link: "/hosting/hetzner",
          },
          {
            text: "Maintenance and updates",
            link: "/hosting/maintenance",
          },
          {
            text: "Troubleshooting",
            link: "/hosting/troubleshooting",
          },
          {
            text: "Object storage & buckets",
            link: "/hosting/object-storage",
          },
        ],
      },
      {
        text: "For Mirlo Maintainers",
        link: "/maintaining",
        items: [
          {
            text: "Translation",
            link: "/maintaining/translation",
          },
          {
            text: "System Architecture",
            link: "/maintaining/system-architecture",
          },
          { text: "Rapid Response", link: "/maintaining/rapid-response" },
          { text: "Releases", link: "/maintaining/releases" },
        ],
      },
    ],

    socialLinks: [
      { icon: "github", link: "https://github.com/funmusicplace/mirlo" },
    ],
  },
  locales: {
    root: {
      label: "English",
      lang: "en",
    },
    fr: {
      label: "Français",
      lang: "fr",
      title: "Mirlo",
      description:
        "Documentation de la plateforme open source de vente de musique et de mécénat.",
      themeConfig: {
        nav: [
          { text: "Accueil", link: "/fr/" },
          { text: "FAQ", link: "/faq" },
          { text: "Fonctionnalités", link: "/features" },
        ],
        sidebar: [
          {
            text: "Fonctionnalités",
            link: "/features",
          },
          { text: "FAQ", link: "/faq" },
        ],
      },
      // dir: 'rtl' // uncomment for right-to-left languages. also see https://vitepress.dev/guide/i18n#rtl-support-experimental
    },
    // insert other locales above
  },
});
