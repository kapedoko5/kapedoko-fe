/**
 * Stamp cards (cafe loyalty). Row shapes mirror db/20261212_loyalty_cards.sql;
 * RPC shapes mirror db/20261213_loyalty_rpcs.sql and 20261213_loyalty_rpcs_admin.sql.
 * Users see "Stamp card"; code uses the loyalty_ namespace.
 */

export type LoyaltyRewardMode = 'milestones' | 'completion'
/** 'inactive': switched off by a plan downgrade (plan_inactive_at); data and stamps are kept. */
export type LoyaltyCardState = 'live' | 'scheduled' | 'inactive' | 'ended'
export type LoyaltyEnrollmentStatus = 'active' | 'completed' | 'expired'
export type LoyaltyStampEventKind = 'stamp' | 'undo' | 'admin_adjust'
export type LoyaltyVoucherStatus = 'issued' | 'redeemed' | 'void'
/** Wallet adds `expired` for issued vouchers past `expires_at`. */
export type LoyaltyWalletVoucherStatus = LoyaltyVoucherStatus | 'expired'
export type LoyaltyShopScope = 'one' | 'several' | 'all'
export type CounterRole = 'owner' | 'staff'

/** `public.loyalty_cards` */
export type LoyaltyCardRow = {
  id: string
  created_by: string | null
  name: string
  event_label: string | null
  terms: string | null
  /** Storage key under `stamp-cards/<uid>/`. */
  background_key: string | null
  text_hex: string
  accent_hex: string
  scrim: boolean
  total_stamps: number
  reward_mode: LoyaltyRewardMode
  max_stamps_per_visit: number
  repeatable: boolean
  voucher_grace_days: number
  starts_at: string
  ends_at: string
  enabled: boolean
  cancelled_at: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

/**
 * Columns anon / authenticated may select on `loyalty_cards` (column grant):
 * everything but created_by / updated_by.
 */
export type LoyaltyCardPublicRow = Omit<LoyaltyCardRow, 'created_by' | 'updated_by'>

/** Card as RPCs return it (`loyalty_card_json`): no created_by / updated_by, plus derived state. */
export type LoyaltyCardJson = Omit<LoyaltyCardRow, 'created_by' | 'updated_by'> & {
  state: LoyaltyCardState
}

/** `public.loyalty_card_shops` */
export type LoyaltyCardShopRow = {
  card_id: string
  shop_id: string
  created_at: string
}

/** `public.loyalty_rewards` */
export type LoyaltyRewardRow = {
  id: string
  card_id: string
  at_stamp: number
  title: string
  details: string | null
  created_at: string
  updated_at: string
}

/** Reward as RPCs return it. */
export type LoyaltyReward = {
  id: string
  at_stamp: number
  title: string
  details: string | null
}

/** Minimal reward shape the pure helpers need. */
export type LoyaltyRewardLike = {
  at_stamp: number
  title: string
}

export type LoyaltyNextReward = {
  id: string
  at_stamp: number
  title: string
}

/** `public.loyalty_enrollments` (customer reads own rows; admins all). */
export type LoyaltyEnrollmentRow = {
  id: string
  card_id: string
  customer_id: string
  cycle: number
  stamps: number
  qr_token: string
  short_code: string
  status: LoyaltyEnrollmentStatus
  last_stamped_at: string | null
  created_at: string
  updated_at: string
  completed_at: string | null
  archived_at: string | null
}

/** `public.loyalty_stamp_events` (owners of the card's cafes, admins). */
export type LoyaltyStampEventRow = {
  id: string
  enrollment_id: string
  shop_id: string | null
  staff_id: string | null
  delta: number
  kind: LoyaltyStampEventKind
  stamps_after: number
  idempotency_key: string | null
  undo_of: string | null
  note: string | null
  created_at: string
}

/** `public.loyalty_vouchers` (customer reads own rows; admins all). */
export type LoyaltyVoucherRow = {
  id: string
  enrollment_id: string
  reward_id: string | null
  issued_event_id: string | null
  at_stamp: number
  title_snapshot: string
  details_snapshot: string | null
  token: string
  short_code: string
  status: LoyaltyVoucherStatus
  issued_at: string
  expires_at: string
  redeemed_at: string | null
  redeemed_by: string | null
  redeemed_shop_id: string | null
  voided_at: string | null
  voided_by: string | null
  void_reason: string | null
}

// --- Owner ---

/** Draft the owner / admin form edits. Dates are ISO strings. */
export type LoyaltyCardDraft = {
  id?: string | null
  name: string
  eventLabel: string
  terms: string
  backgroundKey: string | null
  textHex: string
  accentHex: string
  scrim: boolean
  totalStamps: number
  rewardMode: LoyaltyRewardMode
  maxStampsPerVisit: number
  repeatable: boolean
  voucherGraceDays: number
  startsAt: string
  endsAt: string
  rewards: LoyaltyRewardDraft[]
}

export type LoyaltyRewardDraft = {
  atStamp: number
  title: string
  details: string
}

export type LoyaltyCardField =
  | 'name'
  | 'eventLabel'
  | 'terms'
  | 'textHex'
  | 'accentHex'
  | 'totalStamps'
  | 'maxStampsPerVisit'
  | 'voucherGraceDays'
  | 'window'
  | 'rewards'

/** Fields frozen once a customer joins (server lock rule). */
export type LoyaltyLockedField = 'totalStamps' | 'rewardMode' | 'rewardStamps' | 'startsAt'

/** `p_card` for save_owner_loyalty_card / admin_save_loyalty_card. */
export type LoyaltyCardPayload = {
  id?: string
  name: string
  event_label: string | null
  terms: string | null
  background_key: string | null
  text_hex: string
  accent_hex: string
  scrim: boolean
  total_stamps: number
  reward_mode: LoyaltyRewardMode
  max_stamps_per_visit: number
  repeatable: boolean
  voucher_grace_days: number
  starts_at: string
  ends_at: string
  /** Admin only; ignored for owners. */
  enabled?: boolean
}

/** `p_rewards` element. */
export type LoyaltyRewardPayload = {
  at_stamp: number
  title: string
  details: string | null
}

export type OwnerLoyaltyCardShop = {
  id: string
  name: string
  owned: boolean
  stamps: number
  redeemed: number
}

export type OwnerLoyaltyCardStats = {
  holders: number
  active_holders: number
  completed: number
  stamps_given: number
  vouchers_issued: number
  vouchers_redeemed: number
}

/** One element of `list_my_loyalty_cards()`. */
export type OwnerLoyaltyCard = LoyaltyCardJson & {
  can_edit: boolean
  /** True once any customer joined (lock rule applies). */
  locked: boolean
  rewards: LoyaltyReward[]
  shops: OwnerLoyaltyCardShop[]
  stats: OwnerLoyaltyCardStats
}

// --- Staff ---

/** `create_staff_invite()` result. The token is shown once. */
export type StaffInviteCreated = {
  id: string
  token: string
  shop_ids: string[]
  expires_at: string
}

export type StaffInviteState = 'open' | 'used' | 'expired' | 'revoked'

/** Row of `list_my_staff_invites()`. */
export type StaffInviteRow = {
  id: string
  shop_ids: string[]
  shop_names: string[]
  created_at: string
  expires_at: string
  used_at: string | null
  used_by_name: string | null
  revoked_at: string | null
  state: StaffInviteState
}

/** Row of `list_shop_staff()`. */
export type ShopStaffRow = {
  shop_id: string
  shop_name: string
  user_id: string
  display_name: string
  created_at: string
}

/** `accept_staff_invite()` result. */
export type StaffInviteAccepted = {
  shop_ids: string[]
  shop_names: string[]
}

/** Row of `list_my_counter_shops()`. */
export type CounterShop = {
  shop_id: string
  shop_name: string
  logo_object_key: string | null
  role: CounterRole
}

// --- Customer ---

/** `join_loyalty_card()` result. */
export type LoyaltyJoinResult = {
  enrollment_id: string
  card_id: string
  cycle: number
  stamps: number
  total_stamps: number
  already_joined: boolean
}

export type LoyaltyWalletEnrollment = Pick<
  LoyaltyEnrollmentRow,
  | 'id'
  | 'card_id'
  | 'cycle'
  | 'stamps'
  | 'qr_token'
  | 'short_code'
  | 'status'
  | 'created_at'
  | 'completed_at'
  | 'archived_at'
  | 'last_stamped_at'
>

export type LoyaltyWalletShop = {
  id: string
  name: string
  logo_object_key: string | null
}

export type LoyaltyWalletVoucher = {
  id: string
  reward_id: string | null
  at_stamp: number
  title: string
  details: string | null
  status: LoyaltyWalletVoucherStatus
  /** Only while the voucher can still be used. */
  token: string | null
  short_code: string | null
  issued_at: string
  expires_at: string
  redeemed_at: string | null
  redeemed_shop_id: string | null
  redeemed_shop_name: string | null
}

/** One element of `list_my_wallet()`. */
export type LoyaltyWalletItem = {
  enrollment: LoyaltyWalletEnrollment
  card: LoyaltyCardJson
  shops: LoyaltyWalletShop[]
  rewards: LoyaltyReward[]
  vouchers: LoyaltyWalletVoucher[]
}

// --- Counter ---

/**
 * `visit_limit`: the customer already got max_stamps_per_visit stamps on this
 * card in the last 30 minutes. Another cafe's card is never a reason: the
 * server answers `not_found`, exactly as for a code that doesn't exist.
 */
export type CounterCardReason = 'own_card' | 'card_not_live' | 'completed' | 'visit_limit'
/** `not_found` only comes from redeem_loyalty_voucher (unknown code or another cafe's voucher). */
export type CounterVoucherReason = 'not_found' | 'own_voucher' | 'redeemed' | 'void' | 'expired'

export type CounterCardSummary = {
  id: string
  name: string
  event_label: string | null
  total_stamps: number
  max_stamps_per_visit: number
  text_hex: string
  accent_hex: string
  background_key: string | null
  scrim: boolean
  state: LoyaltyCardState
}

export type CounterCardLookup = {
  kind: 'card'
  ok: boolean
  reason: CounterCardReason | null
  enrollment_id: string
  /** First name + last initial, e.g. "Juan D.". */
  customer_name: string
  card: CounterCardSummary
  cycle: number
  stamps: number
  remaining: number
  /** Stamps this visit can still take: per-visit allowance left in the 30-minute window, capped by remaining. */
  max_now: number
  next_reward: LoyaltyNextReward | null
  /** Set only when stamped within the last 10 minutes. */
  last_stamped_at: string | null
}

export type CounterVoucherLookup = {
  kind: 'voucher'
  ok: boolean
  reason: Exclude<CounterVoucherReason, 'not_found'> | null
  voucher_id: string
  customer_name: string
  card_name: string
  at_stamp: number
  title: string
  details: string | null
  status: LoyaltyVoucherStatus
  expires_at: string
  redeemed_at: string | null
  redeemed_shop_name: string | null
}

/** Nothing found, or another cafe's card or voucher (the server does not say which). */
export type CounterUnknownLookup = {
  kind: 'unknown'
  ok: false
  reason: 'not_found'
}

export type CounterLookupResult =
  | CounterCardLookup
  | CounterVoucherLookup
  | CounterUnknownLookup

export type CounterUnlockedVoucher = {
  voucher_id: string
  at_stamp: number
  title: string
  details: string | null
  status: LoyaltyVoucherStatus
  expires_at: string
}

/** `add_loyalty_stamps()` / `undo_loyalty_stamps()` / `admin_adjust_stamps()` result. */
export type LoyaltyStampResult = {
  event_id: string
  enrollment_id: string
  card_id: string
  card_name: string
  customer_name: string
  cycle: number
  delta: number
  stamps_before: number
  /** Stamps right after this event. */
  stamps: number
  /** Stamps on the enrollment now (differs after an undo). */
  current_stamps: number
  total_stamps: number
  completed: boolean
  /** New cycle opened when this event filled a repeatable card. */
  next_enrollment_id: string | null
  unlocked: CounterUnlockedVoucher[]
  next_reward: LoyaltyNextReward | null
  undo_until: string
  undone: boolean
  /** add_loyalty_stamps only. */
  replayed?: boolean
  /** undo_loyalty_stamps only. */
  undo_event_id?: string
  voided_vouchers?: number
}

export type LoyaltyRedeemSuccess = {
  ok: true
  replayed: boolean
  voucher_id: string
  title: string
  details: string | null
  customer_name: string
  card_name: string
  redeemed_at: string
  shop_id: string
  shop_name: string
  /** Soft monthly redemption cap on the cafe's plan; limit null = unlimited. */
  plan_redemptions?: { used: number; limit: number | null; near_pct: number; state: string }
}

export type LoyaltyRedeemRefused = {
  ok: false
  reason: CounterVoucherReason
  /** Absent for not_found. */
  voucher_id?: string
  title?: string
  card_name?: string
  expires_at?: string
  redeemed_at?: string | null
  redeemed_shop_name?: string | null
}

/** `redeem_loyalty_voucher()` result. */
export type LoyaltyRedeemResult = LoyaltyRedeemSuccess | LoyaltyRedeemRefused

// --- Admin ---

/** `admin_delete_loyalty_card()` result. */
export type AdminLoyaltyDeleteResult = {
  deleted: true
  card_id: string
  customers: number
  enrollments: number
  open_vouchers: number
}

// --- QR ---

export type LoyaltyQrPayload =
  | { kind: 'card'; token: string }
  | { kind: 'voucher'; token: string }
  | { kind: 'code'; code: string }

// --- Wallet layout ---

export type LoyaltyStampSlot = {
  /** 1-based stamp number. */
  index: number
  filled: boolean
  /** Reward title when a reward sits on this stamp. */
  milestone: string | null
}
