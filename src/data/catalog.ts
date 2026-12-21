import { Category, CurrencyCode, Product, SellerStore } from '../types/marketplace';
import { WHATSAPP_INTL_NUMBER } from '../lib/firebase';
import { CURRENCIES } from './localization';
import { formatMoney } from '../lib/currency';

export const HERO_BANNER_IMAGE = '/src/assets/images/hero_abbasihub_banner_1797062571374.jpg';

export const CURRENCY_RATES = CURRENCIES;

export function formatPrice(amountPKR: number, currency: CurrencyCode = 'PKR'): string {
  return formatMoney(amountPKR, currency);
}

export function discountPercent(price: number, previousPrice?: number): number {
  if (!previousPrice || previousPrice <= price) return 0;
  return Math.round(((previousPrice - price) / previousPrice) * 100);
}

export function buildWhatsAppOrderUrl(message: string): string {
  return `https://wa.me/${WHATSAPP_INTL_NUMBER}?text=${encodeURIComponent(message)}`;
}

export const INITIAL_CATEGORIES: Category[] = [
  { id: 'electronics', name: 'Electronics', slug: 'electronics', iconName: 'Monitor', sortOrder: 1, active: true, subcategories: ['Audio & Headphones', 'Smart Watches', 'TV & Home Video', 'Power Banks', 'Cameras'] },
  { id: 'mobile-phones', name: 'Mobile Phones', slug: 'mobile-phones', iconName: 'Smartphone', sortOrder: 2, active: true, subcategories: ['Smartphones', 'Tablets', 'Chargers & Cables', 'Cases & Protectors'] },
  { id: 'computers', name: 'Computers & Laptops', slug: 'computers', iconName: 'Laptop', sortOrder: 3, active: true, subcategories: ['Laptops', 'Desktops', 'Monitors', 'Keyboards & Mice', 'Networking'] },
  { id: 'home-appliances', name: 'Home Appliances', slug: 'home-appliances', iconName: 'Refrigerator', sortOrder: 4, active: true, subcategories: ['Kitchen Appliances', 'Air Conditioners', 'Vacuum Cleaners', 'Water Dispensers'] },
  { id: 'fashion', name: 'Fashion & Clothing', slug: 'fashion', iconName: 'Shirt', sortOrder: 5, active: true, subcategories: ['Men Shalwar Kameez', 'Women Lawn & Pret', 'Casual Tees & Polos', 'Winter Jackets'] },
  { id: 'shoes-accessories', name: 'Shoes & Accessories', slug: 'shoes-accessories', iconName: 'ShoppingBag', sortOrder: 6, active: true, subcategories: ['Sneakers', 'Formal Leather Shoes', 'Backpacks & Bags', 'Wallets & Belts'] },
  { id: 'beauty', name: 'Beauty & Personal Care', slug: 'beauty', iconName: 'Sparkles', sortOrder: 7, active: true, subcategories: ['Skincare Serums', 'Fragrances', 'Hair Care', 'Makeup Essentials'] },
  { id: 'home-kitchen', name: 'Home & Kitchen', slug: 'home-kitchen', iconName: 'Home', sortOrder: 8, active: true, subcategories: ['Cookware Sets', 'Dinnerware', 'Storage & Organization', 'Bedding'] },
  { id: 'furniture', name: 'Furniture', slug: 'furniture', iconName: 'Armchair', sortOrder: 9, active: true, subcategories: ['Office Chairs', 'Study Desks', 'Living Room', 'Lighting'] },
  { id: 'books', name: 'Books & Education', slug: 'books', iconName: 'BookOpen', sortOrder: 10, active: true, subcategories: ['Islamic Books', 'University Textbooks', 'Business & Self-Help', 'Stationery'] },
  { id: 'sports', name: 'Sports & Fitness', slug: 'sports', iconName: 'Dumbbell', sortOrder: 11, active: true, subcategories: ['Cricket Gear', 'Football', 'Gym Equipment', 'Sportswear'] },
  { id: 'toys-baby', name: 'Toys & Baby Products', slug: 'toys-baby', iconName: 'Baby', sortOrder: 12, active: true, subcategories: ['Educational Toys', 'Strollers', 'Baby Care', 'RC Vehicles'] },
  { id: 'grocery', name: 'Grocery & Food', slug: 'grocery', iconName: 'Utensils', sortOrder: 13, active: true, subcategories: ['Basmati Rice', 'Spices & Herbs', 'Tea & Coffee', 'Organic Honey'] },
  { id: 'automotive', name: 'Automotive', slug: 'automotive', iconName: 'Car', sortOrder: 14, active: true, subcategories: ['Car Accessories', 'Engine Oils', 'Helmets', 'Tyre Care'] },
  { id: 'tools', name: 'Tools & Industrial', slug: 'tools', iconName: 'Wrench', sortOrder: 15, active: true, subcategories: ['Power Drills', 'Hand Tool Kits', 'Solar Inverters', 'Safety Gear'] },
  { id: 'office', name: 'Office Supplies', slug: 'office', iconName: 'Briefcase', sortOrder: 16, active: true, subcategories: ['Printers & Ink', 'Paper & Notebooks', 'Desk Organizers', 'Whiteboards'] },
  { id: 'pet-supplies', name: 'Pet Supplies', slug: 'pet-supplies', iconName: 'PawPrint', sortOrder: 17, active: true, subcategories: ['Cat Food', 'Dog Food', 'Grooming', 'Pet Beds'] },
  { id: 'jewelry', name: 'Jewelry & Watches', slug: 'jewelry', iconName: 'Watch', sortOrder: 18, active: true, subcategories: ['Men Watches', 'Women Watches', 'Silver Jewelry', 'Gift Boxes'] },
  { id: 'garden', name: 'Garden & Outdoor', slug: 'garden', iconName: 'Trees', sortOrder: 19, active: true, subcategories: ['Planters', 'Garden Tools', 'Outdoor Lights', 'Patio Seating'] },
  { id: 'other', name: 'Other Products', slug: 'other', iconName: 'LayoutGrid', sortOrder: 20, active: true, subcategories: ['Gift Hampers', 'Seasonal Specials', 'Bulk Wholesale'] },
];

export const INITIAL_SELLERS: SellerStore[] = [];

export const INITIAL_PRODUCTS: Product[] = [];

export const FEATURED_BRANDS = [
  'NovaTech',
  'SoundCore Pro',
  'ChronoFit',
  'ChefLine',
  'Indus Loom',
  'DermaPure',
  'VoltEdge',
  'DeskCraft',
];

export const PAKISTAN_CITIES = [
  'Islamabad',
  'Rawalpindi',
  'Lahore',
  'Karachi',
  'Faisalabad',
  'Multan',
  'Peshawar',
  'Quetta',
  'Sialkot',
  'Gujranwala',
  'Hyderabad',
  'Abbottabad',
];

export const COURIER_PARTNERS = [
  'TCS Express',
  'Leopards Courier',
  'PostEx',
  'Trax Logistics',
  'M&P Express',
];
