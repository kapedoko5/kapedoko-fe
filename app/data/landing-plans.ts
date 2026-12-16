// Fallback for the landing plan cards when get_plan_catalog() cannot load.
// Mirrors the seeded Pro and Chain rows in db/20261215_plan_subscriptions_pioneer.sql
// (monthly_price null = "Coming soon"). The live catalog wins whenever it loads.
import type { PlanTier } from '~/utils/plans'

export const LANDING_PLAN_CODES = ['pro', 'chain'] as const

export const LANDING_FALLBACK_PLAN_TIERS: PlanTier[] = [
  {
    code: 'pro',
    label: 'Pro',
    monthlyPrice: null,
    currency: 'PHP',
    features: {
      analytics_basic: true,
      analytics_full: true,
      analytics: true,
      analytics_cross_branch: false,
      card_branding: true,
      multi_branch_card: false,
      priority_search: true,
      pro_pin: true,
      theme: true,
      ad_poster: true,
      featured_photos: true,
      qr_poster: true,
    },
    limits: { stamp_cards: 5, cashier_seats: 3, gallery_photos: 8, monthly_redemptions: null },
    sortOrder: 20,
  },
  {
    code: 'chain',
    label: 'Chain',
    monthlyPrice: null,
    currency: 'PHP',
    features: {
      analytics_basic: true,
      analytics_full: true,
      analytics: true,
      analytics_cross_branch: true,
      card_branding: true,
      multi_branch_card: true,
      priority_search: true,
      pro_pin: true,
      theme: true,
      ad_poster: true,
      featured_photos: true,
      qr_poster: true,
    },
    limits: { stamp_cards: null, cashier_seats: null, gallery_photos: 8, monthly_redemptions: null },
    sortOrder: 30,
  },
]
