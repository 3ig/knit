/**
 * The published docs versions, for the switcher. The build passes the list it knew (runtime config);
 * in the browser it is refreshed from the deployment's root `versions.json`, so an older version
 * built (and cached) before a newer release still lists every version.
 */
export function useDocsVersions() {
  const { docs } = useRuntimeConfig().public
  const versions = useState<DocsVersion[]>('docs-versions', () => docs.versions)
  onMounted(async () => {
    try {
      // Plain fetch: the deployment's root is outside this version's base path, which $fetch would prepend.
      const response = await fetch(`${docs.rootBase}versions.json`)
      if (!response.ok) return
      const file = await response.json() as DocsVersionsFile
      if (Array.isArray(file.versions) && file.versions.length) versions.value = file.versions
    }
    catch { /* a single-version build has no versions.json: keep the build's list */ }
  })
  return { current: docs, versions }
}
