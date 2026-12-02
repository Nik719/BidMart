import { Router } from 'express'
import { notFound } from '../lib/errors'
import { publicUser } from '../lib/serialize'
import { Review, User } from '../models'

export const usersRouter = Router()

usersRouter.get('/:id', async (req, res) => {
  const u = await User.findById(req.params.id)
  if (!u) throw notFound('User')
  res.json(publicUser(u))
})

usersRouter.get('/:id/reviews', async (req, res) => {
  const reviews = await Review.find({ sellerId: req.params.id }).sort({ createdAt: -1 }).limit(50).populate('buyerId', 'name')
  res.json({ items: reviews })
})
