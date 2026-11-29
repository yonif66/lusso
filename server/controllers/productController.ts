import type { Request, Response } from 'express';
import { productService } from '../services/productService.ts';
import { AppError, sendSuccess } from '../types/domain.ts';

export const productController = {
  async listCategories(_req: Request, res: Response): Promise<void> {
    const categories = await productService.listCategories();
    sendSuccess(res, categories, 200);
  },

  async listProducts(req: Request, res: Response): Promise<void> {
    const category =
      typeof req.query.category === 'string' ? req.query.category : undefined;
    const searchQuery =
      typeof req.query.q === 'string'
        ? req.query.q
        : typeof req.query.search === 'string'
          ? req.query.search
          : undefined;

    const products = await productService.listProducts({ category, searchQuery });
    sendSuccess(res, products, 200);
  },

  async listProductsByCategory(req: Request, res: Response): Promise<void> {
    const categoryId = String(req.params.categoryId || '').trim();
    if (!categoryId) {
      throw new AppError(400, 'INVALID_CATEGORY_ID', 'Category identifier is required.');
    }
    const products = await productService.listProductsByCategory(categoryId);
    sendSuccess(res, products, 200);
  },

  async getProduct(req: Request, res: Response): Promise<void> {
    const idOrSlug = String(req.params.id || '').trim();
    if (!idOrSlug) {
      throw new AppError(400, 'INVALID_PRODUCT_ID', 'Product identifier is required.');
    }
    const product = await productService.getProduct(idOrSlug);
    sendSuccess(res, product, 200);
  },

  async uploadProductImage(req: Request, res: Response): Promise<void> {
    if (!req.authUser) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const productId = String(req.params.id || '').trim();
    if (!productId) {
      throw new AppError(400, 'INVALID_PRODUCT_ID', 'Product ID is required.');
    }
    const file = req.file;
    if (!file) {
      throw new AppError(400, 'IMAGE_FILE_REQUIRED', 'Please attach an image file under field "image".');
    }

    const altText =
      typeof req.body?.altText === 'string' ? req.body.altText : undefined;
    const isPrimary =
      req.body?.isPrimary === 'false' || req.body?.isPrimary === false ? false : true;

    const saved = await productService.uploadProductImage({
      productId,
      fileBuffer: file.buffer,
      mimeType: file.mimetype,
      originalName: file.originalname,
      altText,
      isPrimary,
      actorUserId: req.authUser.id,
    });

    sendSuccess(res, saved, 201);
  },
};
