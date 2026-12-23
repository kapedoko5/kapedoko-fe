// https://nuxt.com/docs/api/configuration/nuxt-config
const isStaging = (process.env.ENVIRONMENT || "staging") === "staging"

function env(name: string) {
  const key = isStaging ? `STAGING_${name}` : name
  return process.env[key] || process.env[name] || ""
}

export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: false },
  app: {
    head: {
      title: "KapeDoko",
      meta: [
        {
          name: "description",
          content: "Filter Philippine cafes by WiFi, power outlets, hours, and vibe, then open the map. No account needed to browse.",
        },
        { property: "og:site_name", content: "KapeDoko" },
        { property: "og:type", content: "website" },
        { name: "theme-color", content: "#1F6F6B" },
        { name: "viewport", content: "viewport-fit=cover, width=device-width, initial-scale=1" },
      ],
      link: [
        { rel: "icon", href: "/favicon.ico", sizes: "32x32", type: "image/x-icon" },
        { rel: "icon", type: "image/svg+xml", href: "/favicon.svg", sizes: "any" },
        { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32x32.png" },
        { rel: "icon", type: "image/png", sizes: "16x16", href: "/favicon-16x16.png" },
        { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
        { rel: "mask-icon", href: "/favicon.svg", color: "#1F6F6B" },
        { rel: "preconnect", href: "https://fonts.googleapis.com" },
        {
          rel: "preconnect",
          href: "https://fonts.gstatic.com",
          crossorigin: "",
        },
        {
          rel: "stylesheet",
          href: "https://fonts.googleapis.com/css2?family=Kumbh+Sans:wght,YOPQ@100..900,300&display=swap",
        },
      ],
    },
  },
  modules: [
    "@nuxtjs/ionic",
    "@nuxtjs/tailwindcss",
    "shadcn-nuxt",
    "@nuxtjs/supabase",
    "@nuxt/image",
  ],
  css: ["~/assets/css/ionic.css", "~/assets/css/tailwind.css"],
  ionic: {
    css: {
      core: false,
      basic: false,
      utilities: false,
    },
  },
  tailwindcss: {
    cssPath: "~/assets/css/tailwind.css",
  },
  shadcn: {
    prefix: "Ui",
    componentDir: "./app/components/ui",
  },
  supabase: {
    url: env("SUPABASE_URL"),
    key: env("SUPABASE_KEY"),
    redirect: false,
    useSsrCookies: process.env.NUXT_PUBLIC_AUTH_STORAGE !== "local",
    cookieOptions: {
      maxAge: 60 * 60 * 24 * 400,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    },
    clientOptions: {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        flowType: "pkce",
      },
    },
    redirectOptions: {
      login: "/login",
      callback: "/confirm",
      exclude: ["/**"],
      saveRedirectToCookie: false,
    },
  },
  routeRules: {
    // Cafe detail URLs stay indexable; account and staff surfaces never are.
    "/admin/**": { headers: { "x-robots-tag": "noindex, nofollow" } },
    "/owner/**": { headers: { "x-robots-tag": "noindex, nofollow" } },
    "/login": { headers: { "x-robots-tag": "noindex" } },
    "/register": { headers: { "x-robots-tag": "noindex" } },
    "/forgot-password": { headers: { "x-robots-tag": "noindex" } },
    "/reset-password/**": { headers: { "x-robots-tag": "noindex" } },
    "/confirm/**": { headers: { "x-robots-tag": "noindex" } },
    "/app/profile": { headers: { "x-robots-tag": "noindex" } },
    "/app/favorites": { headers: { "x-robots-tag": "noindex" } },
    "/app/wallet": { headers: { "x-robots-tag": "noindex" } },
    "/app/submit-cafe": { headers: { "x-robots-tag": "noindex" } },
    "/app/onboarding": { headers: { "x-robots-tag": "noindex" } },
    "/app/cafes/*/review": { headers: { "x-robots-tag": "noindex" } },
    "/app/cafes/*/check-in": { headers: { "x-robots-tag": "noindex" } },
    "/app/cafes/*/claim": { headers: { "x-robots-tag": "noindex" } },
    "/app/cafes/*/edit": { headers: { "x-robots-tag": "noindex" } },
    "/app/counter": { headers: { "x-robots-tag": "noindex, nofollow" } },
    "/app/counter/**": { headers: { "x-robots-tag": "noindex, nofollow" } },
    // Internal marketing tools (brand book, component generator): reachable by link, kept out of search results.
    "/utils/**": {
      headers: { "x-robots-tag": "noindex, nofollow" },
    },
    "/favicon.ico": {
      headers: {
        "content-type": "image/x-icon",
        "cache-control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    },
    "/favicon.svg": {
      headers: {
        "content-type": "image/svg+xml; charset=utf-8",
        "cache-control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    },
    "/favicon-32x32.png": {
      headers: {
        "cache-control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    },
    "/favicon-16x16.png": {
      headers: {
        "cache-control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    },
    "/apple-touch-icon.png": {
      headers: {
        "cache-control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    },
  },
  runtimeConfig: {
    postgresUrl: env("POSTGRES_URL"),
    public: {
      environment: isStaging ? "staging" : "production",
      siteUrl: (process.env.NUXT_PUBLIC_SITE_URL || "https://kapedoko.com").replace(/\/$/, ""),
      mapTiles: {
        // OpenFreeMap vector style, drawn by MapLibre under the Leaflet markers.
        styleUrl:
          process.env.NUXT_PUBLIC_MAP_STYLE_URL ||
          "https://tiles.openfreemap.org/styles/positron",
        styleAttribution:
          process.env.NUXT_PUBLIC_MAP_STYLE_ATTRIBUTION ||
          '<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/">OpenMapTiles</a> Data from &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        // Raster fallback, used only on devices without WebGL2.
        url:
          process.env.NUXT_PUBLIC_MAP_TILE_URL ||
          "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        attribution:
          process.env.NUXT_PUBLIC_MAP_ATTRIBUTION ||
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      },
      r2PublicBaseUrl: env("NUXT_PUBLIC_R2_PUBLIC_BASE_URL"),
    },
  },
});
