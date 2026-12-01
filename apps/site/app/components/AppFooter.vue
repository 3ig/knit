<template>
  <UFooter class="border-t border-default">
    <template #left>
      <p class="text-sm text-muted">
        Released under the <a :href="`${GITHUB_URL}/blob/main/LICENSE`" target="_blank" class="font-medium text-default hover:text-primary">MIT License</a>.
      </p>
    </template>

    <AppLogo />

    <template #right>
      <UButton label="Changelog" to="/changelog" color="neutral" variant="link" />
      <UButton label="npm" :to="NPM_URL" target="_blank" icon="i-simple-icons-npm" color="neutral" variant="link" />
      <UButton label="GitHub" :to="GITHUB_URL" target="_blank" icon="i-simple-icons-github" color="neutral" variant="link" />
    </template>
  </UFooter>
</template>
