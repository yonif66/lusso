import { env, IS_SUPABASE_CONFIGURED } from '../config/env.ts';
import { getSupabaseAdmin } from '../config/supabase.ts';
import { getStore } from '../db/index.ts';
import type {
  CreateCategoryInput,
  CreateProductInput,
  UpdateCategoryInput,
  UpdateProductInput,
} from '../db/types.ts';
import {
  AppError,
  type CategoryRecord,
  type ProductImageRecord,
  type ProductRecord,
} from '../types/domain.ts';

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

export interface VerifiedImageFormat {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  extension: '.jpg' | '.png' | '.webp';
}

export function detectValidatedImageFormat(
  fileBuffer: Buffer,
  declaredMimeType: string
): VerifiedImageFormat {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(declaredMimeType)) {
    throw new AppError(
      400,
      'INVALID_IMAGE_TYPE',
      'Only JPEG, PNG, and WebP images are permitted.'
    );
  }

  if (fileBuffer.byteLength < 8 || fileBuffer.byteLength > MAX_IMAGE_SIZE_BYTES) {
    throw new AppError(
      400,
      'INVALID_IMAGE_SIZE',
      'Image must be a valid non-empty file under 5 MB.'
    );
  }

  // JPEG: FF D8 FF
  const isJpeg =
    fileBuffer[0] === 0xff && fileBuffer[1] === 0xd8 && fileBuffer[2] === 0xff;
  if (isJpeg && declaredMimeType === 'image/jpeg') {
    return { mimeType: 'image/jpeg', extension: '.jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  const isPng =
    fileBuffer[0] === 0x89 &&
    fileBuffer[1] === 0x50 &&
    fileBuffer[2] === 0x4e &&
    fileBuffer[3] === 0x47 &&
    fileBuffer[4] === 0x0d &&
    fileBuffer[5] === 0x0a &&
    fileBuffer[6] === 0x1a &&
    fileBuffer[7] === 0x0a;
  if (isPng && declaredMimeType === 'image/png') {
    return { mimeType: 'image/png', extension: '.png' };
  }

  // WebP: RIFF....WEBP
  const isWebp =
    fileBuffer.byteLength >= 12 &&
    fileBuffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    fileBuffer.subarray(8, 12).toString('ascii') === 'WEBP';
  if (isWebp && declaredMimeType === 'image/webp') {
    return { mimeType: 'image/webp', extension: '.webp' };
  }

  throw new AppError(
    400,
    'INVALID_IMAGE_SIGNATURE',
    'Uploaded file contents do not match a valid JPEG, PNG, or WebP image.'
  );
}

async function uploadImageToStorage(params: {
  storagePath: string;
  fileBuffer: Buffer;
  mimeType: string;
}): Promise<string> {
  const verified = detectValidatedImageFormat(params.fileBuffer, params.mimeType);

  if (IS_SUPABASE_CONFIGURED) {
    const admin = getSupabaseAdmin();
    if (!admin) {
      throw new AppError(503, 'STORAGE_UNAVAILABLE', 'Supabase storage is not configured.');
    }

    const { error: uploadErr } = await admin.storage
      .from(env.storageProductBucket)
      .upload(params.storagePath, params.fileBuffer, {
        contentType: verified.mimeType,
        upsert: false,
      });

    if (uploadErr) {
      throw new AppError(
        500,
        'STORAGE_UPLOAD_FAILED',
        `Unable to upload image: ${uploadErr.message}`
      );
    }

    const { data: pubData } = admin.storage
      .from(env.storageProductBucket)
      .getPublicUrl(params.storagePath);
    return pubData.publicUrl;
  }

  return `data:${verified.mimeType};base64,${params.fileBuffer.toString('base64')}`;
}

export const productService = {
  async listCategories(includeInactive = false): Promise<CategoryRecord[]> {
    return getStore().listCategories(includeInactive);
  },

  async createCategory(input: CreateCategoryInput, actorUserId: string): Promise<CategoryRecord> {
    return getStore().createCategory(input, actorUserId);
  },

  async updateCategory(
    id: string,
    input: UpdateCategoryInput,
    actorUserId: string
  ): Promise<CategoryRecord> {
    return getStore().updateCategory(id, input, actorUserId);
  },

  async deleteCategory(id: string, actorUserId: string): Promise<void> {
    return getStore().deleteCategory(id, actorUserId);
  },

  async uploadCategoryImage(params: {
    categoryId: string;
    fileBuffer: Buffer;
    mimeType: string;
    originalName: string;
    actorUserId: string;
  }): Promise<CategoryRecord> {
    const store = getStore();
    const categories = await store.listCategories(true);
    const category = categories.find((c) => c.id === params.categoryId);
    if (!category) {
      throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category was not found.');
    }

    const verified = detectValidatedImageFormat(params.fileBuffer, params.mimeType);
    const safeSlug = category.slug.replace(/[^a-z0-9-]/gi, '-').toLowerCase() || 'category';
    const storagePath = `categories/${category.id}/${Date.now()}-${safeSlug}${verified.extension}`;
    const publicUrl = await uploadImageToStorage({
      storagePath,
      fileBuffer: params.fileBuffer,
      mimeType: verified.mimeType,
    });

    const updated = await store.updateCategory(
      category.id,
      { imageUrl: publicUrl },
      params.actorUserId
    );
    await store.logActivity({
      actorUserId: params.actorUserId,
      action: 'category.image_uploaded',
      entityType: 'category',
      entityId: category.id,
      metadata: { storagePath },
    });
    return updated;
  },

  async listProducts(filters?: {
    category?: string;
    searchQuery?: string;
    includeArchived?: boolean;
  }): Promise<ProductRecord[]> {
    return getStore().listProducts(filters);
  },

  async listProductsByCategory(categoryId: string): Promise<ProductRecord[]> {
    return getStore().listProductsByCategoryId(categoryId);
  },

  async getProduct(idOrSlug: string): Promise<ProductRecord> {
    const product = await getStore().getProductByIdOrSlug(idOrSlug);
    if (!product) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Requested product was not found.');
    }
    return product;
  },

  async createProduct(input: CreateProductInput, actorUserId: string): Promise<ProductRecord> {
    return getStore().createProduct(input, actorUserId);
  },

  async updateProduct(
    id: string,
    input: UpdateProductInput,
    actorUserId: string
  ): Promise<ProductRecord> {
    return getStore().updateProduct(id, input, actorUserId);
  },

  async archiveOrDeleteProduct(
    id: string,
    mode: 'archive' | 'delete',
    actorUserId: string
  ): Promise<{ archived: boolean; deleted: boolean }> {
    return getStore().archiveOrDeleteProduct(id, mode, actorUserId);
  },

  async uploadProductImage(params: {
    productId: string;
    fileBuffer: Buffer;
    mimeType: string;
    originalName: string;
    altText?: string;
    isPrimary?: boolean;
    actorUserId: string;
  }): Promise<ProductImageRecord> {
    const store = getStore();
    const product = await store.getProductByIdOrSlug(params.productId);
    if (!product) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Target product was not found.');
    }

    const verified = detectValidatedImageFormat(params.fileBuffer, params.mimeType);
    const safeSlug = product.slug.replace(/[^a-z0-9-]/gi, '-').toLowerCase() || 'product';
    const storagePath = `products/${product.id}/${Date.now()}-${safeSlug}${verified.extension}`;
    const publicUrl = await uploadImageToStorage({
      storagePath,
      fileBuffer: params.fileBuffer,
      mimeType: verified.mimeType,
    });

    const imageRecord = await store.attachProductImage({
      productId: product.id,
      storagePath,
      publicUrl,
      altText: params.altText?.trim() || product.name,
      isPrimary: params.isPrimary ?? true,
    });

    await store.logActivity({
      actorUserId: params.actorUserId,
      action: 'product.image_uploaded',
      entityType: 'product',
      entityId: product.id,
      metadata: {
        storagePath,
        isPrimary: imageRecord.isPrimary,
      },
    });

    return imageRecord;
  },
};
