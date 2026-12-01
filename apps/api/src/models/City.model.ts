import { Schema, model } from 'mongoose'
import type { InferSchemaType } from 'mongoose'
import { baseOptions } from './options'

/**
 * A launch city. The slug (`bengaluru`, `patna`, ...) is the primary key and is stored on every
 * user, listing, order, NGO and donation, so each city's marketplace and ops queue can be queried
 * on its own and later sharded by city if one database is no longer enough.
 */
const citySchema = new Schema(
  {
    _id: { type: String, required: true, match: /^[a-z][a-z-]*$/ },
    name: { type: String, required: true },
    state: { type: String, required: true },
    areas: { type: [String], default: [] },
    // First three digits of the city's pincodes; used to reject listings from outside the city.
    pincodePrefixes: { type: [String], default: [] },
    active: { type: Boolean, default: false, index: true },
  },
  baseOptions,
)

export type CityDoc = InferSchemaType<typeof citySchema> & { _id: string }
export const City = model('City', citySchema)
