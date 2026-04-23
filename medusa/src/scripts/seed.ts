import {
  createApiKeysWorkflow,
  createCollectionsWorkflow,
  createProductCategoriesWorkflow,
  createProductsWorkflow,
  createProductTypesWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createShippingOptionsWorkflow,
  createShippingProfilesWorkflow,
  createStockLocationsWorkflow,
  createTaxRegionsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateStoresWorkflow,
  uploadFilesWorkflow,
} from '@medusajs/medusa/core-flows';
import {
  ExecArgs,
  IFulfillmentModuleService,
  ISalesChannelModuleService,
  IStoreModuleService,
} from '@medusajs/framework/types';
import {
  ContainerRegistrationKeys,
  Modules,
  ProductStatus,
} from '@medusajs/framework/utils';
import type FashionModuleService from '../modules/fashion/service';
import type { MaterialModelType } from '../modules/fashion/models/material';

async function getImageUrlContent(url: string) {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Failed to fetch image "${url}": ${response.statusText}`);
  }

  const arrayBuffer = await response.arrayBuffer();

  return Buffer.from(arrayBuffer).toString('base64');
}

const placeholder = (text: string, bg = 'e8d5c4', fg = '333333') =>
  `https://placehold.co/900x900/${bg}/${fg}/png?text=${encodeURIComponent(text)}`;

export default async function seedDemoData({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  const remoteLink = container.resolve(ContainerRegistrationKeys.LINK);
  const fulfillmentModuleService: IFulfillmentModuleService = container.resolve(
    Modules.FULFILLMENT,
  );
  const salesChannelModuleService: ISalesChannelModuleService =
    container.resolve(Modules.SALES_CHANNEL);
  const storeModuleService: IStoreModuleService = container.resolve(
    Modules.STORE,
  );
  const fashionModuleService: FashionModuleService = container.resolve(
    'fashionModuleService',
  );

  const countries = ['in'];

  logger.info('Seeding store data...');
  const [store] = await storeModuleService.listStores();
  let defaultSalesChannel = await salesChannelModuleService.listSalesChannels({
    name: 'Default Sales Channel',
  });

  if (!defaultSalesChannel.length) {
    const { result: salesChannelResult } = await createSalesChannelsWorkflow(
      container,
    ).run({
      input: {
        salesChannelsData: [
          {
            name: 'Default Sales Channel',
          },
        ],
      },
    });
    defaultSalesChannel = salesChannelResult;
  }

  logger.info('Seeding region data...');
  const { result: regionResult } = await createRegionsWorkflow(container).run({
    input: {
      regions: [
        {
          name: 'India',
          currency_code: 'inr',
          countries,
          payment_providers: ['pp_system_default'],
        },
      ],
    },
  });
  const region = regionResult[0];
  logger.info('Finished seeding regions.');

  await updateStoresWorkflow(container).run({
    input: {
      selector: { id: store.id },
      update: {
        supported_currencies: [
          {
            currency_code: 'inr',
            is_default: true,
          },
        ],
        default_sales_channel_id: defaultSalesChannel[0].id,
        default_region_id: region.id,
      },
    },
  });

  logger.info('Seeding tax regions...');
  await createTaxRegionsWorkflow(container).run({
    input: countries.map((country_code) => ({
      country_code,
    })),
  });
  logger.info('Finished seeding tax regions.');

  logger.info('Seeding stock location data...');
  const { result: stockLocationResult } = await createStockLocationsWorkflow(
    container,
  ).run({
    input: {
      locations: [
        {
          name: 'Mumbai Warehouse',
          address: {
            city: 'Mumbai',
            country_code: 'IN',
            address_1: 'Andheri East, Mumbai',
            postal_code: '400093',
          },
        },
      ],
    },
  });
  const stockLocation = stockLocationResult[0];

  await remoteLink.create({
    [Modules.STOCK_LOCATION]: {
      stock_location_id: stockLocation.id,
    },
    [Modules.FULFILLMENT]: {
      fulfillment_provider_id: 'manual_manual',
    },
  });

  logger.info('Seeding fulfillment data...');
  const { result: shippingProfileResult } =
    await createShippingProfilesWorkflow(container).run({
      input: {
        data: [
          {
            name: 'Default',
            type: 'default',
          },
        ],
      },
    });
  const shippingProfile = shippingProfileResult[0];

  const fulfillmentSet = await fulfillmentModuleService.createFulfillmentSets({
    name: 'India delivery',
    type: 'shipping',
    service_zones: [
      {
        name: 'India',
        geo_zones: [
          {
            country_code: 'in',
            type: 'country',
          },
        ],
      },
    ],
  });

  await remoteLink.create({
    [Modules.STOCK_LOCATION]: {
      stock_location_id: stockLocation.id,
    },
    [Modules.FULFILLMENT]: {
      fulfillment_set_id: fulfillmentSet.id,
    },
  });

  await createShippingOptionsWorkflow(container).run({
    input: [
      {
        name: 'Standard Shipping',
        price_type: 'flat',
        provider_id: 'manual_manual',
        service_zone_id: fulfillmentSet.service_zones[0].id,
        shipping_profile_id: shippingProfile.id,
        type: {
          label: 'Standard',
          description: 'Delivery in 4-6 business days across India.',
          code: 'standard',
        },
        prices: [
          {
            currency_code: 'inr',
            amount: 99,
          },
          {
            region_id: region.id,
            amount: 99,
          },
        ],
        rules: [
          {
            attribute: 'enabled_in_store',
            value: '"true"',
            operator: 'eq',
          },
          {
            attribute: 'is_return',
            value: 'false',
            operator: 'eq',
          },
        ],
      },
      {
        name: 'Express Shipping',
        price_type: 'flat',
        provider_id: 'manual_manual',
        service_zone_id: fulfillmentSet.service_zones[0].id,
        shipping_profile_id: shippingProfile.id,
        type: {
          label: 'Express',
          description: 'Delivery in 1-2 business days in metro cities.',
          code: 'express',
        },
        prices: [
          {
            currency_code: 'inr',
            amount: 249,
          },
          {
            region_id: region.id,
            amount: 249,
          },
        ],
        rules: [
          {
            attribute: 'enabled_in_store',
            value: '"true"',
            operator: 'eq',
          },
          {
            attribute: 'is_return',
            value: 'false',
            operator: 'eq',
          },
        ],
      },
    ],
  });

  const pickupFulfillmentSet =
    await fulfillmentModuleService.createFulfillmentSets({
      name: 'Store pickup',
      type: 'pickup',
      service_zones: [
        {
          name: 'Store pickup',
          geo_zones: [
            {
              country_code: 'in',
              type: 'country',
            },
          ],
        },
      ],
    });

  await remoteLink.create({
    [Modules.STOCK_LOCATION]: {
      stock_location_id: stockLocation.id,
    },
    [Modules.FULFILLMENT]: {
      fulfillment_set_id: pickupFulfillmentSet.id,
    },
  });

  await createShippingOptionsWorkflow(container).run({
    input: [
      {
        name: 'Mumbai Store Pickup',
        price_type: 'flat',
        provider_id: 'manual_manual',
        service_zone_id: pickupFulfillmentSet.service_zones[0].id,
        shipping_profile_id: shippingProfile.id,
        type: {
          label: 'Mumbai Store Pickup',
          description: 'Free in-store pickup at our Mumbai flagship.',
          code: 'standard',
        },
        prices: [
          {
            currency_code: 'inr',
            amount: 0,
          },
          {
            region_id: region.id,
            amount: 0,
          },
        ],
        rules: [
          {
            attribute: 'enabled_in_store',
            value: '"true"',
            operator: 'eq',
          },
          {
            attribute: 'is_return',
            value: 'false',
            operator: 'eq',
          },
        ],
      },
    ],
  });

  logger.info('Finished seeding fulfillment data.');

  await linkSalesChannelsToStockLocationWorkflow(container).run({
    input: {
      id: stockLocation.id,
      add: [defaultSalesChannel[0].id],
    },
  });
  logger.info('Finished seeding stock location data.');

  logger.info('Seeding publishable API key data...');
  const { result: publishableApiKeyResult } = await createApiKeysWorkflow(
    container,
  ).run({
    input: {
      api_keys: [
        {
          title: 'Webshop',
          type: 'publishable',
          created_by: '',
        },
      ],
    },
  });
  const publishableApiKey = publishableApiKeyResult[0];

  await linkSalesChannelsToApiKeyWorkflow(container).run({
    input: {
      id: publishableApiKey.id,
      add: [defaultSalesChannel[0].id],
    },
  });
  logger.info('Finished seeding publishable API key data.');

  logger.info('Seeding product data...');

  const { result: categoryResult } = await createProductCategoriesWorkflow(
    container,
  ).run({
    input: {
      product_categories: [
        { name: 'Tops', is_active: true },
        { name: 'Dresses', is_active: true },
        { name: 'Bottoms', is_active: true },
        { name: 'Outerwear', is_active: true },
      ],
    },
  });

  const [
    dressesTypeImage,
    topsTypeImage,
    bottomsTypeImage,
    outerwearTypeImage,
  ] = await uploadFilesWorkflow(container)
    .run({
      input: {
        files: [
          {
            access: 'public',
            filename: 'type-dresses.png',
            mimeType: 'image/png',
            content: await getImageUrlContent(placeholder('Dresses', 'f3d9d4')),
          },
          {
            access: 'public',
            filename: 'type-tops.png',
            mimeType: 'image/png',
            content: await getImageUrlContent(placeholder('Tops', 'dde7f2')),
          },
          {
            access: 'public',
            filename: 'type-bottoms.png',
            mimeType: 'image/png',
            content: await getImageUrlContent(placeholder('Bottoms', 'e4dff2')),
          },
          {
            access: 'public',
            filename: 'type-outerwear.png',
            mimeType: 'image/png',
            content: await getImageUrlContent(
              placeholder('Outerwear', 'd8e4d4'),
            ),
          },
        ],
      },
    })
    .then((res) => res.result);

  const { result: productTypes } = await createProductTypesWorkflow(
    container,
  ).run({
    input: {
      product_types: [
        {
          value: 'Dresses',
          metadata: { image: dressesTypeImage },
        },
        {
          value: 'Tops',
          metadata: { image: topsTypeImage },
        },
        {
          value: 'Bottoms',
          metadata: { image: bottomsTypeImage },
        },
        {
          value: 'Outerwear',
          metadata: { image: outerwearTypeImage },
        },
      ],
    },
  });

  const collectionImageSets = await Promise.all(
    [
      { slug: 'urban-chic', bg: '2b2b2b', fg: 'ffffff', label: 'Urban Chic' },
      {
        slug: 'office-elegance',
        bg: 'd6cbb3',
        fg: '2b2b2b',
        label: 'Office Elegance',
      },
      {
        slug: 'summer-breeze',
        bg: 'fdf1d4',
        fg: '3a3a3a',
        label: 'Summer Breeze',
      },
      {
        slug: 'evening-glamour',
        bg: '3b1f3a',
        fg: 'ffffff',
        label: 'Evening Glamour',
      },
    ].map(async ({ slug, bg, fg, label }) => {
      const files = await uploadFilesWorkflow(container)
        .run({
          input: {
            files: [
              {
                access: 'public',
                filename: `${slug}.png`,
                mimeType: 'image/png',
                content: await getImageUrlContent(placeholder(label, bg, fg)),
              },
              {
                access: 'public',
                filename: `${slug}-collection-page.png`,
                mimeType: 'image/png',
                content: await getImageUrlContent(
                  placeholder(`${label} — Collection`, bg, fg),
                ),
              },
              {
                access: 'public',
                filename: `${slug}-product-page.png`,
                mimeType: 'image/png',
                content: await getImageUrlContent(
                  placeholder(`${label} — Product`, bg, fg),
                ),
              },
              {
                access: 'public',
                filename: `${slug}-product-page-wide.png`,
                mimeType: 'image/png',
                content: await getImageUrlContent(
                  placeholder(`${label} — Wide`, bg, fg),
                ),
              },
              {
                access: 'public',
                filename: `${slug}-product-page-cta.png`,
                mimeType: 'image/png',
                content: await getImageUrlContent(
                  placeholder(`${label} — CTA`, bg, fg),
                ),
              },
            ],
          },
        })
        .then((res) => res.result);
      return { slug, files };
    }),
  );

  const imagesFor = (slug: string) =>
    collectionImageSets.find((c) => c.slug === slug)!.files;

  const { result: collections } = await createCollectionsWorkflow(
    container,
  ).run({
    input: {
      collections: [
        {
          title: 'Urban Chic',
          handle: 'urban-chic',
          metadata: {
            description:
              'Street-ready silhouettes for the bold, modern Indian woman',
            image: imagesFor('urban-chic')[0],
            collection_page_image: imagesFor('urban-chic')[1],
            collection_page_heading:
              'Urban Chic: Effortless edge, street-ready style',
            collection_page_content: `Bold cuts, statement denim, and monochrome staples designed for the city. Mix, match and layer for a look that moves with you.

Made for women who own every room they walk into.`,
            product_page_heading: 'Styled For The City',
            product_page_image: imagesFor('urban-chic')[2],
            product_page_wide_image: imagesFor('urban-chic')[3],
            product_page_cta_image: imagesFor('urban-chic')[4],
            product_page_cta_heading:
              'Tailored denim and clean lines — the foundation of everyday confidence.',
            product_page_cta_link: "See more from the 'Urban Chic' collection",
          },
        },
        {
          title: 'Office Elegance',
          handle: 'office-elegance',
          metadata: {
            description:
              'Polished workwear in breathable fabrics, built for the Indian workweek',
            image: imagesFor('office-elegance')[0],
            collection_page_image: imagesFor('office-elegance')[1],
            collection_page_heading:
              'Office Elegance: Boardroom-ready, all-day comfortable',
            collection_page_content: `Structured blouses, wide-leg trousers, and soft silk tops in calm, confident tones. Breathable fabrics that hold their shape from 9 AM to after-work drinks.

Dress for the job you deserve.`,
            product_page_heading: 'Workwear, Reimagined',
            product_page_image: imagesFor('office-elegance')[2],
            product_page_wide_image: imagesFor('office-elegance')[3],
            product_page_cta_image: imagesFor('office-elegance')[4],
            product_page_cta_heading:
              'Classic silhouettes in silk and linen — effortless polish, every day.',
            product_page_cta_link:
              "See more from the 'Office Elegance' collection",
          },
        },
        {
          title: 'Summer Breeze',
          handle: 'summer-breeze',
          metadata: {
            description:
              'Lightweight cottons and breezy dresses for the Indian summer',
            image: imagesFor('summer-breeze')[0],
            collection_page_image: imagesFor('summer-breeze')[1],
            collection_page_heading:
              'Summer Breeze: Light, airy, unapologetically playful',
            collection_page_content: `Floaty midis, cotton crop tops, and linen skirts that keep you cool from Mumbai to Manali. Pastel palettes, relaxed fits, and movement-first fabrics.

Made for long days and warm evenings.`,
            product_page_heading: 'Sunlit Silhouettes',
            product_page_image: imagesFor('summer-breeze')[2],
            product_page_wide_image: imagesFor('summer-breeze')[3],
            product_page_cta_image: imagesFor('summer-breeze')[4],
            product_page_cta_heading:
              'Breathable cotton and flowy cuts — summer comfort, elevated.',
            product_page_cta_link:
              "See more from the 'Summer Breeze' collection",
          },
        },
        {
          title: 'Evening Glamour',
          handle: 'evening-glamour',
          metadata: {
            description:
              'Statement party-wear for weddings, dinners, and late-night plans',
            image: imagesFor('evening-glamour')[0],
            collection_page_image: imagesFor('evening-glamour')[1],
            collection_page_heading:
              'Evening Glamour: Show up like you mean it',
            collection_page_content: `Rich colours, sleek cuts, and occasion-ready dresses designed to turn heads. From cocktail nights to sangeet after-parties — one dress, a dozen moments.

Glamour, without the fuss.`,
            product_page_heading: 'After Dark',
            product_page_image: imagesFor('evening-glamour')[2],
            product_page_wide_image: imagesFor('evening-glamour')[3],
            product_page_cta_image: imagesFor('evening-glamour')[4],
            product_page_cta_heading:
              'Silhouettes designed for flash photography and first impressions.',
            product_page_cta_link:
              "See more from the 'Evening Glamour' collection",
          },
        },
      ],
    },
  });

  const materials: MaterialModelType[] =
    await fashionModuleService.createMaterials([
      { name: 'Cotton' },
      { name: 'Denim' },
      { name: 'Silk' },
      { name: 'Linen' },
      { name: 'Polyester' },
    ]);

  const matId = (name: string) => materials.find((m) => m.name === name)!.id;

  await fashionModuleService.createColors([
    // Cotton
    { name: 'White', hex_code: '#F5F5F0', material_id: matId('Cotton') },
    { name: 'Blush Pink', hex_code: '#F2C6C2', material_id: matId('Cotton') },
    { name: 'Mustard', hex_code: '#D4A017', material_id: matId('Cotton') },
    // Denim
    { name: 'Indigo', hex_code: '#2C3E6B', material_id: matId('Denim') },
    { name: 'Black', hex_code: '#1B1B1B', material_id: matId('Denim') },
    { name: 'Light Wash', hex_code: '#A9BCD0', material_id: matId('Denim') },
    // Silk
    { name: 'Ivory', hex_code: '#F3EFE3', material_id: matId('Silk') },
    { name: 'Emerald', hex_code: '#2F6B4E', material_id: matId('Silk') },
    { name: 'Blush Pink', hex_code: '#E8B4B8', material_id: matId('Silk') },
    // Linen
    { name: 'Beige', hex_code: '#D8C9B0', material_id: matId('Linen') },
    { name: 'Sky Blue', hex_code: '#B5C9DC', material_id: matId('Linen') },
    { name: 'Olive', hex_code: '#7A8450', material_id: matId('Linen') },
    // Polyester
    { name: 'Wine', hex_code: '#6A1B2A', material_id: matId('Polyester') },
    { name: 'Black', hex_code: '#111111', material_id: matId('Polyester') },
    { name: 'Champagne', hex_code: '#E2C792', material_id: matId('Polyester') },
  ]);

  const catId = (name: string) =>
    categoryResult.find((c) => c.name === name)!.id;
  const colId = (handle: string) =>
    collections.find((c) => c.handle === handle)!.id;
  const typeId = (value: string) =>
    productTypes.find((t) => t.value === value)!.id;

  const productSeeds: Array<{
    title: string;
    handle: string;
    description: string;
    category: string;
    collectionHandle: string;
    typeValue: string;
    imagePalette: { bg: string; fg: string };
    options: { title: string; values: string[] }[];
    variants: {
      title: string;
      sku: string;
      options: Record<string, string>;
      price: number;
    }[];
  }> = [
    {
      title: 'Aurora Cotton Maxi Dress',
      handle: 'aurora-cotton-maxi-dress',
      description:
        'A breezy full-length maxi in soft cotton with a flattering cinched waist. Perfect for brunches, beach walks, and warm Indian summers.',
      category: 'Dresses',
      collectionHandle: 'summer-breeze',
      typeValue: 'Dresses',
      imagePalette: { bg: 'fdf1d4', fg: '3a3a3a' },
      options: [
        { title: 'Size', values: ['XS', 'S', 'M', 'L', 'XL'] },
        { title: 'Color', values: ['White', 'Mustard'] },
      ],
      variants: [
        {
          title: 'S / White',
          sku: 'AURORA-MAXI-S-WHITE',
          options: { Size: 'S', Color: 'White' },
          price: 2499,
        },
        {
          title: 'M / White',
          sku: 'AURORA-MAXI-M-WHITE',
          options: { Size: 'M', Color: 'White' },
          price: 2499,
        },
        {
          title: 'M / Mustard',
          sku: 'AURORA-MAXI-M-MUSTARD',
          options: { Size: 'M', Color: 'Mustard' },
          price: 2599,
        },
        {
          title: 'L / Mustard',
          sku: 'AURORA-MAXI-L-MUSTARD',
          options: { Size: 'L', Color: 'Mustard' },
          price: 2599,
        },
      ],
    },
    {
      title: 'Veda Classic Denim Jacket',
      handle: 'veda-classic-denim-jacket',
      description:
        'An all-season denim jacket with a slightly cropped fit. Layer it over dresses or pair with high-waist trousers for a street-ready look.',
      category: 'Outerwear',
      collectionHandle: 'urban-chic',
      typeValue: 'Outerwear',
      imagePalette: { bg: '2b2b2b', fg: 'ffffff' },
      options: [
        { title: 'Size', values: ['S', 'M', 'L', 'XL'] },
        { title: 'Color', values: ['Indigo', 'Black'] },
      ],
      variants: [
        {
          title: 'S / Indigo',
          sku: 'VEDA-DENIM-S-INDIGO',
          options: { Size: 'S', Color: 'Indigo' },
          price: 3299,
        },
        {
          title: 'M / Indigo',
          sku: 'VEDA-DENIM-M-INDIGO',
          options: { Size: 'M', Color: 'Indigo' },
          price: 3299,
        },
        {
          title: 'M / Black',
          sku: 'VEDA-DENIM-M-BLACK',
          options: { Size: 'M', Color: 'Black' },
          price: 3499,
        },
        {
          title: 'L / Black',
          sku: 'VEDA-DENIM-L-BLACK',
          options: { Size: 'L', Color: 'Black' },
          price: 3499,
        },
      ],
    },
    {
      title: 'Lumi Silk Blouse',
      handle: 'lumi-silk-blouse',
      description:
        'A button-down silk blouse with a soft drape and mother-of-pearl buttons. Pairs effortlessly with trousers or denim — from meetings to dinners.',
      category: 'Tops',
      collectionHandle: 'office-elegance',
      typeValue: 'Tops',
      imagePalette: { bg: 'd6cbb3', fg: '2b2b2b' },
      options: [
        { title: 'Size', values: ['XS', 'S', 'M', 'L'] },
        { title: 'Color', values: ['Ivory', 'Emerald'] },
      ],
      variants: [
        {
          title: 'S / Ivory',
          sku: 'LUMI-BLOUSE-S-IVORY',
          options: { Size: 'S', Color: 'Ivory' },
          price: 2199,
        },
        {
          title: 'M / Ivory',
          sku: 'LUMI-BLOUSE-M-IVORY',
          options: { Size: 'M', Color: 'Ivory' },
          price: 2199,
        },
        {
          title: 'S / Emerald',
          sku: 'LUMI-BLOUSE-S-EMERALD',
          options: { Size: 'S', Color: 'Emerald' },
          price: 2299,
        },
        {
          title: 'M / Emerald',
          sku: 'LUMI-BLOUSE-M-EMERALD',
          options: { Size: 'M', Color: 'Emerald' },
          price: 2299,
        },
      ],
    },
    {
      title: 'Jade High-Rise Skinny Jeans',
      handle: 'jade-high-rise-skinny-jeans',
      description:
        'A high-rise skinny jean with just the right amount of stretch. Hits at the ankle and sculpts beautifully — your new everyday denim.',
      category: 'Bottoms',
      collectionHandle: 'urban-chic',
      typeValue: 'Bottoms',
      imagePalette: { bg: '34495e', fg: 'ffffff' },
      options: [
        { title: 'Size', values: ['26', '28', '30', '32', '34'] },
        { title: 'Color', values: ['Indigo', 'Light Wash', 'Black'] },
      ],
      variants: [
        {
          title: '28 / Indigo',
          sku: 'JADE-JEANS-28-INDIGO',
          options: { Size: '28', Color: 'Indigo' },
          price: 1999,
        },
        {
          title: '30 / Indigo',
          sku: 'JADE-JEANS-30-INDIGO',
          options: { Size: '30', Color: 'Indigo' },
          price: 1999,
        },
        {
          title: '28 / Light Wash',
          sku: 'JADE-JEANS-28-LIGHTWASH',
          options: { Size: '28', Color: 'Light Wash' },
          price: 1999,
        },
        {
          title: '30 / Black',
          sku: 'JADE-JEANS-30-BLACK',
          options: { Size: '30', Color: 'Black' },
          price: 2099,
        },
      ],
    },
    {
      title: 'Bella Cocktail Dress',
      handle: 'bella-cocktail-dress',
      description:
        'A sleek knee-length cocktail dress with a flattering wrap silhouette. Goes from sangeet pre-parties to rooftop dinners with a single swap of shoes.',
      category: 'Dresses',
      collectionHandle: 'evening-glamour',
      typeValue: 'Dresses',
      imagePalette: { bg: '3b1f3a', fg: 'ffffff' },
      options: [
        { title: 'Size', values: ['XS', 'S', 'M', 'L'] },
        { title: 'Color', values: ['Wine', 'Black'] },
      ],
      variants: [
        {
          title: 'S / Wine',
          sku: 'BELLA-COCKTAIL-S-WINE',
          options: { Size: 'S', Color: 'Wine' },
          price: 3499,
        },
        {
          title: 'M / Wine',
          sku: 'BELLA-COCKTAIL-M-WINE',
          options: { Size: 'M', Color: 'Wine' },
          price: 3499,
        },
        {
          title: 'S / Black',
          sku: 'BELLA-COCKTAIL-S-BLACK',
          options: { Size: 'S', Color: 'Black' },
          price: 3499,
        },
        {
          title: 'M / Black',
          sku: 'BELLA-COCKTAIL-M-BLACK',
          options: { Size: 'M', Color: 'Black' },
          price: 3499,
        },
      ],
    },
    {
      title: 'Sona Wide-Leg Linen Trousers',
      handle: 'sona-wide-leg-linen-trousers',
      description:
        'Lightweight linen trousers with a flowy wide leg and elasticised waist. Airy, elegant, and perfect for Indian summers at the office or after.',
      category: 'Bottoms',
      collectionHandle: 'office-elegance',
      typeValue: 'Bottoms',
      imagePalette: { bg: 'e4dff2', fg: '2b2b2b' },
      options: [
        { title: 'Size', values: ['XS', 'S', 'M', 'L', 'XL'] },
        { title: 'Color', values: ['Beige', 'Olive', 'Sky Blue'] },
      ],
      variants: [
        {
          title: 'S / Beige',
          sku: 'SONA-LINEN-S-BEIGE',
          options: { Size: 'S', Color: 'Beige' },
          price: 1799,
        },
        {
          title: 'M / Beige',
          sku: 'SONA-LINEN-M-BEIGE',
          options: { Size: 'M', Color: 'Beige' },
          price: 1799,
        },
        {
          title: 'M / Olive',
          sku: 'SONA-LINEN-M-OLIVE',
          options: { Size: 'M', Color: 'Olive' },
          price: 1799,
        },
        {
          title: 'L / Sky Blue',
          sku: 'SONA-LINEN-L-SKYBLUE',
          options: { Size: 'L', Color: 'Sky Blue' },
          price: 1799,
        },
      ],
    },
    {
      title: 'Mia Cotton Crop Top',
      handle: 'mia-cotton-crop-top',
      description:
        'A fitted cotton crop top with short sleeves and a scoop neck. Pair it with high-waist jeans or flowy skirts for an easy summer look.',
      category: 'Tops',
      collectionHandle: 'summer-breeze',
      typeValue: 'Tops',
      imagePalette: { bg: 'f2c6c2', fg: '2b2b2b' },
      options: [
        { title: 'Size', values: ['XS', 'S', 'M', 'L'] },
        { title: 'Color', values: ['White', 'Blush Pink'] },
      ],
      variants: [
        {
          title: 'S / White',
          sku: 'MIA-CROP-S-WHITE',
          options: { Size: 'S', Color: 'White' },
          price: 999,
        },
        {
          title: 'M / White',
          sku: 'MIA-CROP-M-WHITE',
          options: { Size: 'M', Color: 'White' },
          price: 999,
        },
        {
          title: 'S / Blush Pink',
          sku: 'MIA-CROP-S-BLUSH',
          options: { Size: 'S', Color: 'Blush Pink' },
          price: 999,
        },
        {
          title: 'M / Blush Pink',
          sku: 'MIA-CROP-M-BLUSH',
          options: { Size: 'M', Color: 'Blush Pink' },
          price: 999,
        },
      ],
    },
    {
      title: 'Zara Midi Skirt',
      handle: 'zara-midi-skirt',
      description:
        'A flowy midi skirt in soft linen with a hidden side zip. Effortlessly moves from work meetings to weekend brunches.',
      category: 'Bottoms',
      collectionHandle: 'summer-breeze',
      typeValue: 'Bottoms',
      imagePalette: { bg: 'b5c9dc', fg: '2b2b2b' },
      options: [
        { title: 'Size', values: ['XS', 'S', 'M', 'L'] },
        { title: 'Color', values: ['Beige', 'Sky Blue'] },
      ],
      variants: [
        {
          title: 'S / Beige',
          sku: 'ZARA-MIDI-S-BEIGE',
          options: { Size: 'S', Color: 'Beige' },
          price: 1599,
        },
        {
          title: 'M / Beige',
          sku: 'ZARA-MIDI-M-BEIGE',
          options: { Size: 'M', Color: 'Beige' },
          price: 1599,
        },
        {
          title: 'S / Sky Blue',
          sku: 'ZARA-MIDI-S-SKYBLUE',
          options: { Size: 'S', Color: 'Sky Blue' },
          price: 1599,
        },
        {
          title: 'M / Sky Blue',
          sku: 'ZARA-MIDI-M-SKYBLUE',
          options: { Size: 'M', Color: 'Sky Blue' },
          price: 1599,
        },
      ],
    },
  ];

  for (const p of productSeeds) {
    const productImages = await uploadFilesWorkflow(container)
      .run({
        input: {
          files: [
            {
              access: 'public',
              filename: `${p.handle}.png`,
              mimeType: 'image/png',
              content: await getImageUrlContent(
                placeholder(p.title, p.imagePalette.bg, p.imagePalette.fg),
              ),
            },
            {
              access: 'public',
              filename: `${p.handle}-2.png`,
              mimeType: 'image/png',
              content: await getImageUrlContent(
                placeholder(
                  `${p.title} — Detail`,
                  p.imagePalette.bg,
                  p.imagePalette.fg,
                ),
              ),
            },
          ],
        },
      })
      .then((res) => res.result);

    await createProductsWorkflow(container).run({
      input: {
        products: [
          {
            title: p.title,
            handle: p.handle,
            description: p.description,
            category_ids: [catId(p.category)],
            collection_id: colId(p.collectionHandle),
            type_id: typeId(p.typeValue),
            status: ProductStatus.PUBLISHED,
            images: productImages,
            options: p.options,
            variants: p.variants.map((v) => ({
              title: v.title,
              sku: v.sku,
              options: v.options,
              manage_inventory: false,
              prices: [
                {
                  amount: v.price,
                  currency_code: 'inr',
                },
              ],
            })),
            sales_channels: [
              {
                id: defaultSalesChannel[0].id,
              },
            ],
          },
        ],
      },
    });
  }

  logger.info('Finished seeding product data.');
}
