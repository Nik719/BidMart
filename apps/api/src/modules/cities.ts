import { Router } from 'express'
import { z } from 'zod'
import { notFound } from '../lib/errors'
import { requireAuth, requireRole } from '../middleware/auth'
import { body } from '../middleware/validate'
import { City } from '../models'

export const citiesRouter = Router()

citiesRouter.get('/', async (_req, res) => {
  const cities = await City.find({ active: true }).sort({ name: 1 })
  res.json({ items: cities })
})

citiesRouter.get('/:id', async (req, res) => {
  const city = await City.findById(req.params.id)
  if (!city) throw notFound('City')
  res.json(city)
})

/** Admin: create or update a city. A city stays hidden from users until `active` is true. */
export const adminCitiesRouter = Router()

const citySchema = z.object({
  name: z.string().min(2).max(60),
  state: z.string().min(2).max(60),
  areas: z.array(z.string().min(2).max(60)).max(500).default([]),
  pincodePrefixes: z.array(z.string().regex(/^\d{3}$/)).max(50).default([]),
  active: z.boolean().default(false),
})

adminCitiesRouter.put('/:id', requireAuth, requireRole('admin'), body(citySchema), async (req, res) => {
  const id = z.string().regex(/^[a-z][a-z-]{1,40}$/, 'City id is a lowercase slug, e.g. new-delhi').parse(req.params.id)
  const city = await City.findByIdAndUpdate(id, { $set: req.body }, { upsert: true, returnDocument: 'after', runValidators: true })
  res.json(city)
})

export async function assertActiveCity(id: string) {
  const city = await City.findOne({ _id: id, active: true })
  if (!city) throw notFound('City')
  return city
}
