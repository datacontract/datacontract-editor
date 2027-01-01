export function filterNavigationItems(items, hiddenProperties, schemaHasContext) {
    return items.filter((item) =>
        (item.id !== 'context' || schemaHasContext) &&
        (!item.yamlProperty || !hiddenProperties.includes(item.yamlProperty))
    );
}
