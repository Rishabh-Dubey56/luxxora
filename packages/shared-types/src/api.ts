import type { PermissionKey, RoleKey } from './access.js';
import type { OrderStatus, PaymentMethod, PaymentStatus, ReturnStatus, ReturnType_ } from './orders.js';

/** Money travels as a fixed two-decimal string, for example "24999.00", so nothing rounds in transit. */
export type Money = string;
export type IsoDate = string;

export interface ApiError {
  statusCode: number;
  code: string;
  message: string;
  /** Field name to message, for form errors. */
  fields?: Record<string, string>;
  requestId?: string;
}

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  pageCount: number;
}

// ── account
export interface Me {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  emailVerified: boolean;
  hasPassword: boolean;
  googleLinked: boolean;
  mfaEnabled: boolean;
  roles: RoleKey[];
  permissions: PermissionKey[];
  preferences: {
    emailOrderUpdates: boolean;
    emailMarketing: boolean;
    inAppUpdates: boolean;
    preferredPayment: PaymentMethod | null;
  };
  createdAt: IsoDate;
}

export type LoginResult = { status: 'signed_in'; user: Me } | { status: 'mfa_required'; challenge: string };

export interface SessionInfo {
  id: string;
  device: string;
  ip: string | null;
  createdAt: IsoDate;
  lastUsedAt: IsoDate;
  current: boolean;
}

export interface AddressDto {
  id: string;
  label: string;
  fullName: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  isDefault: boolean;
}

export interface NotificationDto {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  readAt: IsoDate | null;
  createdAt: IsoDate;
}

// ── catalogue
export interface CategoryDto {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  description: string;
  imageUrl: string | null;
  isActive: boolean;
  sortOrder: number;
  productCount: number;
  children: CategoryDto[];
}

export interface CategoryDetail extends CategoryDto {
  parent: { name: string; slug: string } | null;
  seoTitle: string | null;
  seoDescription: string | null;
}

export interface BrandDto {
  id: string;
  name: string;
  slug: string;
  description: string;
  logoUrl: string | null;
  isActive: boolean;
  isFeatured: boolean;
  productCount: number;
}

export interface ImageDto {
  id: string;
  url: string;
  alt: string;
  isCutout: boolean;
  variantId: string | null;
}

export interface ProductCard {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  brand: { name: string; slug: string };
  category: { name: string; slug: string };
  image: ImageDto | null;
  hoverImage: ImageDto | null;
  price: Money;
  compareAtPrice: Money | null;
  discountPct: number;
  priceVaries: boolean;
  saleEndsAt: IsoDate | null;
  ratingAvg: number;
  ratingCount: number;
  inStock: boolean;
  isNew: boolean;
  colors: { name: string; hex: string }[];
  /** Set when the product has a single variant, so cards can add it straight to the cart. */
  defaultVariantId: string | null;
}

export interface VariantDto {
  id: string;
  sku: string;
  color: string | null;
  colorHex: string | null;
  size: string | null;
  attributes: Record<string, string>;
  price: Money;
  compareAtPrice: Money | null;
  discountPct: number;
  saleEndsAt: IsoDate | null;
  /** Capped so exact stock is not published; `available` above the cap reads as the cap. */
  available: number;
  lowStock: boolean;
}

export interface SpecDto {
  group: string;
  label: string;
  value: string;
}

export interface ProductDetail extends ProductCard {
  description: string;
  highlights: string[];
  specs: SpecDto[];
  images: ImageDto[];
  variants: VariantDto[];
  modelUrl: string | null;
  isReturnable: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  breadcrumbs: { name: string; slug: string }[];
}

export interface Facets {
  categories: { name: string; slug: string; count: number }[];
  brands: { name: string; slug: string; count: number }[];
  price: { min: number; max: number };
}

export interface ProductListing extends Page<ProductCard> {
  facets: Facets;
}

export interface Suggestion {
  products: { slug: string; name: string; brand: string; image: string | null; price: Money }[];
  categories: { slug: string; name: string }[];
  brands: { slug: string; name: string }[];
}

export interface ReviewDto {
  id: string;
  rating: number;
  title: string;
  body: string;
  images: string[];
  author: string;
  isVerifiedPurchase: boolean;
  helpfulCount: number;
  votedHelpful: boolean;
  createdAt: IsoDate;
}

export interface ReviewSummary {
  average: number;
  count: number;
  /** Index 0 is one star, index 4 is five stars. */
  distribution: [number, number, number, number, number];
}

export interface ReviewEligibility {
  canReview: boolean;
  reason: 'SIGN_IN' | 'NOT_PURCHASED' | 'NOT_DELIVERED' | 'ALREADY_REVIEWED' | null;
}

// ── cart, wishlist, checkout
export interface CartLine {
  id: string;
  variantId: string;
  productId: string;
  slug: string;
  name: string;
  brand: string;
  variantLabel: string;
  image: string | null;
  quantity: number;
  available: number;
  maxQuantity: number;
  unitPrice: Money;
  compareAtPrice: Money | null;
  lineTotal: Money;
  issue: 'OUT_OF_STOCK' | 'NOT_ENOUGH_STOCK' | 'UNAVAILABLE' | null;
  /** Set when the price moved since the item was added. */
  previousPrice: Money | null;
}

export interface CartDto {
  id: string | null;
  lines: CartLine[];
  itemCount: number;
  subtotal: Money;
  savings: Money;
  coupon: { code: string; description: string; discount: Money } | null;
  /** Why a remembered coupon no longer applies. */
  couponIssue: string | null;
  discount: Money;
  shipping: Money;
  freeShippingGap: Money | null;
  total: Money;
  taxIncluded: Money;
  hasIssues: boolean;
}

export interface WishlistDto {
  items: (ProductCard & { addedAt: IsoDate })[];
  productIds: string[];
}

export interface ShippingOption {
  code: string;
  name: string;
  description: string;
  fee: Money;
  estimatedFrom: IsoDate;
  estimatedTo: IsoDate;
}

export interface CheckoutQuote {
  cart: CartDto;
  shippingOptions: ShippingOption[];
  selectedShipping: string;
  paymentMethods: { method: PaymentMethod; available: boolean; reason: string | null }[];
  total: Money;
}

export interface OrderItemDto {
  id: string;
  productId: string | null;
  variantId: string | null;
  slug: string;
  name: string;
  brand: string;
  variantLabel: string;
  sku: string;
  image: string | null;
  unitPrice: Money;
  quantity: number;
  discount: Money;
  lineTotal: Money;
  isReturnable: boolean;
  returnedQuantity: number;
  canReview: boolean;
}

export interface OrderSummary {
  id: string;
  number: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  total: Money;
  itemCount: number;
  previewImages: string[];
  firstItemName: string;
  createdAt: IsoDate;
  estimatedTo: IsoDate | null;
}

export interface RefundDto {
  id: string;
  amount: Money;
  status: 'PENDING' | 'PROCESSED' | 'FAILED';
  reason: string;
  createdAt: IsoDate;
  processedAt: IsoDate | null;
}

export interface ReturnRequestDto {
  id: string;
  type: ReturnType_;
  status: ReturnStatus;
  reason: string;
  details: string;
  staffNote: string | null;
  createdAt: IsoDate;
  items: { orderItemId: string; name: string; variantLabel: string; quantity: number; exchangeFor: string | null }[];
}

export interface OrderDetail extends OrderSummary {
  items: OrderItemDto[];
  subtotal: Money;
  discountTotal: Money;
  couponCode: string | null;
  shippingFee: Money;
  taxIncluded: Money;
  refundedTotal: Money;
  customer: { name: string; email: string; phone: string };
  shippingAddress: Omit<AddressDto, 'id' | 'isDefault' | 'label'>;
  shippingMethod: string;
  estimatedFrom: IsoDate | null;
  events: { id: string; message: string; status: OrderStatus | null; at: IsoDate }[];
  shipments: {
    id: string;
    kind: 'OUTBOUND' | 'REPLACEMENT';
    carrier: string;
    trackingNumber: string;
    trackingUrl: string | null;
    shippedAt: IsoDate;
    deliveredAt: IsoDate | null;
  }[];
  refunds: RefundDto[];
  returns: ReturnRequestDto[];
  canCancel: boolean;
  /** The order is packed or on its way, so cancelling is a question to staff. It can be asked once. */
  canRequestCancel: boolean;
  /** `open` until staff cancel the order, answer the request, or the parcel arrives. */
  cancelRequest: { reason: string; at: IsoDate; answer: string | null; open: boolean } | null;
  canReturn: boolean;
  canPay: boolean;
  needsCodConfirmation: boolean;
  returnWindowEndsAt: IsoDate | null;
  cancelReason: string | null;
}

// ── payments and store configuration
export interface RazorpayCheckout {
  paymentId: string;
  keyId: string;
  razorpayOrderId: string;
  amountPaise: number;
  currency: string;
  orderNumber: string;
  /** Seconds left on the stock reservation, passed to Checkout so it closes in time. */
  timeoutSeconds: number;
  customer: { name: string; email: string; phone: string };
}

export interface PaymentOutcome {
  orderId: string;
  orderNumber: string;
  paymentStatus: PaymentStatus;
}

export interface PublicConfig {
  razorpay: { enabled: boolean; mode: 'live' | 'test' | 'sandbox' | 'off'; scriptUrl: string };
  cod: { enabled: boolean; maxAmount: Money };
  googleLogin: boolean;
  supportEmail: string;
}

// ── storefront content
export interface BannerDto {
  id: string;
  placement: 'HERO' | 'PROMO';
  eyebrow: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaHref: string;
  secondaryLabel: string | null;
  secondaryHref: string | null;
  imageUrl: string | null;
  product: (ProductCard & { modelUrl: string | null; specs: SpecDto[]; highlights: string[] }) | null;
}

export type HomeSectionType =
  | 'CATEGORIES'
  | 'SPOTLIGHT'
  | 'TRENDING'
  | 'NEW_ARRIVALS'
  | 'BEST_SELLERS'
  | 'EXCLUSIVE_DEALS'
  | 'LIMITED_OFFERS'
  | 'BRANDS'
  | 'TESTIMONIALS'
  | 'NEWSLETTER';

export interface HomeSectionDto {
  id: string;
  type: HomeSectionType;
  title: string;
  subtitle: string;
  products?: ProductCard[];
  categories?: CategoryDto[];
  brands?: BrandDto[];
  testimonials?: { id: string; author: string; rating: number; title: string; body: string; product: { name: string; slug: string } }[];
  banners?: BannerDto[];
  endsAt?: IsoDate | null;
}

export interface HomeContent {
  hero: BannerDto[];
  sections: HomeSectionDto[];
}

// ── admin
export interface DashboardDto {
  range: { from: IsoDate; to: IsoDate; days: number };
  revenue: { current: Money; previous: Money };
  orders: { current: number; previous: number };
  customers: { total: number; new: number };
  products: { total: number; active: number };
  pendingOrders: number;
  cancelledOrders: number;
  averageOrderValue: Money;
  series: { date: string; revenue: number; orders: number }[];
  byCategory: { name: string; revenue: number }[];
  byStatus: { status: OrderStatus; count: number }[];
  bestSellers: { productId: string | null; name: string; image: string | null; units: number; revenue: Money }[];
  recentTransactions: {
    id: string;
    orderId: string;
    orderNumber: string;
    customer: string;
    amount: Money;
    provider: PaymentMethod;
    status: string;
    createdAt: IsoDate;
  }[];
  lowStock: { variantId: string; productName: string; variantLabel: string; sku: string; available: number }[];
  attention: { cancelRequests: number; returns: number; tickets: number; reviews: number; codToConfirm: number; failedRefunds: number };
}

export interface AdminOrderRow extends OrderSummary {
  customer: { id: string; name: string; email: string };
  hasOpenReturn: boolean;
  wantsToCancel: boolean;
}

export interface AdminOrderDetail extends OrderDetail {
  userId: string;
  internalEvents: { id: string; message: string; status: OrderStatus | null; actor: string; isPublic: boolean; at: IsoDate }[];
  payments: {
    id: string;
    provider: PaymentMethod;
    status: string;
    amount: Money;
    refundedAmount: Money;
    providerOrderId: string | null;
    providerPaymentId: string | null;
    instrument: string | null;
    errorMessage: string | null;
    createdAt: IsoDate;
    capturedAt: IsoDate | null;
    events: { id: string; type: string; source: string; at: IsoDate }[];
  }[];
  nextStatus: OrderStatus | null;
  canStaffCancel: boolean;
  refundable: Money;
}

export interface AdminProductRow {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: string;
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
  image: string | null;
  price: Money;
  variantCount: number;
  stock: number;
  soldCount: number;
  isFeatured: boolean;
  updatedAt: IsoDate;
}

export interface AdminVariant {
  id: string;
  sku: string;
  color: string | null;
  colorHex: string | null;
  size: string | null;
  attributes: Record<string, string>;
  price: Money;
  compareAtPrice: Money | null;
  salePrice: Money | null;
  saleStartsAt: IsoDate | null;
  saleEndsAt: IsoDate | null;
  isActive: boolean;
  sortOrder: number;
  onHand: number;
  reserved: number;
  lowStockThreshold: number;
}

export interface AdminProductDetail {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  brandId: string;
  categoryId: string;
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
  specs: SpecDto[];
  highlights: string[];
  tags: string[];
  modelUrl: string | null;
  taxRate: string;
  hsnCode: string | null;
  isFeatured: boolean;
  isReturnable: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  images: ImageDto[];
  variants: AdminVariant[];
  updatedAt: IsoDate;
}

export interface InventoryRow {
  variantId: string;
  productId: string;
  productName: string;
  variantLabel: string;
  sku: string;
  image: string | null;
  onHand: number;
  reserved: number;
  available: number;
  lowStockThreshold: number;
  state: 'OK' | 'LOW' | 'OUT';
}

export interface StockMovementRow {
  id: string;
  type: string;
  onHandDelta: number;
  reservedDelta: number;
  onHandAfter: number;
  reservedAfter: number;
  reason: string | null;
  orderNumber: string | null;
  actor: string | null;
  sku: string;
  productName: string;
  createdAt: IsoDate;
}

export interface AdminCustomerRow {
  id: string;
  name: string;
  email: string;
  status: 'ACTIVE' | 'SUSPENDED';
  emailVerified: boolean;
  roles: RoleKey[];
  orderCount: number;
  totalSpent: Money;
  createdAt: IsoDate;
}

export interface AdminCustomerDetail extends AdminCustomerRow {
  phone: string | null;
  suspendedReason: string | null;
  mfaEnabled: boolean;
  orders: OrderSummary[];
  addresses: AddressDto[];
  activeSessions: number;
}

export interface AdminCoupon {
  id: string;
  code: string;
  description: string;
  type: 'PERCENT' | 'FIXED';
  value: string;
  minOrderAmount: Money | null;
  maxDiscount: Money | null;
  startsAt: IsoDate | null;
  expiresAt: IsoDate | null;
  usageLimit: number | null;
  perUserLimit: number | null;
  usedCount: number;
  isActive: boolean;
  productIds: string[];
  categoryIds: string[];
  products: { id: string; name: string }[];
  categories: { id: string; name: string }[];
}

export interface AdminBanner extends Omit<BannerDto, 'product'> {
  productId: string | null;
  productName: string | null;
  isActive: boolean;
  sortOrder: number;
  startsAt: IsoDate | null;
  endsAt: IsoDate | null;
}

export interface AdminHomeSection {
  id: string;
  type: HomeSectionType;
  title: string;
  subtitle: string;
  config: { productIds?: string[]; limit?: number };
  products: { id: string; name: string }[];
  isActive: boolean;
  sortOrder: number;
}

export interface AdminShippingMethod {
  id: string;
  code: string;
  name: string;
  description: string;
  price: Money;
  freeAbove: Money | null;
  minDays: number;
  maxDays: number;
  isActive: boolean;
  sortOrder: number;
}

export interface AdminReviewRow extends Omit<ReviewDto, 'votedHelpful'> {
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  flags: string[];
  isFeatured: boolean;
  moderationNote: string | null;
  product: { id: string; name: string; slug: string };
}

export interface AdminReturnRow extends ReturnRequestDto {
  orderId: string;
  orderNumber: string;
  customer: string;
}

export interface TicketRow {
  id: string;
  number: string;
  subject: string;
  topic: string;
  name: string;
  email: string;
  orderRef: string | null;
  status: 'OPEN' | 'ANSWERED' | 'RESOLVED';
  createdAt: IsoDate;
  updatedAt: IsoDate;
}

export interface TicketDetail extends TicketRow {
  messages: { id: string; author: 'CUSTOMER' | 'STAFF'; body: string; createdAt: IsoDate }[];
}

export interface AuditRow {
  id: string;
  actor: string;
  action: string;
  entityType: string;
  entityId: string | null;
  data: Record<string, unknown>;
  ip: string | null;
  createdAt: IsoDate;
}

export interface StaffRow {
  id: string;
  name: string;
  email: string;
  roles: RoleKey[];
  mfaEnabled: boolean;
  activeSessions: number;
  createdAt: IsoDate;
}

export interface SubscriberRow {
  id: string;
  email: string;
  status: 'PENDING' | 'SUBSCRIBED' | 'UNSUBSCRIBED';
  source: string;
  createdAt: IsoDate;
}
