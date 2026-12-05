import heroRedVelvetMacroImg from '../assets/images/hero_red_velvet_macro_1794577732793.jpg';
import heroRedVelvetWholeImg from '../assets/images/hero_red_velvet_whole_1794577733061.jpg';

// Tiramisu Collection (9 — primary: rectangular transparent food container, hover: plated rectangular slice)
import classicTiramisuImg from '../assets/images/classic_tiramisu_box_1795008348432.jpg';
import hoverClassicTiramisuImg from '../assets/images/classic_tiramisu_macro_1795010870307.jpg';
import chocolateTiramisuImg from '../assets/images/chocolate_tiramisu_box_1795008349659.jpg';
import hoverChocolateTiramisuImg from '../assets/images/chocolate_tiramisu_macro_1795010871274.jpg';
import cheesecakeTiramisuImg from '../assets/images/cheesecake_tiramisu_box_1795008350703.jpg';
import hoverCheesecakeTiramisuImg from '../assets/images/cheesecake_tiramisu_macro_1795010872941.jpg';
import strawberryTiramisuImg from '../assets/images/strawberry_tiramisu_box_1795008352171.jpg';
import hoverStrawberryTiramisuImg from '../assets/images/strawberry_tiramisu_macro_1795010873385.jpg';
import pistachioTiramisuImg from '../assets/images/pistachio_tiramisu_box_1795008386805.jpg';
import hoverPistachioTiramisuImg from '../assets/images/pistachio_tiramisu_macro_1795010874550.jpg';
import biscoffTiramisuImg from '../assets/images/biscoff_tiramisu_box_1795008388106.jpg';
import hoverBiscoffTiramisuImg from '../assets/images/biscoff_tiramisu_macro_1795010874540.jpg';
import brownieCaramelTiramisuImg from '../assets/images/brownie_tiramisu_box_1795008356609.jpg';
import hoverBrownieCaramelTiramisuImg from '../assets/images/brownie_tiramisu_macro_1795010875890.jpg';
import passionFruitTiramisuImg from '../assets/images/passionfruit_tiramisu_box_1795008356830.jpg';
import hoverPassionFruitTiramisuImg from '../assets/images/passionfruit_tiramisu_macro_1795010877078.jpg';
import ubeTiramisuImg from '../assets/images/ube_tiramisu_box_1795008357827.jpg';
import hoverUbeTiramisuImg from '../assets/images/ube_tiramisu_macro_1795010877758.jpg';

// Cakes (4 — round cakes & wedge-shaped slices)
import operaCakeImg from '../assets/images/opera_cake_round_1795008358565.jpg';
import hoverOperaCakeImg from '../assets/images/opera_cake_wedge_1795008361208.jpg';
import chocolateCakeImg from '../assets/images/prod_chocolate_entremet_1794575020145.jpg';
import hoverChocolateCakeImg from '../assets/images/hover_chocolate_cake_1794840670969.jpg';
import cheesecakeImg from '../assets/images/prod_cheesecake_1794840671889.jpg';
import hoverCheesecakeImg from '../assets/images/hover_cheesecake_1794840671107.jpg';

// Pastries (5)
const plainCroissantImg = 'https://res.cloudinary.com/u24f984q/image/upload/f_auto,q_auto,w_800/prod_viennoiserie_croissant_1794575020932.jpg';
import hoverPlainCroissantImg from '../assets/images/hover_plain_croissant_1794840672645.jpg';
import chocolateCroissantsImg from '../assets/images/prod_chocolate_croissants_1794840673134.jpg';
import hoverChocolateCroissantsImg from '../assets/images/hover_chocolate_croissants_1794840673598.jpg';
import almondCroissantImg from '../assets/images/prod_almond_croissant_1794840674347.jpg';
import hoverAlmondCroissantImg from '../assets/images/hover_almond_croissant_1794840673773.jpg';
import cinnamonRollImg from '../assets/images/prod_cinnamon_roll_1794840674377.jpg';
import hoverCinnamonRollImg from '../assets/images/hover_cinnamon_roll_1794840675216.jpg';
import danishImg from '../assets/images/prod_danish_pastry_1794840675823.jpg';
import hoverDanishImg from '../assets/images/hover_danish_pastry_1794840675804.jpg';

// Ice Cream (5)
import chocolateGelatoImg from '../assets/images/prod_gelato_chocolate_1794583589620.jpg';
import hoverChocolateGelatoImg from '../assets/images/hover_chocolate_gelato_1794840676892.jpg';
import vanillaGelatoImg from '../assets/images/vanilla_gelato_only_1795010114375.jpg';
import hoverVanillaGelatoImg from '../assets/images/hover_vanilla_gelato_1794840676942.jpg';
import strawberryGelatoImg from '../assets/images/prod_gelato_strawberry_1794583588704.jpg';
import hoverStrawberryGelatoImg from '../assets/images/hover_strawberry_gelato_1794840677228.jpg';
import oreoGelatoImg from '../assets/images/prod_gelato_cookies_cream_1794583591159.jpg';
import hoverOreoGelatoImg from '../assets/images/hover_oreo_gelato_1794840677457.jpg';
import pistachioGelatoImg from '../assets/images/prod_gelato_pistachio_1794583588911.jpg';
import hoverPistachioGelatoImg from '../assets/images/hover_pistachio_gelato_1794840678794.jpg';

// Cookies & Ladyfingers (3 — simple smooth round cookies)
import regularCookiesImg from '../assets/images/regular_cookies_round_1795008361354.jpg';
import hoverRegularCookiesImg from '../assets/images/regular_cookies_closeup_1795008361173.jpg';
import coffeeCookiesImg from '../assets/images/coffee_cookies_round_1795008363319.jpg';
import hoverCoffeeCookiesImg from '../assets/images/coffee_cookies_closeup_1795008363486.jpg';
const ladyfingersToGoImg = 'https://res.cloudinary.com/u24f984q/image/upload/f_auto,q_auto,w_800/prod_ladyfingers_togo_1794840680728.jpg';
import hoverLadyfingersToGoImg from '../assets/images/hover_ladyfingers_togo_1794840681191.jpg';

import storyAtelierImg from '../assets/images/story_patisserie_atelier_1794575023567.jpg';

import type { Category, Product } from '../types/patisserie';

export interface HeroSlideConfig {
  id: string;
  titleLines: [string, string];
  ariaLabel: string;
  productSlug: string;
  leftImage: string;
  leftAlt: string;
  rightImage: string;
  rightAlt: string;
}

export const HERO_CAMPAIGN_SLIDES: HeroSlideConfig[] = [
  {
    id: 'classic-tiramisu',
    titleLines: ['Classic', 'Tiramisu'],
    ariaLabel: 'Classic Tiramisu',
    productSlug: 'classic-tiramisu',
    leftImage: hoverClassicTiramisuImg,
    leftAlt:
      'Close-up of a plated rectangular slice of Lusso Pastry Classic Tiramisu showing mascarpone layers and espresso-soaked Savoiardi',
    rightImage: classicTiramisuImg,
    rightAlt:
      'Lusso Pastry Classic Tiramisu presented in a rectangular transparent container dusted evenly with dark cocoa',
  },
  {
    id: 'red-velvet-cake',
    titleLines: ['Red Velvet', 'Cake'],
    ariaLabel: 'Red Velvet Cake',
    productSlug: 'red-velvet',
    leftImage: heroRedVelvetMacroImg,
    leftAlt:
      'Macro close-up of Lusso Pastry Red Velvet Cake showing crimson sponge layers and cream frosting',
    rightImage: heroRedVelvetWholeImg,
    rightAlt:
      'Complete Lusso Pastry Red Velvet Cake presented on a warm stone pedestal',
  },
  {
    id: 'pistachio-tiramisu',
    titleLines: ['Pistachio', 'Tiramisu'],
    ariaLabel: 'Pistachio Tiramisu',
    productSlug: 'pistachio-tiramisu',
    leftImage: hoverPistachioTiramisuImg,
    leftAlt:
      'Close-up of a plated rectangular slice of Lusso Pastry Pistachio Tiramisu showing pistachio mascarpone cream and sponge layers',
    rightImage: pistachioTiramisuImg,
    rightAlt:
      'Lusso Pastry Pistachio Tiramisu in a rectangular transparent container topped with crushed roasted pistachios and white chocolate',
  },
];

export const EDITORIAL_ASSETS = {
  heroTiramisu: classicTiramisuImg,
  heroRedVelvetMacro: heroRedVelvetMacroImg,
  heroRedVelvetWhole: heroRedVelvetWholeImg,
  storyAtelier: storyAtelierImg,
} as const;

export const CATEGORY_IMAGE_MAP: Record<string, string> = {
  tiramisu: classicTiramisuImg,
  'tiramisu-and-desserts': classicTiramisuImg,
  cakes: chocolateCakeImg,
  pastries: plainCroissantImg,
  'ice-cream': vanillaGelatoImg,
  'cookies-and-ladyfingers': regularCookiesImg,
};

export const PRODUCT_IMAGE_MAP: Record<string, string> = {
  // Tiramisu (9)
  'classic-tiramisu': classicTiramisuImg,
  'signature-espresso-tiramisu': classicTiramisuImg,
  'chocolate-tiramisu': chocolateTiramisuImg,
  'cheesecake-tiramisu': cheesecakeTiramisuImg,
  'strawberry-tiramisu': strawberryTiramisuImg,
  'pistachio-tiramisu': pistachioTiramisuImg,
  'pistachio-mascarpone-verre': pistachioTiramisuImg,
  'biscoff-tiramisu': biscoffTiramisuImg,
  'lotus-biscoff-tiramisu': biscoffTiramisuImg,
  'brownie-caramel-tiramisu': brownieCaramelTiramisuImg,
  'caramel-tiramisu': brownieCaramelTiramisuImg,
  'passion-fruit-tiramisu': passionFruitTiramisuImg,
  'ube-tiramisu': ubeTiramisuImg,

  // Cakes (4)
  'opera-cake': operaCakeImg,
  'chocolate-cake': chocolateCakeImg,
  cheesecake: cheesecakeImg,
  'red-velvet': heroRedVelvetWholeImg,
  'red-velvet-tiramisu': heroRedVelvetWholeImg,

  // Pastries (5)
  'plain-croissant': plainCroissantImg,
  'chocolate-croissants': chocolateCroissantsImg,
  'almond-croissant': almondCroissantImg,
  'cinnamon-roll': cinnamonRollImg,
  danish: danishImg,

  // Ice Cream (5)
  'chocolate-gelato': chocolateGelatoImg,
  'vanilla-gelato': vanillaGelatoImg,
  'vanilla-bean-and-cacao-gelato': vanillaGelatoImg,
  'strawberry-gelato': strawberryGelatoImg,
  'oreo-gelato': oreoGelatoImg,
  'cookies-and-cream-gelato': oreoGelatoImg,
  'pistachios-gelato': pistachioGelatoImg,
  'pistachio-gelato': pistachioGelatoImg,

  // Cookies & Ladyfingers (3)
  'regular-cookies': regularCookiesImg,
  'coffee-cookies': coffeeCookiesImg,
  'ladyfingers-to-go': ladyfingersToGoImg,
};

export const PRODUCT_HOVER_IMAGE_MAP: Record<string, string> = {
  // Tiramisu (9)
  'classic-tiramisu': hoverClassicTiramisuImg,
  'signature-espresso-tiramisu': hoverClassicTiramisuImg,
  'chocolate-tiramisu': hoverChocolateTiramisuImg,
  'cheesecake-tiramisu': hoverCheesecakeTiramisuImg,
  'strawberry-tiramisu': hoverStrawberryTiramisuImg,
  'pistachio-tiramisu': hoverPistachioTiramisuImg,
  'pistachio-mascarpone-verre': hoverPistachioTiramisuImg,
  'biscoff-tiramisu': hoverBiscoffTiramisuImg,
  'lotus-biscoff-tiramisu': hoverBiscoffTiramisuImg,
  'brownie-caramel-tiramisu': hoverBrownieCaramelTiramisuImg,
  'caramel-tiramisu': hoverBrownieCaramelTiramisuImg,
  'passion-fruit-tiramisu': hoverPassionFruitTiramisuImg,
  'ube-tiramisu': hoverUbeTiramisuImg,

  // Cakes (4)
  'opera-cake': hoverOperaCakeImg,
  'chocolate-cake': hoverChocolateCakeImg,
  cheesecake: hoverCheesecakeImg,
  'red-velvet': heroRedVelvetMacroImg,
  'red-velvet-tiramisu': heroRedVelvetMacroImg,

  // Pastries (5)
  'plain-croissant': hoverPlainCroissantImg,
  'chocolate-croissants': hoverChocolateCroissantsImg,
  'almond-croissant': hoverAlmondCroissantImg,
  'cinnamon-roll': hoverCinnamonRollImg,
  danish: hoverDanishImg,

  // Ice Cream (5)
  'chocolate-gelato': hoverChocolateGelatoImg,
  'vanilla-gelato': hoverVanillaGelatoImg,
  'vanilla-bean-and-cacao-gelato': hoverVanillaGelatoImg,
  'strawberry-gelato': hoverStrawberryGelatoImg,
  'oreo-gelato': hoverOreoGelatoImg,
  'cookies-and-cream-gelato': hoverOreoGelatoImg,
  'pistachios-gelato': hoverPistachioGelatoImg,
  'pistachio-gelato': hoverPistachioGelatoImg,

  // Cookies & Ladyfingers (3)
  'regular-cookies': hoverRegularCookiesImg,
  'coffee-cookies': hoverCoffeeCookiesImg,
  'ladyfingers-to-go': hoverLadyfingersToGoImg,
};

export const PRODUCT_GALLERY_MAP: Record<string, string[]> = Object.fromEntries(
  Object.entries(PRODUCT_IMAGE_MAP).map(([slug, primary]) => {
    const hover = PRODUCT_HOVER_IMAGE_MAP[slug];
    return [slug, hover && hover !== primary ? [primary, hover] : [primary]];
  })
);

export const SAMPLE_CATEGORIES: Category[] = [
  {
    id: '11111111-1111-4111-8111-111111111101',
    slug: 'tiramisu',
    name: 'Tiramisu',
    description:
      'Nine signature mascarpone and espresso-infused tiramisu creations crafted daily.',
    imageUrl: classicTiramisuImg,
    displayOrder: 1,
    isActive: true,
  },
  {
    id: '11111111-1111-4111-8111-111111111102',
    slug: 'cakes',
    name: 'Cakes',
    description:
      'Handcrafted Italian-inspired celebration cakes and layered desserts.',
    imageUrl: chocolateCakeImg,
    displayOrder: 2,
    isActive: true,
  },
  {
    id: '11111111-1111-4111-8111-111111111103',
    slug: 'pastries',
    name: 'Pastries',
    description:
      'Golden laminated croissants, cinnamon rolls, and custard danishes baked fresh daily.',
    imageUrl: plainCroissantImg,
    displayOrder: 3,
    isActive: true,
  },
  {
    id: '11111111-1111-4111-8111-111111111104',
    slug: 'ice-cream',
    name: 'Ice Cream',
    description:
      'Small-batch churned Italian-style gelato crafted in five classic flavors.',
    imageUrl: vanillaGelatoImg,
    displayOrder: 4,
    isActive: true,
  },
  {
    id: '11111111-1111-4111-8111-111111111106',
    slug: 'cookies-and-ladyfingers',
    name: 'Cookies & Ladyfingers',
    description:
      'House-baked cookies and Savoiardi ladyfingers packaged to go.',
    imageUrl: regularCookiesImg,
    displayOrder: 5,
    isActive: true,
  },
];

export const SAMPLE_PRODUCTS: Product[] = [];
