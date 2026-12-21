import { z } from 'zod'
import { send } from '../utils/http.js'
import { Project, User } from '../models/index.js'
export const pageFields = {
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  q: z.string().trim().max(80).default(''),
}
export function parameters(req, extra = {}) {
  const p = z.strictObject({ ...pageFields, ...extra }).parse(req.query)
  // Queries are literal, never user-provided regular expressions.
  if (p.q) p.regex = new RegExp(p.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
  return p
}
export function names(regex) {
  return User.find({ name: regex }).maxTimeMS(4000).distinct('_id')
}
export function titles(regex) {
  return Project.find({ title: regex }).maxTimeMS(4000).distinct('_id')
}
export async function page(res, query, { page, limit }, extra = {}) {
  const [items, total] = await Promise.all([
    query
      .skip((page - 1) * limit)
      .limit(limit)
      .lean()
      .maxTimeMS(5000),
    query.model.countDocuments(query.getFilter()).maxTimeMS(5000),
  ])
  send(res, { items, page, limit, total, ...extra })
}
