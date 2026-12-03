import mongoose from 'mongoose';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../utils/constants.js';

/** True when the user owns the resource or is an admin. */
export function isOwnerOrAdmin(user, ownerId) {
  if (!user) return false;
  if (user.role === ROLES.ADMIN) return true;
  return Boolean(ownerId) && ownerId.toString() === user._id.toString();
}

/**
 * Loads a document by route param and verifies the current user owns it
 * (or is an admin). The loaded document is exposed as `req.resource`.
 *
 * @example
 * router.put('/:id', authenticate, checkOwnership(Post, { resourceName: 'Post' }), updatePost);
 */
export const checkOwnership = (
  Model,
  { param = 'id', ownerField = 'author', resourceName = 'Resource', allowAdmin = true } = {},
) =>
  asyncHandler(async (req, res, next) => {
    const id = req.params[param];
    if (!mongoose.isValidObjectId(id)) {
      throw ApiError.badRequest(`Invalid ${resourceName.toLowerCase()} id`);
    }

    const doc = await Model.findById(id);
    if (!doc) throw ApiError.notFound(`${resourceName} not found`);

    const isOwner = doc[ownerField]?.toString() === req.user?._id.toString();
    const allowed = allowAdmin ? isOwnerOrAdmin(req.user, doc[ownerField]) : isOwner;
    if (!allowed) {
      throw ApiError.forbidden(`You can only modify your own ${resourceName.toLowerCase()}s`);
    }

    req.resource = doc;
    next();
  });
