export function siteUrl(): string {
  const config = useRuntimeConfig()
  return String(config.public.siteUrl).replace(/\/$/, '')
}

/** Staging and preview deploys must never be indexed. */
export function isIndexable(): boolean {
  return useRuntimeConfig().public.environment === 'production'
}
