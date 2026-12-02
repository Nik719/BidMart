import type { UserDoc } from '../models'

/** What anyone can see about a user (seller card, reviews). No phone, address or payout details. */
export function publicUser(u: UserDoc) {
  return {
    id: u.id as string,
    name: u.name,
    city: u.city,
    area: u.area,
    phoneVerified: true,
    kycVerified: u.kyc?.status === 'verified',
    joinedAt: (u as unknown as { createdAt: Date }).createdAt,
    rating: u.rating,
    ratingCount: u.ratingCount,
    salesCount: u.salesCount,
    replyMins: u.replyMins,
  }
}

/** The signed-in user's own profile: the web app's `User` shape plus private fields. */
export function selfUser(u: UserDoc) {
  return {
    ...publicUser(u),
    phone: u.phone,
    address: u.address,
    bankAdded: !!u.payout?.method,
    payout: u.payout?.method ? { method: u.payout.method, masked: u.payout.masked } : undefined,
    kyc: { status: u.kyc?.status ?? 'none', reason: u.kyc?.reason ?? undefined },
    roles: u.roles,
    opsCities: u.opsCities,
    isAdmin: u.roles.includes('ops') || u.roles.includes('admin'),
  }
}
