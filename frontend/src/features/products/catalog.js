export const searchText = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();

export function availableVariants(item) {
  return (item.variants || []).filter(variant => variant.active);
}

export function firstVariant(item) {
  const variants = availableVariants(item);
  return variants.find(variant => variant.id === item.variantId) || variants[0]
    || { ...item, id: item.variantId ?? item.id, ...(item.variants?.length ? { active: false, stock: 0 } : {}) };
}

export function catalogProducts(products, { category = 'Tất cả', keyword = '', sort = 'recommended', inStock = false } = {}) {
  const query = searchText(keyword);
  const result = products.filter(item => item.active && (category === 'Tất cả' || item.category === category)
    && searchText(`${item.name} ${item.brand} ${item.sku} ${item.variants?.map(v => v.sku).join(' ') || ''}`).includes(query)
    && (!inStock || availableVariants(item).some(v => v.stock > 0) || (!item.variants?.length && item.stock > 0)));
  if (sort === 'price-low') result.sort((a, b) => firstVariant(a).price - firstVariant(b).price);
  if (sort === 'price-high') result.sort((a, b) => firstVariant(b).price - firstVariant(a).price);
  if (sort === 'name') result.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  return result;
}

export function productImages(item, variant) {
  const hasOwnImage = variant?.imageUrl && variant.imageUrl !== item.imageUrl;
  // Never show a different colour/model from another variant as the selected item.
  return [...new Set([variant?.imageUrl || item.imageUrl, ...(!hasOwnImage ? item.images || [] : [])].filter(Boolean))];
}
