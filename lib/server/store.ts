import { prisma } from "@/lib/db/prisma";
import { Prisma } from "@/lib/generated/prisma/client";
import type {
  CategoryDraft,
  CollectionKey,
  CustomerDraft,
  ProductDraft,
  ProductStatus,
  SaleDraft,
  ShopData,
  StockMovementDraft,
  SupplierDraft,
  UserDraft,
  WarrantyDraft,
} from "@/lib/types";
import { applyDiscount, compareCodesDesc, nextCode } from "@/lib/utils";
import {
  validateCategory,
  validateCustomer,
  validateProduct,
  validateSupplier,
  validateUser,
  validateWarranty,
  type FieldErrors,
} from "@/lib/validation";

type Tx = Prisma.TransactionClient;

export class StoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StoreError";
  }
}

function guard(
  condition: boolean,
  message = "Invalid request data",
): asserts condition {
  if (!condition) throw new StoreError(message);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Rejects malformed payloads with a 400 instead of crashing later. */
function checkShape(
  draft: unknown,
  shape: Record<string, "string" | "number">,
): void {
  guard(isObject(draft));
  for (const [key, type] of Object.entries(shape)) {
    const value = draft[key];
    guard(typeof value === type, `Invalid value for "${key}"`);
    if (type === "number") {
      guard(Number.isFinite(value as number), `Invalid value for "${key}"`);
    }
  }
}

function oneOf(
  value: unknown,
  allowed: readonly string[],
  label: string,
): void {
  guard(
    typeof value === "string" && allowed.includes(value),
    `Invalid ${label}`,
  );
}

function assertValid<T>(errors: FieldErrors<T>): void {
  const first = Object.values(errors)[0];
  if (first) throw new StoreError(String(first));
}

function isIdConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

/** Retries an insert whose generated ID may collide with a concurrent request. */
async function withIdRetry(
  run: () => Promise<void>,
  attempts = 3,
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await run();
      return;
    } catch (error) {
      if (!isIdConflict(error) || attempt >= attempts) throw error;
    }
  }
}

/** Manual movements must not reuse a sale ID as their reference. */
async function assertNotSaleReference(tx: Tx, ref: string): Promise<void> {
  const value = (ref ?? "").trim();
  if (!value) return;
  const sale = await tx.sale.findUnique({ where: { id: value } });
  if (sale) {
    throw new StoreError(
      `Reference ${value} belongs to a sale. Manage it from the Sales page.`,
    );
  }
}

/** Movements created by a sale are edited through the sale, not directly. */
async function assertNotSaleManaged(tx: Tx, ref: string): Promise<void> {
  if (!ref) return;
  const sale = await tx.sale.findUnique({ where: { id: ref } });
  if (sale) {
    throw new StoreError(
      `This movement is managed by sale ${ref}. Edit or refund the sale instead.`,
    );
  }
}

function num(value: unknown): number {
  return Number(value) || 0;
}

function productStatus(stock: number, minStock: number): ProductStatus {
  return stock <= minStock ? "low" : "active";
}

function normalizeName(value: string | null | undefined): string {
  return (value ?? "").trim();
}

async function resolveCategoryId(tx: Tx, name: string): Promise<number> {
  const trimmed = normalizeName(name) || "Uncategorized";
  const existing = await tx.category.findFirst({
    where: { name: { equals: trimmed, mode: "insensitive" } },
  });
  if (existing) return existing.id;
  const created = await tx.category.create({
    data: { name: trimmed, description: "" },
  });
  return created.id;
}

async function resolveSupplierId(
  tx: Tx,
  name: string,
): Promise<number | null> {
  const trimmed = normalizeName(name);
  if (!trimmed) return null;
  const existing = await tx.supplier.findFirst({
    where: { name: { equals: trimmed, mode: "insensitive" } },
  });
  return existing?.id ?? null;
}

async function nextSaleId(tx: Tx): Promise<string> {
  const rows = await tx.sale.findMany({ select: { id: true } });
  return nextCode("INV-", rows);
}

async function nextWarrantyId(tx: Tx): Promise<string> {
  const rows = await tx.warranty.findMany({ select: { id: true } });
  return nextCode("WR-", rows);
}

export async function getShopData(): Promise<ShopData> {
  const [
    products,
    categories,
    suppliers,
    sales,
    customers,
    warranties,
    stockMovements,
    users,
  ] = await Promise.all([
    prisma.product.findMany({
      include: { category: { select: { name: true } } },
      orderBy: { id: "asc" },
    }),
    prisma.category.findMany({ orderBy: { id: "asc" } }),
    prisma.supplier.findMany({ orderBy: { id: "asc" } }),
    prisma.sale.findMany({
      include: { product: { select: { name: true } } },
      orderBy: { id: "desc" },
    }),
    prisma.customer.findMany({ orderBy: { id: "asc" } }),
    prisma.warranty.findMany({ orderBy: { id: "desc" } }),
    prisma.stockMovement.findMany({ orderBy: { id: "desc" } }),
    prisma.user.findMany({ orderBy: { id: "asc" } }),
  ]);

  return {
    products: products.map((product) => ({
      id: product.id,
      sku: product.sku,
      name: product.name,
      categoryId: product.categoryId,
      category: product.category?.name ?? "Uncategorized",
      brand: product.brand,
      price: num(product.price),
      cost: num(product.cost),
      stock: product.stock,
      minStock: product.minStock,
      warranty: product.warranty,
      status: product.status as ProductStatus,
    })),
    categories: categories.map((category) => ({
      id: category.id,
      name: category.name,
      description: category.description,
    })),
    suppliers: suppliers.map((supplier) => ({
      id: supplier.id,
      name: supplier.name,
      contact: supplier.contact,
      email: supplier.email,
      phone: supplier.phone,
      city: supplier.city,
      products: supplier.products,
      status: supplier.status as ShopData["suppliers"][number]["status"],
    })),
    sales: [...sales].sort(compareCodesDesc).map((sale) => ({
      id: sale.id,
      customerId: sale.customerId,
      customer: sale.customerName,
      productId: sale.productId,
      productName: sale.product?.name ?? "",
      product: sale.product?.name ?? "",
      items: sale.items,
      subtotal: num(sale.subtotal),
      discount: num(sale.discount),
      total: num(sale.total),
      status: sale.status as ShopData["sales"][number]["status"],
      payment: sale.payment as ShopData["sales"][number]["payment"],
    })),
    customers: customers.map((customer) => ({
      id: customer.id,
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      orders: customer.orders,
      spent: num(customer.spent),
      type: customer.type as ShopData["customers"][number]["type"],
    })),
    warranties: [...warranties].sort(compareCodesDesc).map((warranty) => ({
      id: warranty.id,
      productId: warranty.productId,
      product: warranty.productName,
      serial: warranty.serial,
      customerId: warranty.customerId,
      customer: warranty.customerName,
      status: warranty.status as ShopData["warranties"][number]["status"],
    })),
    stockMovements: stockMovements.map((movement) => ({
      id: movement.id,
      type: movement.type as ShopData["stockMovements"][number]["type"],
      productId: movement.productId,
      product: movement.productName,
      qty: movement.qty,
      ref: movement.ref,
      user: movement.user,
    })),
    users: users.map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status as ShopData["users"][number]["status"],
    })),
  };
}

interface SaleEffectsRow {
  id: string;
  status: string;
  productId: number | null;
  customerId: number | null;
  customerName?: string;
  items: number;
  total: Prisma.Decimal;
}

async function reverseSaleEffects(
  tx: Tx,
  sale: SaleEffectsRow,
): Promise<{ id: number; name: string } | null> {
  let restoredProduct: { id: number; name: string } | null = null;

  if (sale.productId) {
    const product = await tx.product.findUnique({
      where: { id: sale.productId },
    });
    if (product) {
      const stock = Math.max(0, product.stock + sale.items);
      await tx.product.update({
        where: { id: product.id },
        data: { stock, status: productStatus(stock, product.minStock) },
      });
      restoredProduct = { id: product.id, name: product.name };
    }
  }

  const customer = sale.customerId
    ? await tx.customer.findUnique({ where: { id: sale.customerId } })
    : null;

  if (customer) {
    await tx.customer.update({
      where: { id: customer.id },
      data: {
        orders: Math.max(0, customer.orders - 1),
        spent: Math.max(0, num(customer.spent) - num(sale.total)),
      },
    });
  }

  return restoredProduct;
}

async function deleteSale(tx: Tx, id: string): Promise<void> {
  const sale = await tx.sale.findUnique({ where: { id } });
  if (!sale) return;

  if (sale.status === "completed") {
    await reverseSaleEffects(tx, sale);
  }

  await tx.stockMovement.deleteMany({ where: { ref: sale.id } });
  await tx.sale.delete({ where: { id: sale.id } });
}

async function deleteRecord(
  collection: CollectionKey,
  id: number | string,
): Promise<void> {
  switch (collection) {
    case "products":
      await prisma.product.deleteMany({ where: { id: Number(id) } });
      return;
    case "categories":
      await prisma.category.deleteMany({ where: { id: Number(id) } });
      return;
    case "suppliers":
      await prisma.supplier.deleteMany({ where: { id: Number(id) } });
      return;
    case "customers":
      await prisma.customer.deleteMany({ where: { id: Number(id) } });
      return;
    case "users":
      await prisma.user.deleteMany({ where: { id: Number(id) } });
      return;
    case "sales":
      await prisma.$transaction((tx) => deleteSale(tx, String(id)));
      return;
    case "warranties":
      await prisma.warranty.deleteMany({ where: { id: String(id) } });
      return;
    case "stockMovements":
      await deleteStockMovement(Number(id));
      return;
    default:
      throw new StoreError("Unknown collection");
  }
}

async function saveProduct(
  draft: ProductDraft,
  id?: number | null,
): Promise<void> {
  checkShape(draft, {
    sku: "string",
    name: "string",
    category: "string",
    brand: "string",
    price: "number",
    cost: "number",
    stock: "number",
    minStock: "number",
    warranty: "number",
  });
  assertValid(validateProduct(draft, [], id));
  const status = productStatus(draft.stock, draft.minStock);

  await prisma.$transaction(async (tx) => {
    const categoryId = await resolveCategoryId(tx, draft.category);
    const data = {
      sku: draft.sku.trim(),
      name: draft.name.trim(),
      categoryId,
      brand: draft.brand,
      price: draft.price,
      cost: draft.cost,
      stock: draft.stock,
      minStock: draft.minStock,
      warranty: draft.warranty,
      status,
    };

    if (id != null) {
      const previous = await tx.product.findUnique({ where: { id } });
      await tx.product.update({ where: { id }, data });
      if (previous && previous.name !== data.name) {
        await tx.warranty.updateMany({
          where: { productId: id },
          data: { productName: data.name },
        });
        await tx.stockMovement.updateMany({
          where: { productId: id },
          data: { productName: data.name },
        });
      }
      return;
    }

    await tx.product.create({ data });
  });
}

async function saveCategory(
  draft: CategoryDraft,
  id?: number | null,
): Promise<void> {
  checkShape(draft, { name: "string", description: "string" });
  assertValid(validateCategory(draft, [], id));
  const duplicate = await prisma.category.findFirst({
    where: {
      name: { equals: draft.name.trim(), mode: "insensitive" },
      ...(id != null ? { NOT: { id } } : {}),
    },
  });
  if (duplicate) {
    throw new StoreError("A category with this name already exists");
  }
  if (id != null) {
    await prisma.category.update({
      where: { id },
      data: { name: draft.name.trim(), description: draft.description },
    });
    return;
  }
  await prisma.category.create({
    data: { name: draft.name.trim(), description: draft.description },
  });
}

async function saveSupplier(
  draft: SupplierDraft,
  id?: number | null,
): Promise<void> {
  checkShape(draft, {
    name: "string",
    contact: "string",
    email: "string",
    phone: "string",
    city: "string",
    status: "string",
  });
  oneOf(draft.status, ["active", "inactive"], "supplier status");
  assertValid(validateSupplier(draft, [], id));
  await prisma.$transaction(async (tx) => {
    if (id != null) {
      await tx.supplier.update({
        where: { id },
        data: {
          name: draft.name.trim(),
          contact: draft.contact,
          email: draft.email,
          phone: draft.phone,
          city: draft.city,
          status: draft.status,
        },
      });
      return;
    }

    await tx.supplier.create({
      data: {
        name: draft.name.trim(),
        contact: draft.contact,
        email: draft.email,
        phone: draft.phone,
        city: draft.city,
        products: 0,
        status: draft.status,
      },
    });
  });
}

function checkSaleDraft(draft: SaleDraft): number {
  checkShape(draft, {
    customerId: "number",
    productId: "number",
    qty: "number",
    discount: "number",
    payment: "string",
  });
  oneOf(draft.payment, ["card", "cash", "transfer"], "payment method");
  guard(Number.isInteger(draft.qty), "Quantity must be a whole number");
  if (draft.qty <= 0) throw new StoreError("Quantity must be greater than zero");
  const discount = num(draft.discount);
  if (discount < 0 || discount > 100) {
    throw new StoreError("Discount must be between 0 and 100");
  }
  return discount;
}

async function createSale(draft: SaleDraft): Promise<void> {
  const discount = checkSaleDraft(draft);

  await withIdRetry(() => createSaleOnce(draft, discount));
}

async function createSaleOnce(
  draft: SaleDraft,
  discount: number,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findUnique({
      where: { id: draft.customerId },
    });
    const product = await tx.product.findUnique({
      where: { id: draft.productId },
    });

    if (!customer || !product) {
      throw new StoreError("Select a customer and product");
    }
    if (product.stock < draft.qty) {
      throw new StoreError(
        `Only ${product.stock} units of ${product.name} in stock`,
      );
    }

    const id = await nextSaleId(tx);
    const subtotal = num(product.price) * draft.qty;
    const total = applyDiscount(subtotal, discount);

    const stock = product.stock - draft.qty;
    await tx.product.update({
      where: { id: product.id },
      data: { stock, status: productStatus(stock, product.minStock) },
    });

    await tx.customer.update({
      where: { id: customer.id },
      data: {
        orders: customer.orders + 1,
        spent: num(customer.spent) + total,
      },
    });

    await tx.sale.create({
      data: {
        id,
        customerId: customer.id,
        customerName: customer.name,
        productId: product.id,
        items: draft.qty,
        subtotal,
        discount,
        total,
        status: "completed",
        payment: draft.payment,
      },
    });

    await tx.stockMovement.create({
      data: {
        type: "out",
        productId: product.id,
        productName: product.name,
        qty: draft.qty,
        ref: id,
        user: "Admin",
      },
    });
  });
}

async function updateSale(id: string, draft: SaleDraft): Promise<void> {
  const discount = checkSaleDraft(draft);

  await prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findUnique({ where: { id } });
    if (!sale) throw new StoreError("Sale not found");
    if (sale.status !== "completed") {
      throw new StoreError("Only completed sales can be edited");
    }

    const customer = await tx.customer.findUnique({
      where: { id: draft.customerId },
    });
    const product = await tx.product.findUnique({
      where: { id: draft.productId },
    });

    if (!customer || !product) {
      throw new StoreError("Select a customer and product");
    }

    await reverseSaleEffects(tx, sale);

    const restoredProduct = await tx.product.findUnique({
      where: { id: product.id },
    });
    if (!restoredProduct || restoredProduct.stock < draft.qty) {
      const available = restoredProduct?.stock ?? 0;
      throw new StoreError(
        `Only ${available} units of ${product.name} in stock`,
      );
    }

    const subtotal = num(product.price) * draft.qty;
    const total = applyDiscount(subtotal, discount);
    const stock = restoredProduct.stock - draft.qty;
    await tx.product.update({
      where: { id: product.id },
      data: { stock, status: productStatus(stock, restoredProduct.minStock) },
    });

    const restoredCustomer = await tx.customer.findUnique({
      where: { id: customer.id },
    });
    if (!restoredCustomer) {
      throw new StoreError("Select a customer and product");
    }
    await tx.customer.update({
      where: { id: customer.id },
      data: {
        orders: restoredCustomer.orders + 1,
        spent: num(restoredCustomer.spent) + total,
      },
    });

    await tx.sale.update({
      where: { id },
      data: {
        customerId: customer.id,
        customerName: customer.name,
        productId: product.id,
        items: draft.qty,
        subtotal,
        discount,
        total,
        payment: draft.payment,
      },
    });

    await tx.stockMovement.deleteMany({ where: { ref: id } });
    await tx.stockMovement.create({
      data: {
        type: "out",
        productId: product.id,
        productName: product.name,
        qty: draft.qty,
        ref: id,
        user: "Admin",
      },
    });
  });
}

async function refundSale(id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findUnique({ where: { id } });
    if (!sale || sale.status !== "completed") return;

    const product = await reverseSaleEffects(tx, sale);
    await tx.sale.update({ where: { id }, data: { status: "refunded" } });

    if (product) {
      await tx.stockMovement.create({
        data: {
          type: "in",
          productId: product.id,
          productName: product.name,
          qty: sale.items,
          ref: sale.id,
          user: "Admin",
        },
      });
    }
  });
}

async function saveCustomer(
  draft: CustomerDraft,
  id?: number | null,
): Promise<void> {
  checkShape(draft, {
    name: "string",
    email: "string",
    phone: "string",
    type: "string",
  });
  oneOf(draft.type, ["retail", "wholesale"], "customer type");
  assertValid(validateCustomer(draft, [], id));
  await prisma.$transaction(async (tx) => {
    if (id != null) {
      const previous = await tx.customer.findUnique({ where: { id } });
      await tx.customer.update({
        where: { id },
        data: {
          name: draft.name.trim(),
          email: draft.email,
          phone: draft.phone,
          type: draft.type,
        },
      });
      if (previous && previous.name !== draft.name.trim()) {
        await tx.sale.updateMany({
          where: { customerId: id },
          data: { customerName: draft.name.trim() },
        });
        await tx.warranty.updateMany({
          where: { customerId: id },
          data: { customerName: draft.name.trim() },
        });
      }
      return;
    }

    await tx.customer.create({
      data: {
        name: draft.name.trim(),
        email: draft.email,
        phone: draft.phone,
        orders: 0,
        spent: 0,
        type: draft.type,
      },
    });
  });
}

async function saveWarranty(
  draft: WarrantyDraft,
  id?: string | null,
): Promise<void> {
  checkShape(draft, { product: "string", serial: "string", customer: "string" });
  assertValid(validateWarranty(draft));
  if (id != null) {
    await saveWarrantyOnce(draft, id);
    return;
  }
  await withIdRetry(() => saveWarrantyOnce(draft, null));
}

async function saveWarrantyOnce(
  draft: WarrantyDraft,
  id?: string | null,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const product = draft.productId
      ? await tx.product.findUnique({ where: { id: draft.productId } })
      : await tx.product.findFirst({
          where: { name: { equals: draft.product, mode: "insensitive" } },
        });
    const customer = draft.customerId
      ? await tx.customer.findUnique({ where: { id: draft.customerId } })
      : await tx.customer.findFirst({
          where: { name: { equals: draft.customer, mode: "insensitive" } },
        });

    const data = {
      productId: product?.id ?? null,
      productName: product?.name ?? draft.product,
      serial: draft.serial.trim(),
      customerId: customer?.id ?? null,
      customerName: customer?.name ?? draft.customer,
    };

    if (id != null) {
      await tx.warranty.update({ where: { id }, data });
      return;
    }

    const nextId = await nextWarrantyId(tx);
    await tx.warranty.create({
      data: { id: nextId, status: "active", ...data },
    });
  });
}

async function claimWarranty(id: string): Promise<void> {
  await prisma.warranty.update({ where: { id }, data: { status: "claimed" } });
}

async function saveUser(draft: UserDraft, id?: number | null): Promise<void> {
  checkShape(draft, {
    name: "string",
    email: "string",
    role: "string",
    status: "string",
  });
  oneOf(draft.status, ["active", "inactive"], "user status");
  assertValid(validateUser(draft, [], id));
  if (id != null) {
    await prisma.user.update({
      where: { id },
      data: {
        name: draft.name,
        email: draft.email,
        role: draft.role,
        status: draft.status,
      },
    });
    return;
  }
  await prisma.user.create({
    data: {
      name: draft.name,
      email: draft.email,
      role: draft.role,
      status: draft.status,
    },
  });
}

async function toggleUserStatus(id: number): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) return;
  await prisma.user.update({
    where: { id },
    data: { status: user.status === "active" ? "inactive" : "active" },
  });
}

async function recordStock(
  type: "in" | "out",
  productId: number,
  qty: number,
  ref: string,
): Promise<void> {
  oneOf(type, ["in", "out"], "movement type");
  guard(
    typeof qty === "number" && Number.isInteger(qty),
    "Quantity must be a whole number",
  );
  guard(typeof productId === "number", "Select a product");
  if (qty <= 0) throw new StoreError("Quantity must be greater than zero");
  ref = typeof ref === "string" ? ref.trim() : "";

  await prisma.$transaction(async (tx) => {
    await assertNotSaleReference(tx, ref);
    const product = await tx.product.findUnique({ where: { id: productId } });
    if (!product) throw new StoreError("Select a product");
    if (type === "out" && product.stock < qty) {
      throw new StoreError(
        `Only ${product.stock} units of ${product.name} in stock`,
      );
    }

    const stock = product.stock + (type === "in" ? qty : -qty);
    await tx.product.update({
      where: { id: product.id },
      data: { stock, status: productStatus(stock, product.minStock) },
    });

    await tx.stockMovement.create({
      data: {
        type,
        productId: product.id,
        productName: product.name,
        qty,
        ref: ref || (type === "in" ? "MANUAL-IN" : "MANUAL-OUT"),
        user: "Admin",
      },
    });
  });
}

async function updateStockMovement(
  id: number,
  draft: StockMovementDraft,
): Promise<void> {
  checkShape(draft, {
    type: "string",
    productId: "number",
    qty: "number",
    ref: "string",
    user: "string",
  });
  oneOf(draft.type, ["in", "out"], "movement type");
  guard(Number.isInteger(draft.qty), "Quantity must be a whole number");
  if (draft.qty <= 0) {
    throw new StoreError("Quantity must be greater than zero");
  }

  await prisma.$transaction(async (tx) => {
    const movement = await tx.stockMovement.findUnique({ where: { id } });
    if (!movement) throw new StoreError("Stock movement not found");
    await assertNotSaleManaged(tx, movement.ref);
    await assertNotSaleReference(tx, draft.ref);

    const product = await tx.product.findUnique({
      where: { id: draft.productId },
    });
    if (!product) throw new StoreError("Select a product");

    const oldProduct = movement.productId
      ? await tx.product.findUnique({ where: { id: movement.productId } })
      : null;
    const oldEffect = movement.type === "in" ? movement.qty : -movement.qty;
    const newEffect = draft.type === "in" ? draft.qty : -draft.qty;

    if (oldProduct && oldProduct.id === product.id) {
      const stock = oldProduct.stock - oldEffect + newEffect;
      if (stock < 0) {
        throw new StoreError(
          `Only ${Math.max(oldProduct.stock - oldEffect, 0)} units of ${product.name} in stock`,
        );
      }
      await tx.product.update({
        where: { id: product.id },
        data: { stock, status: productStatus(stock, product.minStock) },
      });
    } else {
      if (oldProduct) {
        const stock = oldProduct.stock - oldEffect;
        if (stock < 0) {
          throw new StoreError(
            `Only ${Math.max(oldProduct.stock, 0)} units of ${oldProduct.name} in stock`,
          );
        }
        await tx.product.update({
          where: { id: oldProduct.id },
          data: { stock, status: productStatus(stock, oldProduct.minStock) },
        });
      }

      const stock = product.stock + newEffect;
      if (stock < 0) {
        throw new StoreError(
          `Only ${product.stock} units of ${product.name} in stock`,
        );
      }
      await tx.product.update({
        where: { id: product.id },
        data: { stock, status: productStatus(stock, product.minStock) },
      });
    }

    await tx.stockMovement.update({
      where: { id },
      data: {
        type: draft.type,
        productId: product.id,
        productName: product.name,
        qty: draft.qty,
        ref: draft.ref || (draft.type === "in" ? "MANUAL-IN" : "MANUAL-OUT"),
        user: draft.user || "Admin",
      },
    });
  });
}

async function deleteStockMovement(id: number): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const movement = await tx.stockMovement.findUnique({ where: { id } });
    if (!movement) return;
    await assertNotSaleManaged(tx, movement.ref);

    if (movement.productId) {
      const product = await tx.product.findUnique({
        where: { id: movement.productId },
      });
      if (product) {
        const stock =
          product.stock +
          (movement.type === "in" ? -movement.qty : movement.qty);
        if (stock < 0) {
          throw new StoreError(
            `Cannot delete: ${product.name} would drop below zero stock`,
          );
        }
        await tx.product.update({
          where: { id: product.id },
          data: { stock, status: productStatus(stock, product.minStock) },
        });
      }
    }

    await tx.stockMovement.delete({ where: { id } });
  });
}

export async function handleStoreAction(
  action: string,
  payload: Record<string, unknown>,
): Promise<void> {
  switch (action) {
    case "deleteRecord":
      await deleteRecord(
        payload.collection as CollectionKey,
        payload.id as number | string,
      );
      return;
    case "saveProduct":
      await saveProduct(
        payload.draft as ProductDraft,
        payload.id as number | null | undefined,
      );
      return;
    case "saveCategory":
      await saveCategory(
        payload.draft as CategoryDraft,
        payload.id as number | null | undefined,
      );
      return;
    case "saveSupplier":
      await saveSupplier(
        payload.draft as SupplierDraft,
        payload.id as number | null | undefined,
      );
      return;
    case "createSale":
      await createSale(payload.draft as SaleDraft);
      return;
    case "updateSale":
      await updateSale(payload.id as string, payload.draft as SaleDraft);
      return;
    case "refundSale":
      await refundSale(payload.id as string);
      return;
    case "deleteSale":
      await prisma.$transaction((tx) => deleteSale(tx, payload.id as string));
      return;
    case "saveCustomer":
      await saveCustomer(
        payload.draft as CustomerDraft,
        payload.id as number | null | undefined,
      );
      return;
    case "saveWarranty":
      await saveWarranty(
        payload.draft as WarrantyDraft,
        payload.id as string | null | undefined,
      );
      return;
    case "claimWarranty":
      await claimWarranty(payload.id as string);
      return;
    case "saveUser":
      await saveUser(
        payload.draft as UserDraft,
        payload.id as number | null | undefined,
      );
      return;
    case "toggleUserStatus":
      await toggleUserStatus(payload.id as number);
      return;
    case "recordStock":
      await recordStock(
        payload.type as "in" | "out",
        payload.productId as number,
        payload.qty as number,
        payload.ref as string,
      );
      return;
    case "updateStockMovement":
      await updateStockMovement(
        payload.id as number,
        payload.draft as StockMovementDraft,
      );
      return;
    case "deleteStockMovement":
      await deleteStockMovement(payload.id as number);
      return;
    default:
      throw new StoreError(`Unknown action: ${action}`);
  }
}
