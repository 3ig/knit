import type {
  AdminFieldMeta,
  AdminIndexCard,
  AdminIndexModel,
  AdminIndexPage,
  AdminIndexResponse,
  AdminModelMeta,
} from '#knit/admin-types'

/**
 * @internal
 * Message key for a free-text config value (a group name or fieldset title):
 * lowercase ASCII words joined by `_`, e.g. `"Example blog"` → `example_blog`.
 */
export function adminI18nKey(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

/** An index group with its translated `label` (`name` stays the configured English name). */
export interface AdminLocalizedGroup {
  /** Group name as configured (English). */
  name: string
  /** Translated group label. */
  label: string
  /** Models, with translated labels. */
  models: AdminIndexModel[]
  /** Custom pages, with translated labels. */
  pages: AdminIndexPage[]
}

/** Interpolation values every model-related message can use. */
export interface AdminModelParams {
  [key: string]: string
  /** Singular label as configured or translated, e.g. "Post" / "Beitrag". */
  model: string
  /** Lowercased singular, for languages that lowercase nouns mid-sentence ("Add post"). */
  modelLower: string
  /** Plural label, e.g. "Posts" / "Beiträge". */
  models: string
  modelsLower: string
}

/**
 * Admin translations. Model metadata comes from the server in English (configured or derived
 * labels); these helpers swap in optional translations from the active locale's messages:
 *
 * - `knit.models.<slug>.label` / `.labelPlural`
 * - `knit.models.<slug>.fields.<field>` / `.help.<field>`
 * - `knit.models.<slug>.fieldsets.<title key>.title` / `.description`
 * - `knit.models.<slug>.actions.<name>.label` / `.confirm` (bulk actions)
 * - `knit.models.<slug>.objectActions.<name>.label` / `.confirm` / `.inputs.<key>.label|help|placeholder`
 * - `knit.models.<slug>.actions.<name>.done` / `.objectActions.<name>.done`: the toast after an action
 *   ran, with the values its handler returned in `params` (`count` picks the plural form)
 * - `knit.models.<slug>.inlines.<name>`, `.manyToMany.<name>`
 * - `knit.models.<slug>.columns.<name>` (computed list columns), `.panels.<title key>` (edit-page panel titles)
 * - `knit.groups.<group key>`
 * - `knit.adminPages.<path key>` (custom pages; `blog-insights` → `blog_insights`), `knit.dashboardCards.<name key>`
 *
 * Anything without a translation keeps the configured English text.
 */
export function useAdminI18n() {
  const i18n = useNuxtApp().$i18n

  /** The translation for `key` in the active locale, else `fallback`. */
  function optional(key: string, fallback: string): string {
    return i18n.te(key) ? i18n.t(key) : fallback
  }
  function optionalOrUndefined(key: string, fallback: string | undefined): string | undefined {
    return i18n.te(key) ? i18n.t(key) : fallback
  }

  const lower = (text: string): string => text.toLocaleLowerCase(i18n.locale.value)
  const base = (slug: string): string => `knit.models.${slug}`

  const modelLabel = (slug: string, fallback: string): string => optional(`${base(slug)}.label`, fallback)
  const modelLabelPlural = (slug: string, fallback: string): string => optional(`${base(slug)}.labelPlural`, fallback)
  const fieldLabel = (slug: string, field: string, fallback: string): string => optional(`${base(slug)}.fields.${field}`, fallback)
  const groupLabel = (name: string): string => optional(`knit.groups.${adminI18nKey(name)}`, name)

  function localizeField(slug: string | null, field: AdminFieldMeta): AdminFieldMeta {
    if (!slug) return field
    const help = optionalOrUndefined(`${base(slug)}.help.${field.key}`, field.help)
    return {
      ...field,
      label: fieldLabel(slug, field.key, field.label),
      ...(help !== undefined ? { help } : {}),
    }
  }

  /** A copy of the model metadata with every label, help text and action text translated. */
  function localizeMeta(meta: AdminModelMeta): AdminModelMeta {
    const key = base(meta.slug)
    const fields = meta.fields.map(f => localizeField(meta.slug, f))
    const fieldsByKey = new Map(fields.map(f => [f.key, f]))
    const label = modelLabel(meta.slug, meta.label)
    const labelPlural = modelLabelPlural(meta.slug, meta.labelPlural)
    const params = modelParams({ label, labelPlural })

    /**
     * Confirmation text: a translation, else the server's text. `confirm: true` makes the server
     * generate an English default ("Run “Ban” on this user?"); that one is rebuilt in the active
     * language around the translated action label.
     */
    function confirmText(
      translationKey: string,
      server: string | null | undefined,
      action: { label: string, translated: string },
      scope: 'selected' | 'object',
    ): string | undefined {
      // `null` too: JSON turns an absent confirmation into `null`.
      if (server === undefined || server === null) return undefined
      if (i18n.te(translationKey)) return i18n.t(translationKey)
      const generated = scope === 'selected'
        ? `Run “${action.label}” on the selected ${meta.labelPlural.toLowerCase()}?`
        : `Run “${action.label}” on this ${meta.label.toLowerCase()}?`
      if (server !== generated) return server
      return i18n.t(scope === 'selected' ? 'knit.admin.confirmSelected' : 'knit.admin.confirmObject', { ...params, action: action.translated })
    }

    return {
      ...meta,
      label,
      labelPlural,
      group: groupLabel(meta.group),
      fields,
      fieldsets: meta.fieldsets.map((set) => {
        const setKey = `${key}.fieldsets.${adminI18nKey(set.title)}`
        const description = set.title ? optionalOrUndefined(`${setKey}.description`, set.description) : set.description
        return {
          ...set,
          title: set.title ? optional(`${setKey}.title`, set.title) : set.title,
          ...(description !== undefined ? { description } : {}),
        }
      }),
      listFilter: meta.listFilter.map(filter => ({
        ...filter,
        label: fieldsByKey.get(filter.field)?.label ?? filter.label,
        ...(filter.type === 'boolean' && filter.options
          ? { options: filter.options.map(o => ({ ...o, label: String(o.value) === 'true' ? i18n.t('knit.common.yes') : i18n.t('knit.common.no') })) }
          : {}),
      })),
      actions: meta.actions.map(({ confirm: serverConfirm, ...action }) => {
        const actionKey = `${key}.actions.${action.name}`
        const translated = optional(`${actionKey}.label`, action.label)
        const confirm = confirmText(`${actionKey}.confirm`, serverConfirm, { label: action.label, translated }, 'selected')
        return {
          ...action,
          label: translated,
          ...(confirm !== undefined ? { confirm } : {}),
        }
      }),
      objectActions: meta.objectActions.map(({ confirm: serverConfirm, ...action }) => {
        const actionKey = `${key}.objectActions.${action.name}`
        const translated = optional(`${actionKey}.label`, action.label)
        const confirm = confirmText(`${actionKey}.confirm`, serverConfirm, { label: action.label, translated }, 'object')
        return {
          ...action,
          label: translated,
          ...(confirm !== undefined ? { confirm } : {}),
          inputs: action.inputs.map((input) => {
            const help = optionalOrUndefined(`${actionKey}.inputs.${input.key}.help`, input.help)
            const placeholder = optionalOrUndefined(`${actionKey}.inputs.${input.key}.placeholder`, input.placeholder)
            return {
              ...input,
              label: optional(`${actionKey}.inputs.${input.key}.label`, input.label),
              ...(help !== undefined ? { help } : {}),
              ...(placeholder !== undefined ? { placeholder } : {}),
            }
          }),
        }
      }),
      inlines: meta.inlines.map(inline => ({
        ...inline,
        label: optional(`${key}.inlines.${inline.name}`, inline.label),
        fields: inline.fields.map(f => localizeField(inline.model, f)),
      })),
      computedColumns: (meta.computedColumns ?? []).map(column => ({ ...column, label: optional(`${key}.columns.${column.name}`, column.label) })),
      panels: (meta.panels ?? []).map(panel => (panel.title ? { ...panel, title: optional(`${key}.panels.${adminI18nKey(panel.title)}`, panel.title) } : panel)),
      manyToMany: meta.manyToMany.map((relation) => {
        const help = optionalOrUndefined(`${key}.help.${relation.name}`, relation.help)
        return {
          ...relation,
          label: optional(`${key}.manyToMany.${relation.name}`, relation.label),
          ...(help !== undefined ? { help } : {}),
        }
      }),
    }
  }

  /** The dashboard index with translated group and model labels. */
  function localizeIndex(index: AdminIndexResponse | null | undefined): AdminLocalizedGroup[] {
    return (index?.groups ?? []).map(group => ({
      name: group.name,
      label: groupLabel(group.name),
      models: group.models.map(m => ({
        ...m,
        label: modelLabel(m.slug, m.label),
        labelPlural: modelLabelPlural(m.slug, m.labelPlural),
      })),
      pages: (group.pages ?? []).map(page => ({ ...page, label: optional(`knit.adminPages.${adminI18nKey(page.path)}`, page.label) })),
    }))
  }

  /** Dashboard cards with translated titles. */
  function localizeCards(cards: readonly AdminIndexCard[] | null | undefined): AdminIndexCard[] {
    return (cards ?? []).map(card => (card.title === undefined || card.title === null
      ? card
      : { ...card, title: optional(`knit.dashboardCards.${adminI18nKey(card.name)}`, card.title) }))
  }

  /** `{model}`, `{modelLower}`, `{models}`, `{modelsLower}` for messages about a model. */
  function modelParams(meta: { label: string, labelPlural: string } | null | undefined): AdminModelParams {
    const model = meta?.label ?? ''
    const models = meta?.labelPlural ?? ''
    return { model, modelLower: lower(model), models, modelsLower: lower(models) }
  }

  /** "1 post" / "3 posts" in the active language (`knit.admin.count`). */
  function countOf(meta: { label: string, labelPlural: string } | null | undefined, count: number): string {
    return i18n.t('knit.admin.count', { ...modelParams(meta), count: i18n.n(count) }, count)
  }

  /** The toast after an action: its translation (`….<name>.done`, or the key the handler chose) if there is one, else the server's message. */
  function actionMessage(slug: string, kind: 'actions' | 'objectActions', name: string, response: { message: string, params?: Record<string, string | number>, key?: string }): string {
    const key = `${base(slug)}.${kind}.${name}.${response.key ?? 'done'}`
    if (!i18n.te(key)) return response.message
    const params = response.params ?? {}
    return typeof params['count'] === 'number' ? i18n.t(key, { ...params, count: i18n.n(params['count']) }, params['count']) : i18n.t(key, params)
  }

  return {
    actionMessage,
    adminI18nKey,
    modelLabel,
    modelLabelPlural,
    fieldLabel,
    groupLabel,
    localizeMeta,
    localizeIndex,
    localizeCards,
    modelParams,
    countOf,
  }
}
