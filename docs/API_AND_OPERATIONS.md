# Lusso Pastry — Operational Management API & Architecture Guide

This document describes the operational modules, REST API endpoints, role-based access control (RBAC) boundaries, and accounting/inventory rules implemented across Builds 2–4 of the Lusso Pastry Management & Online Ordering System.

All monetary figures are expressed in **ETB (Ethiopian Birr)** and operational reporting buckets use **Africa/Addis_Ababa (UTC+3)**.

---

## 1. Role-Based Access Control (RBAC) Matrix

All `/api/admin/*` endpoints require a verified Bearer token (`requireAuth`) and enforce server-side role checks (`requireRole`).

| Module / Capability | `owner_super_admin` | `manager` | `cashier` | `kitchen_staff` | `inventory_staff` | `customer` |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| Dashboard Overview | Full | Full | Summary | Summary | Summary | — |
| Orders Queue & Status | All transitions | All transitions | `confirmed`, `completed`, `cancelled` | `preparing`, `ready` | — | Own orders only |
| Payments & Verification | Full | Full | Record & Verify | — | — | — |
| Catalogue (Products / Categories) | Full | Full | — | — | — | Public read |
| Inventory (Categories / Suppliers / Stock) | Full | Full | — | — | Full | — |
| Versioned Recipes | Full | Full | — | Read-only | Full | — |
| Customers & Verified Guest Association | Full | Full | Full | — | — | Own profile |
| Promotions | Full | Full | — | — | — | Public validate |
| Reports & Analytics | Full (all 8 tabs) | Full (all 8 tabs) | — | — | Inventory + Recipe Costs only | — |
| Staff Roster & Roles | Create & Update | Read roster | — | — | — | — |
| System Settings & CMS | Full | Full | — | — | — | Public read |
| Activity Logs & Audit Trail | Full (immutable) | Full (immutable) | — | — | — | — |

---

## 2. Build 4 REST API Endpoints

### Storefront Promotion Validation
- `POST /api/promotions/validate` (`optionalAuth`)
  - Body: `{ code, fulfillmentMethod, phoneNumber?, items: [{ productId, variantId?, quantity }] }`
  - Evaluates active window (`startsAtIso` / `endsAtIso`), usage limit (`maxUses`), per-customer limit (`maxUsesPerCustomer`), minimum order subtotal (`minOrderEtb`), product/category eligibility scoping, and `maxDiscountEtb` cap.
  - Authoritative checkout (`POST /api/orders`) re-runs validation inside the transaction and stores an immutable `promotionSnapshot` on the order record.

### Inventory Categories, Suppliers, Ingredients & Movements
Roles: `owner_super_admin`, `manager`, `inventory_staff`
- `GET /api/admin/inventory/categories` / `POST /api/admin/inventory/categories`
- `GET /api/admin/inventory/suppliers?includeInactive=true|false`
- `POST /api/admin/inventory/suppliers` / `PUT /api/admin/inventory/suppliers/:id`
- `GET /api/admin/inventory/ingredients?includeArchived=true|false`
- `POST /api/admin/inventory/ingredients` / `PUT /api/admin/inventory/ingredients/:id`
- `GET /api/admin/inventory/transactions?ingredientId=&transactionType=`
- `POST /api/admin/inventory/transactions`
  - Supported `transactionType` values: `purchase`, `received`, `usage`, `wastage`, `damaged`, `expired`, `return`, `adjustment`, `correction`.
  - Supports controlled unit conversions (`kg` ↔ `g`, `L` ↔ `ml`; discrete units `pcs`, `packs`, `boxes`, `bottles`, `tins` require matching canonical units). Incompatible conversions return `400 INCOMPATIBLE_UNITS`.
  - Records `previousStock`, `newStock`, `referenceNumber`, and supports optional `idempotencyKey` to prevent duplicate movements on retries.
  - Prevents negative stock unless `inventory_settings.allowNegativeStockOnManualAdjustment` is explicitly enabled (`409 INSUFFICIENT_STOCK`).

### Versioned Recipes & Costing
Read access: `RECIPE_VIEW_ROLES` (`owner_super_admin`, `manager`, `inventory_staff`, `kitchen_staff`)
Write access: `INVENTORY_MANAGE_ROLES` (`owner_super_admin`, `manager`, `inventory_staff`)
- `GET /api/admin/recipes/detailed?includeArchived=true|false`
- `POST /api/admin/recipes/detailed` — Creates recipe + initial `v1` (`draft` / `pending_review` / `approved` / `archived`).
- `PATCH /api/admin/recipes/detailed/:id` — Updates recipe metadata, status, or `isArchived`.
- `POST /api/admin/recipes/detailed/:id/versions` — Appends a new immutable version (`v2`, `v3`, ...), optionally activating it (`activate: true`).
- `PATCH /api/admin/recipes/detailed/:id/versions/:versionId/activate` — Activates an existing version and syncs flat `product_recipes` links.
- `POST /api/admin/recipes/detailed/:id/duplicate` — Duplicates a recipe (including its active version structure) as a new draft.
- `GET /api/admin/recipes` / `POST /api/admin/recipes` / `DELETE /api/admin/recipes/:id` — Preserved flat `product_recipes` endpoints for backward compatibility.

#### Recipe Costing & Auto-Consumption Rules
- Server computes unit-converted ingredient line costs (`kg` ↔ `g`, `L` ↔ `ml`).
- If any ingredient in a version lacks `unitCostEtb`, `costSummary.isCostComplete` is `false`, `missingCostIngredientNames` lists the missing items, and `costPerUnitEtb` / `estimatedGrossMarginEtb` / `estimatedMarginPercent` remain `null` (margins are never fabricated).
- **Order Stock Deduction Trigger**: Controlled by `system_settings.inventory_settings.stockDeductionTrigger` (`'disabled' | 'order_confirmed' | 'order_preparing' | 'order_completed'`). Default is `'disabled'`. When enabled, deductions are idempotent per order line/ingredient and reversed (`return` movement) on cancellation if `reverseStockOnOrderCancel` is `true`.

### Customers & Verified Guest Association
Roles: `owner_super_admin`, `manager`, `cashier`
- `GET /api/admin/customers?search=` — Returns summaries with `isRegistered`, `customerSegment` (`new`, `returning`, `no_orders`), `status`, `contactPreferences`, `addresses`, `totalOrders`, `totalSpendingEtb`.
- `GET /api/admin/customers/:id/orders` — Itemized customer order history.
- `PUT /api/customers/:id` — Updates contact details, notes, `status` (`active` / `inactive`), and `contactPreferences`.
- `POST /api/admin/customers/associate`
  - Body: `{ guestCustomerId, targetCustomerId, verificationNote }`
  - Reassigns orders, promotion usages, and addresses from an unregistered guest customer (`profileId === null`) into a verified target customer, archives the guest source record, and writes an immutable `customer.guest_associated` audit entry.
  - Rejects registered-to-registered merges (`409 SOURCE_IS_REGISTERED`). Never auto-merges customers solely by name.

### Reports & Analytics
Roles: `owner_super_admin`, `manager`, `inventory_staff`
- `GET /api/admin/reports?dateFrom=&dateTo=&groupBy=daily|weekly|monthly`
  - Returns `timezone: "Africa/Addis_Ababa"`, `currency: "ETB"`, `salesReport` (including `refundedAmountEtb` & `refundedCount`), `ordersReport`, `productsReport`, `paymentsReport`, `customersReport`, `promotionsReport`, `inventoryReport` (including `damagedExpiredSummary`), and `recipesReport`.
  - When called by `inventory_staff`, `restrictedToInventoryScope` is `true` and financial/customer/promotion reports (`salesReport`, `ordersReport`, `productsReport`, `paymentsReport`, `customersReport`, `promotionsReport`) are `null` while `inventoryReport` and `recipesReport` are populated.

### System Settings & Activity Logs
Settings roles: `owner_super_admin`, `manager` | Audit log roles: `owner_super_admin`, `manager`
- `GET /api/admin/settings` / `PUT /api/admin/settings`
  - Key groups: `business_profile`, `regional_settings`, `order_settings` (persists `defaultDeliveryFeeEtb` and `deliveryFeeEtb`), `inventory_settings`, `promotion_settings`, `notification_settings`.
  - External SMS/Email dispatch remains marked `inactive_credentials_required` until provider credentials are configured; in-app notifications are persisted.
  - Setting updates record `previousValue` and `newValue` in `activity_logs`.
- `GET /api/admin/activity-logs?module=&entityType=&action=&actorUserId=&search=&dateFrom=&dateTo=&limit=25&offset=0`
  - Returns paginated immutable audit logs with `meta: { total, limit, offset }`.
  - Sensitive fields matching `/password|passphrase|secret|token|authorization|service_role|apikey|api_key|credential|cookie|private_key/i` are recursively redacted to `[REDACTED]` before persistence.
