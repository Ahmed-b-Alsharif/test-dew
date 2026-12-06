import { access, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const ROOT = 'https://dewskincaree.com/';
const INVENTORY_URL = 'https://dew-orders-api.aalshari.workers.dev/api/inventory';
const sourcePath = fileURLToPath(new URL('../products.json', import.meta.url));
const outputPath = fileURLToPath(new URL('../meta-product-feed.xml', import.meta.url));

const xmlEscape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'
}[ch]));
const cleanText = value => String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const absoluteUrl = value => {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  try {
    const url = new URL(raw, ROOT);
    if (!['https:', 'http:'].includes(url.protocol) || url.href === ROOT) return '';
    return url.href;
  } catch { return ''; }
};
const money = value => `${Number(value).toFixed(2)} EGP`;
// Keep this identical to the handle resolver in product.js.
const productHandle = product => String(product.shopifyHandle || String(product.name || '')
  .toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
const validGtin = value => {
  const digits = String(value ?? '').trim().replace(/^'+/, '').replace(/\s+/g, '');
  if (!/^\d+$/.test(digits) || ![8, 12, 13, 14].includes(digits.length)) return '';
  let sum = 0, weight = 3;
  for (let i = digits.length - 2; i >= 0; i--) {
    sum += Number(digits[i]) * weight;
    weight = weight === 3 ? 1 : 3;
  }
  return (10 - (sum % 10)) % 10 === Number(digits.at(-1)) ? digits : '';
};

function catalogAttributes(product, variant = null) {
  const name = cleanText(product.name).toLowerCase();
  const description = cleanText(product.description);
  const haystack = `${name} ${description}`.toLowerCase();

  // Google taxonomy IDs verified against Google's published taxonomy.
  let googleCategory = '567'; // Skin Care
  let productType = 'Beauty > Skin Care';
  if (/pouch set/.test(haystack)) {
    googleCategory = '6069'; // Cosmetic Sets
    productType = 'Beauty > Gift Sets';
  } else if (/pouch|cosmetic bag|beauty bag/.test(haystack)) {
    googleCategory = '108'; // Cosmetic & Toiletry Bags
    productType = 'Accessories > Beauty Pouches';
  } else if (/hair kit/.test(haystack)) {
    googleCategory = '543617'; // Shampoo & Conditioner Sets
    productType = 'Beauty > Hair Care > Shampoo & Conditioner Set';
  } else if (/conditioner/.test(name)) {
    googleCategory = '543616'; // Conditioners
    productType = 'Beauty > Hair Care > Conditioner';
  } else if (/shampoo/.test(name)) {
    googleCategory = '543615'; // Shampoo
    productType = 'Beauty > Hair Care > Shampoo';
  } else if (/shower gel|body wash/.test(haystack)) {
    googleCategory = '2747'; // Body Wash
    productType = 'Beauty > Body Care > Shower Gel';
  } else if (/deodorant|roll-on/.test(haystack)) {
    googleCategory = '543598'; // Deodorant
    productType = 'Beauty > Body Care > Deodorant';
  } else if (/lip gloss|dew gloss|gloss set/.test(haystack)) {
    googleCategory = '2858'; // Lip Gloss
    productType = 'Beauty > Makeup > Lip Gloss';
  } else if (/cheeks and lips tint|lip tint/.test(haystack)) {
    googleCategory = '6306'; // Lip & Cheek Stains
    productType = 'Beauty > Makeup > Lip & Cheek Tint';
  } else if (/lip\\s*balm/.test(haystack)) {
    googleCategory = '543573'; // Lip Balms
    productType = 'Beauty > Lip Care > Lip Balm';
  } else if (/lip scrub/.test(haystack)) {
    googleCategory = '482'; // Lip Balms & Treatments
    productType = 'Beauty > Lip Care > Lip Scrub';
  } else if (/foot cream/.test(haystack)) {
    googleCategory = '515'; // Foot Care
    productType = 'Beauty > Body Care > Foot Care';
  } else if (/sunblock|sunscreen/.test(haystack)) {
    googleCategory = '2844'; // Sunscreen
    productType = 'Beauty > Skin Care > Sun Protection';
  } else if (/micellar water|makeup remover/.test(haystack)) {
    googleCategory = '6034'; // Makeup Removers
    productType = 'Beauty > Skin Care > Makeup Remover';
  } else if (/body butter|moisturizer/.test(haystack)) {
    googleCategory = '2592'; // Lotion & Moisturizer
    productType = 'Beauty > Skin Care > Moisturizer';
  }

  const variantOptions = Object.values(variant?.options || {}).map(cleanText).join(' ');
  const optionText = (product.options || []).map(option =>
    [option.name, ...(Array.isArray(option.values) ? option.values : [])].map(cleanText).join(' ')
  ).join(' ');
  const sizeSource = `${variantOptions} ${optionText} ${description} ${name}`;

  const volumeMatch = sizeSource.match(/\b(\d+(?:\.\d+)?)\s*(ml|mL|l|g|kg)\b/i);
  const dimensionMatch = sizeSource.match(/\b(\d+(?:\.\d+)?)\s*(?:x|×)\s*(\d+(?:\.\d+)?)\s*(?:x|×)\s*(\d+(?:\.\d+)?)\s*cm\b/i);
  const isBundleOrPouch = /pouch|set/.test(name);
  const volume = volumeMatch && !isBundleOrPouch ? `${volumeMatch[1]} ${volumeMatch[2].toLowerCase()}` : '';
  const dimensions = dimensionMatch ? `${dimensionMatch[1]} x ${dimensionMatch[2]} x ${dimensionMatch[3]} cm` : '';
  return { googleCategory, productType, volume, dimensions };
}

const store = JSON.parse(await readFile(sourcePath, 'utf8'));
const products = Array.isArray(store.products) ? store.products : [];
if (!products.length) throw new Error('products.json contains no products.');

// The storefront resolves product pages by their canonical handle, not product.html?id=.
// Fail the feed build if visible products would generate missing or ambiguous URLs.
const seenHandles = new Map();
for (const product of products) {
  if (product.visible === false || !product.id || !cleanText(product.name)) continue;
  const handle = productHandle(product);
  if (!/^[a-z0-9-]+$/.test(handle)) {
    throw new Error(`Product ${product.id} has an invalid product URL handle: "${handle}".`);
  }
  if (seenHandles.has(handle) && seenHandles.get(handle) !== String(product.id)) {
    throw new Error(`Duplicate product URL handle "${handle}" for products ${seenHandles.get(handle)} and ${product.id}.`);
  }
  try {
    await access(new URL(`../${handle}/index.html`, import.meta.url));
  } catch {
    throw new Error(`Product ${product.id} points to missing storefront page: /${handle}/`);
  }
  seenHandles.set(handle, String(product.id));
}

let liveInventory = null;
try {
  const response = await fetch(INVENTORY_URL, { signal: AbortSignal.timeout(8000) });
  if (response.ok) {
    const payload = await response.json();
    if (payload?.ok && Array.isArray(payload.items)) {
      liveInventory = new Map(payload.items.map(item => [
        `${String(item.productId)}::${String(item.variantId || '')}`,
        Math.max(0, Number(item.stock) || 0)
      ]));
    }
  }
} catch (error) {
  console.warn('Live inventory unavailable; using stock saved in products.json:', error.message);
}

const entries = [];
let variantEntries = 0;
let rejectedBarcodes = 0;

function addEntry(product, variant = null, useGroup = false) {
  const basePrice = Number(variant?.price ?? product.price);
  if (!Number.isFinite(basePrice) || basePrice <= 0) return;
  const salePrice = Number(variant?.salePrice ?? product.salePrice);
  const hasSale = Number.isFinite(salePrice) && salePrice > 0 && salePrice < basePrice;
  const images = (Array.isArray(product.images) ? product.images : []).map(absoluteUrl).filter(Boolean);
  // Empty variant.image must not resolve to the homepage through new URL('', ROOT).
  const variantImage = variant?.image ? absoluteUrl(variant.image) : '';
  const primaryImage = variantImage || images[0];
  if (!primaryImage) return;

  const variantId = variant?.id ? String(variant.id) : '';
  const key = `${String(product.id)}::${variantId}`;
  const stock = liveInventory?.has(key)
    ? liveInventory.get(key)
    : Math.max(0, Number(variant?.stock ?? product.stock) || 0);
  const optionLabel = variant?.options
    ? Object.values(variant.options).map(cleanText).filter(Boolean).join(' / ')
    : '';
  const displayName = cleanText(product.name).toLowerCase() === 'dew hair kit' ? 'Dew Hair Kit' : cleanText(product.name);
  const title = displayName + (optionLabel ? ` - ${optionLabel}` : '');
  const productUrl = new URL(`${encodeURIComponent(productHandle(product))}/`, ROOT);
  if (variantId) productUrl.searchParams.set('variant', variantId);
  const description = (cleanText(product.description) ||
    `Discover ${cleanText(product.name)} from Dew Skincare, made in Egypt.`).slice(0, 5000);

  // Only accept standard GTIN lengths with a valid check digit. Never send malformed identifiers.
  const barcodeCandidate = variantId ? variant?.barcode : product.barcode;
  const barcode = validGtin(barcodeCandidate);
  if (barcodeCandidate && !barcode) rejectedBarcodes++;

  const attributes = catalogAttributes(product, variant);
  const fields = [
    ['id', variantId && useGroup ? `${product.id}_${variantId}` : product.id],
    // Keep a stable parent ID on every item; all variants of one product share it.
    ['item_group_id', `${product.id}_group`],
    ['title', title.slice(0, 150)],
    ['description', description],
    ['link', productUrl.href],
    ['image_link', primaryImage],
    ['availability', stock > 0 ? 'in stock' : 'out of stock'],
    ['condition', 'new'],
    ['price', money(basePrice)],
    ...(hasSale ? [['sale_price', money(salePrice)]] : []),
    ['brand', 'Dew Skincare'],
    ['google_product_category', attributes.googleCategory],
    ['product_type', attributes.productType],
    ...(attributes.volume ? [['volume', attributes.volume]] : []),
    ...(attributes.volume ? [['size', attributes.volume]] : []),
    ...(attributes.dimensions ? [['size', attributes.dimensions]] : []),
    ['identifier_exists', barcode ? 'yes' : 'no'],
    ...(barcode ? [['gtin', barcode]] : []),
    ...(cleanText(product.tags) ? [['custom_label_0', cleanText(product.tags).slice(0, 100)]] : [])
  ];
  const itemXml = fields.map(([field, value]) =>
    `    <g:${field}>${xmlEscape(value)}</g:${field}>`
  );
  for (const image of images.filter(image => image !== primaryImage).slice(0, 10)) {
    itemXml.push(`    <g:additional_image_link>${xmlEscape(image)}</g:additional_image_link>`);
  }
  entries.push(`  <item>\n${itemXml.join('\n')}\n  </item>`);
}

for (const product of products) {
  if (product.visible === false || !product.id || !cleanText(product.name)) continue;
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const options = (product.options || []).filter(option =>
    option.name && Array.isArray(option.values) && option.values.length
  );
  const validVariants = variants.filter(variant =>
    options.every(option => option.values.includes(String(variant.options?.[option.name] ?? '')))
  );

  if (validVariants.length > 1) {
    for (const variant of validVariants) addEntry(product, variant, true);
    variantEntries += validVariants.length;
  } else if (validVariants.length === 1) {
    addEntry(product, validVariants[0], false);
  } else {
    addEntry(product);
  }
}

if (!entries.length) throw new Error('No eligible visible products with prices and images were found.');
const feed = `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
<channel>
  <title>DEW Skincare Product Catalog</title>
  <link>${ROOT}</link>
  <description>Products from the official DEW Skincare Egypt online store.</description>
${entries.join('\n')}
</channel>
</rss>
`;
await writeFile(outputPath, feed, 'utf8');
console.log(`Generated Meta product feed: ${entries.length} items, including ${variantEntries} variant listings. Live inventory: ${liveInventory ? 'yes' : 'fallback to products.json'}. Rejected invalid barcodes: ${rejectedBarcodes}.`);
