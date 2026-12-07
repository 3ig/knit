# Components

Vue components available in every page without an import. For concepts and examples, read the [guide](../resources.md).

<!-- Generated from the source by scripts/reference. Do not edit: change the TSDoc comments and run `pnpm docs:reference`. -->

## <KnitFieldInput>

Generic form input for one field's metadata. Renders every
widget the admin infers (text, textarea, number, boolean, datetime, date, select, relation,
rawId, json, file), and a field's custom widget component (`field.component`). Relation options come from `choicesUrl`, any endpoint answering
`?q=`, `?ids=` and `?limit=` with `{ value, label }[]` (a resource's `_choices/<field>` or the
admin's `_choices`).

<KnitFieldInput v-model="state.postId" :field="field" :choices-url="field.choicesUrl" />

### Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `field` | `AdminFieldMeta` |  | The field's metadata (a `ResourceSchema` or admin field): its widget, label and constraints. |
| `choicesUrl?` | `string | undefined` |  | Options endpoint for `relation` / `rawId` fields; without it they are plain id inputs. |
| `disabled?` | `boolean | undefined` |  | Render the input disabled. |
| `placeholder?` | `string | undefined` |  | Placeholder for text-like inputs. |
| `labels?` | `Partial<KnitFieldInputLabels> | undefined` |  | UI strings to override; the defaults follow the active locale. `{label}` is replaced by the field label. |


[Source](https://github.com/3ig/knit/blob/main/packages/core/app/components/KnitFieldInput.vue#L1)

## <KnitFileInput>

File field input: uploads to `/api/_knit/files` (signed-in users) and v-models the
resulting `StoredFile` — exactly what a `fileColumn()` stores. While a file uploads it shows
the progress, speed and time left, with a cancel button; a file the server would refuse (too
large, a type that isn't allowed) is refused before it is sent. Stored images, audio and video
get a preview.

<KnitFileInput v-model="post.cover" accept="image/*" label="Cover image" />

### Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `modelValue?` | `StoredFile | null` | `null` | The stored file (`v-model`), or `null` when empty. |
| `accept?` | `string` | `'*'` | MIME types / extensions, e.g. `image/*,application/pdf`. |
| `label?` | `string` |  | Defaults to "Drop a file here or click to browse" in the active language. |
| `description?` | `string` |  | Help text under the drop zone. Defaults to the largest size the server accepts. |
| `disabled?` | `boolean` | `false` | Render the input disabled. |

### Events

| Event | Payload | Description |
| --- | --- | --- |
| `update:modelValue` | `[file: StoredFile | null]` | After an upload succeeds (the new `StoredFile`) or the file is removed (`null`). |
| `error` | `[message: string]` | An upload failed or was refused; `message` says why. |

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/components/KnitFileInput.vue#L1)

## <KnitLocaleSelect>

Language switcher. Switches without a reload and remembers
the choice in the `knit_locale` cookie. Lists every locale the app and its layers ship.

<KnitLocaleSelect size="sm" variant="ghost" />

### Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `size?` | `SelectMenuProps['size']` | `'sm'` | Nuxt UI select size. |
| `variant?` | `SelectMenuProps['variant']` | `'ghost'` | Nuxt UI select variant. |


[Source](https://github.com/3ig/knit/blob/main/packages/core/app/components/KnitLocaleSelect.vue#L1)

## <KnitModelForm>

Generated form for a public resource: loads `<prefix>/<resource>/_schema`, renders a
`<KnitFieldInput>` per field, POSTs (create) or PATCHes (`id` given), and maps the server's
422 `data.issues` onto the fields.

<KnitModelForm resource="comments" :initial="{ postId: post.id }" :fields="['body']"

### Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `resource` | `KnitResourceSlugInput` |  | Resource slug, e.g. `comments`: the project's slugs autocomplete, any string is accepted. |
| `id?` | `string | number` |  | Primary key of the row to edit; omit to create. |
| `initial?` | `FormRow` |  | Initial values; keys not shown as fields are still sent (hidden fields). |
| `fields?` | `string[]` |  | Fields to show, in order. Default: every writable field (plus readonly ones when editing with `showReadonly`). |
| `showReadonly?` | `boolean` | `false` | Show readonly fields (disabled) when editing. |
| `resetOnSave?` | `boolean` | `true` | Clear the form after a successful create. |
| `cancelable?` | `boolean` | `false` | Show a cancel button (emits `cancel`). |
| `placeholders?` | `Record<string, string>` |  | Per-field placeholders. |
| `hideLabels?` | `boolean` | `false` | Hide field labels (e.g. a one-field comment box). |
| `labels?` | `Partial<KnitModelFormLabels>` |  | UI strings to override (`create`, `save`, `cancel`, `loading`, `error`, `forbidden`); the defaults follow the active locale. |
| `inputLabels?` | `Partial<KnitFieldInputLabels>` |  | UI strings passed to every `<KnitFieldInput>`. |

### Events

| Event | Payload | Description |
| --- | --- | --- |
| `saved` | `[row: FormRow, created: boolean]` | After a successful save: the row the API returned, and whether it was created. |
| `error` | `[issues: ResourceValidationIssue[], message: string]` | A save failed: the validation issues (empty for non-422 errors) and a message. |
| `cancel` | `[]` | The cancel button was clicked (with `cancelable`). |

[Source](https://github.com/3ig/knit/blob/main/packages/core/app/components/KnitModelForm.vue#L1)

## See also

- [API reference](index.md)
