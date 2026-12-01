# KNIT_E1303: Unknown field in a filter or ordering

A `where` object or an ordering passed to the model service names a field the table doesn't have.

## What you see

```text
[knit:models] Unknown field "in_stock" in filter for product. Fields: id, name, slug, price, inStock, createdAt.
[knit:models] Unknown field "created_at" in ordering for product. Fields: id, name, slug, price, inStock, createdAt (prefix with - for descending).
```

## Why

`useModel(table)` turns `where: { field: value }` and `orderBy: ['-field']` into SQL by looking each key up in the table's columns. Keys are the JavaScript property names from `schema.ts` (`inStock`), not the SQL column names (`in_stock`). A key that isn't a column would otherwise be dropped and silently return the wrong rows, so Knit throws instead and lists the fields it knows.

Common causes: the SQL name instead of the property name, a typo, a field that was renamed in the schema, an `ordering` in `defineModelMeta()` that wasn't updated, or `where` built from request input (such as query parameters) whose keys you don't control.

## How to fix it

Use a property name from the list:

```ts [layers/shop/server/api/products.get.ts]
const products = useModel(tables.product)
return products.find({ where: { inStock: true }, orderBy: ['-createdAt'] })
```

For request input, pick the fields you allow instead of passing the object through:

```ts [layers/shop/server/api/products.get.ts]
const query = getQuery(event)
const where = query.category ? { categoryId: Number(query.category) } : {}
return useModel(tables.product).find({ where })
```

For anything beyond equality, pass a Drizzle condition: `where: t => ilike(t.name, '%mug%')`.

## See also

- [Models & data: Model service](../models.md#model-service)
- [All error codes](index.md)
