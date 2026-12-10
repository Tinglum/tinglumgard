import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { supabaseAdmin } from '@/lib/supabase/server';
import { randomBytes } from 'crypto';
import { logError } from '@/lib/logger';
import {
  isPigAmbassadorCode,
  PIG_AMBASSADOR_MAX_FRIENDS,
  PIG_AMBASSADOR_PREFIX,
  PIG_AMBASSADOR_REWARD_NOK,
  qualifyingPigReferrals,
} from '@/lib/pig-campaign';

function normalizeNorwegianPhone(phone?: string | null): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return String(phone || '').trim();
  return digits.replace(/^(?:0047|47)(?=\d{8}$)/, '');
}

function phoneLookupVariants(phone?: string | null): string[] {
  const raw = String(phone || '').trim();
  const normalized = normalizeNorwegianPhone(raw);
  const set = new Set<string>();
  if (raw) set.add(raw);
  if (normalized) {
    set.add(normalized);
    if (/^\d{8}$/.test(normalized)) {
      set.add(`+47${normalized}`);
      set.add(`47${normalized}`);
    }
  }
  return Array.from(set);
}

async function createAmbassadorCode(params: {
  ownerPhone: string;
  ownerName?: string | null;
  ownerEmail?: string | null;
}) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const normalizedPhone = normalizeNorwegianPhone(params.ownerPhone);

  for (let attempt = 0; attempt < 15; attempt++) {
    const bytes = randomBytes(4);
    let suffix = '';
    for (let i = 0; i < 4; i++) {
      suffix += alphabet[bytes[i] % alphabet.length];
    }
    const candidate = `${PIG_AMBASSADOR_PREFIX}${suffix}`;

    const { data, error } = await supabaseAdmin
      .from('referral_codes')
      .insert({
        code: candidate,
        owner_phone: normalizedPhone,
        owner_name: params.ownerName || null,
        owner_email: params.ownerEmail || null,
        order_id: null,
        max_uses: PIG_AMBASSADOR_MAX_FRIENDS,
        is_active: true,
      })
      .select('id, code')
      .single();

    if (!error && data) return data;
    if ((error as { code?: string })?.code !== '23505') throw error;
  }

  return null;
}

function buildReferralCodeBase(name?: string | null, phone?: string | null) {
  const cleanedName = (name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase();

  const namePart = cleanedName.slice(0, 4) || 'TG';
  const phoneDigits = (phone || '').replace(/\D/g, '');
  const phonePart = (phoneDigits.slice(-4) || '0000').padStart(4, '0');
  return `${namePart}${phonePart}`;
}

async function createAutoCode(params: {
  ownerPhone: string;
  ownerName?: string | null;
  ownerEmail?: string | null;
  orderId?: string | null;
}) {
  const base = buildReferralCodeBase(params.ownerName, params.ownerPhone);

  for (let attempt = 0; attempt < 10; attempt++) {
    const randomLen = attempt === 0 ? 0 : Math.min(4, attempt + 1);
    const randomPart = randomLen
      ? randomBytes(4).toString('hex').toUpperCase().slice(0, randomLen)
      : '';
    const candidate = `${base}${randomPart}`.slice(0, 20);

    const { data, error } = await supabaseAdmin
      .from('referral_codes')
      .insert({
        code: candidate,
        owner_phone: params.ownerPhone,
        owner_name: params.ownerName || null,
        owner_email: params.ownerEmail || null,
        order_id: params.orderId || null,
        max_uses: 5,
        is_active: true,
      })
      .select('code')
      .single();

    if (!error) return data?.code || null;
    if ((error as { code?: string })?.code !== '23505') throw error;
  }

  return null;
}

async function getFirstEligibleOrderId(ownerPhone: string): Promise<string | null> {
  // Check pig orders
  const { data: pigOrder, error: pigError } = await supabaseAdmin
    .from('orders')
    .select('id, created_at')
    .eq('customer_phone', ownerPhone)
    .neq('status', 'cancelled')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (pigError) throw pigError;

  // Check egg orders
  const { data: eggOrder, error: eggError } = await supabaseAdmin
    .from('egg_orders')
    .select('id, created_at')
    .eq('customer_phone', ownerPhone)
    .not('status', 'in', '(cancelled,forfeited,pending)')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (eggError) throw eggError;

  // Check chicken orders
  const { data: chickenOrder, error: chickenError } = await supabaseAdmin
    .from('chicken_orders')
    .select('id, created_at')
    .eq('customer_phone', ownerPhone)
    .neq('status', 'cancelled')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (chickenError) throw chickenError;

  // Return the earliest order across all product types
  const candidates = [pigOrder, eggOrder, chickenOrder].filter(Boolean) as Array<{ id: string; created_at: string }>;
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.created_at.localeCompare(b.created_at));
  return candidates[0].id;
}

// GET /api/referrals - Get user's referral code and stats
export async function GET() {
  const session = await getSession();

  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  try {
    const ownerPhone = (session.phoneNumber || '').trim();
    const firstEligibleOrderId = ownerPhone ? await getFirstEligibleOrderId(ownerPhone) : null;
    const hasPlacedOrder = Boolean(firstEligibleOrderId);

    // Get user's referral code
    const { data: referralCode, error: codeError } = await supabaseAdmin
      .from('referral_codes')
      .select('*')
      .eq('owner_phone', ownerPhone)
      .eq('is_active', true)
      .maybeSingle();

    if (codeError) throw codeError;

    // If no code exists, return null
    if (!referralCode || !hasPlacedOrder) {
      return NextResponse.json({
        hasCode: false,
        code: null,
        stats: null,
        referrals: [],
        hasPlacedOrder,
      });
    }

    // Get referral history
    const { data: referrals, error: referralsError } = await supabaseAdmin
      .from('referrals')
      .select('*')
      .eq('referrer_phone', ownerPhone)
      .order('created_at', { ascending: false });

    if (referralsError) throw referralsError;

    const { data: ownOrder, error: ownOrderError } = await supabaseAdmin
      .from('orders')
      .select('id, box_price_nok, bonus_friend_slots, deposit_amount, referral_discount_amount, rebate_discount_amount, mangalitsa_preset:mangalitsa_box_presets(price_nok)')
      .eq('customer_phone', ownerPhone)
      .not('status', 'in', '(draft,cancelled,forfeited)')
      .order('created_at', { ascending: true }).limit(1).maybeSingle();
    if (ownOrderError) throw ownOrderError;
    const orderIds = referrals.map(r => r.order_id).filter(Boolean);
    const paidOrdersResult = orderIds.length
      ? await supabaseAdmin.from('orders').select('id,status,mangalitsa_preset:mangalitsa_box_presets(slug),payments(payment_type,status)').in('id', orderIds)
      : { data: [], error: null };
    if (paidOrdersResult.error) throw paidOrdersResult.error;
    const qualifying = qualifyingPigReferrals(referrals, paidOrdersResult.data || []);
    const preset = Array.isArray(ownOrder?.mangalitsa_preset) ? ownOrder?.mangalitsa_preset[0] : ownOrder?.mangalitsa_preset;
    const originalBoxPrice = ownOrder ? Math.round(Number(ownOrder.box_price_nok) || (
      Math.max(Number(ownOrder.referral_discount_amount) || 0, Number(ownOrder.rebate_discount_amount) || 0) > 0
        ? (Number(ownOrder.deposit_amount) + Math.max(Number(ownOrder.referral_discount_amount) || 0, Number(ownOrder.rebate_discount_amount) || 0)) * 2
        : Number(preset?.price_nok) || Number(ownOrder.deposit_amount) * 2
    )) : 0;
    const perFriend = Math.round(originalBoxPrice * .1);
    // Farm-granted slots count like paid friends and are already applied to the order.
    const bonusFriends = Number(ownOrder?.bonus_friend_slots) || 0;
    const creditEarned = Math.min(Math.round(originalBoxPrice / 2), (qualifying.length + bonusFriends) * perFriend);
    const creditUsed = Math.min(creditEarned, (qualifying.filter(r => r.credit_applied).length + bonusFriends) * perFriend);

    return NextResponse.json({
      hasCode: true,
      code: referralCode.code,
      stats: {
        totalReferrals: qualifying.length,
        creditsEarned: creditEarned,
        creditsAvailable: creditEarned - creditUsed,
        creditsUsed: creditUsed,
        maxUses: 5,
        currentUses: qualifying.length,
        unusedBonusCount: 0,
      },
      progress: ownOrder ? { paidFriends: Math.min(5, qualifying.length + bonusFriends), bonusFriends, creditEarned, originalBoxPrice, boxRemainder: Math.max(0, Math.round(originalBoxPrice / 2) - creditEarned) } : null,
      referrals: qualifying.map((r) => ({
        id: r.id,
        name: r.referee_name,
        date: r.created_at,
        orderNumber: r.order_number,
        discountAmount: r.discount_amount_nok,
        creditAmount: perFriend,
        creditApplied: r.credit_applied,
      })),
      hasPlacedOrder,
    });
  } catch (error) {
    logError('referrals-get', error);
    return NextResponse.json({ error: 'Failed to fetch referral data' }, { status: 500 });
  }
}

// POST /api/referrals - Create or claim referral code
export async function POST(request: NextRequest) {
  const session = await getSession();

  if (!session) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  try {
    const { action, code, orderId } = await request.json();

    // ACTION: Ensure any Vipps-logged-in user has a personal ambassador referral code (no prior order required)
    if (action === 'ensure_ambassador') {
      const rawPhone = (session.phoneNumber || '').trim();
      const variants = phoneLookupVariants(rawPhone);
      if (variants.length === 0) {
        return NextResponse.json({ error: 'Telefonnummer mangler fra Vipps-innloggingen' }, { status: 400 });
      }

      const { data: existingCodes, error: existingCodeError } = await supabaseAdmin
        .from('referral_codes')
        .select('id, code, owner_phone, order_id, max_uses')
        .in('owner_phone', variants)
        .eq('is_active', true)
        .order('created_at', { ascending: true });

      if (existingCodeError) throw existingCodeError;

      // Prefer an existing JUL26 ambassador code if present; otherwise reuse existing active code
      let activeCode =
        (existingCodes || []).find((c) => isPigAmbassadorCode(c.code)) ||
        (existingCodes || [])[0] ||
        null;
      let created = false;

      if (!activeCode) {
        const inserted = await createAmbassadorCode({
          ownerPhone: rawPhone,
          ownerName: (session.name as string | null | undefined) || null,
          ownerEmail: (session.email as string | null | undefined) || null,
        });
        if (!inserted) {
          return NextResponse.json({ error: 'Kunne ikke opprette vennekode akkurat nå' }, { status: 500 });
        }
        activeCode = {
          id: inserted.id,
          code: inserted.code,
          owner_phone: normalizeNorwegianPhone(rawPhone),
          order_id: null,
          max_uses: PIG_AMBASSADOR_MAX_FRIENDS,
        };
        created = true;
      }

      const { data: ownPigOrder, error: ownPigOrderError } = await supabaseAdmin
        .from('orders')
        .select('id, box_price_nok, bonus_friend_slots, deposit_amount, referral_discount_amount, rebate_discount_amount, mangalitsa_preset:mangalitsa_box_presets(price_nok)')
        .in('customer_phone', variants)
        .not('status', 'in', '(draft,cancelled,forfeited,refunded)')
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (ownPigOrderError) throw ownPigOrderError;

      const hasPigOrder = Boolean(ownPigOrder);

      const { data: referrals, error: referralsError } = await supabaseAdmin
        .from('referrals')
        .select('*')
        .in('referrer_phone', variants)
        .order('created_at', { ascending: false });

      if (referralsError) throw referralsError;

      const orderIds = (referrals || []).map((r) => r.order_id).filter(Boolean);
      const paidOrdersResult = orderIds.length
        ? await supabaseAdmin.from('orders').select('id,status,mangalitsa_preset:mangalitsa_box_presets(slug),payments(payment_type,status)').in('id', orderIds)
        : { data: [], error: null };
      if (paidOrdersResult.error) throw paidOrdersResult.error;

      const qualifying = qualifyingPigReferrals(referrals || [], paidOrdersResult.data || []);
      const isAmbassador = !hasPigOrder;
      const maxFriends = isAmbassador ? PIG_AMBASSADOR_MAX_FRIENDS : 5;
      const paidFriends = Math.min(maxFriends, qualifying.length);
      const rewardEarnedNok = isAmbassador ? paidFriends * PIG_AMBASSADOR_REWARD_NOK : 0;
      const maxRewardNok = isAmbassador ? PIG_AMBASSADOR_MAX_FRIENDS * PIG_AMBASSADOR_REWARD_NOK : 0;

      const preset = Array.isArray(ownPigOrder?.mangalitsa_preset)
        ? ownPigOrder?.mangalitsa_preset[0]
        : ownPigOrder?.mangalitsa_preset;
      const originalBoxPrice = ownPigOrder
        ? Math.round(
            Number(ownPigOrder.box_price_nok) ||
              (Math.max(Number(ownPigOrder.referral_discount_amount) || 0, Number(ownPigOrder.rebate_discount_amount) || 0) > 0
                ? (Number(ownPigOrder.deposit_amount) +
                    Math.max(Number(ownPigOrder.referral_discount_amount) || 0, Number(ownPigOrder.rebate_discount_amount) || 0)) *
                  2
                : Number(preset?.price_nok) || Number(ownPigOrder.deposit_amount) * 2)
          )
        : 0;
      const perFriendBoxBonus = Math.round(originalBoxPrice * 0.1);
      const bonusFriends = Number(ownPigOrder?.bonus_friend_slots) || 0;
      const boxFriends = Math.min(5, qualifying.length + bonusFriends);
      const boxCreditEarned = Math.min(Math.round(originalBoxPrice / 2), boxFriends * perFriendBoxBonus);
      const boxRemainder = Math.max(0, Math.round(originalBoxPrice / 2) - boxCreditEarned);

      return NextResponse.json({
        success: true,
        code: activeCode.code,
        created,
        hasPigOrder,
        isAmbassador,
        ownerName: (session.name as string | null | undefined) || null,
        ambassadorProgress: {
          paidFriends,
          maxFriends,
          rewardPerFriendNok: PIG_AMBASSADOR_REWARD_NOK,
          rewardEarnedNok,
          maxRewardNok,
        },
        boxProgress: hasPigOrder
          ? {
              paidFriends: boxFriends,
              bonusFriends,
              maxFriends: 5,
              perFriendNok: perFriendBoxBonus,
              creditEarnedNok: boxCreditEarned,
              originalBoxPrice,
              boxRemainder,
            }
          : null,
      });
    }

    // ACTION: Ensure user has an auto-generated referral code
    if (action === 'ensure_auto') {
      const ownerPhone = (session.phoneNumber || '').trim();
      if (!ownerPhone) {
        return NextResponse.json({ error: 'Phone number missing' }, { status: 400 });
      }

      let resolvedOrderId: string | null = null;
      if (typeof orderId === 'string' && orderId.trim()) {
        const { data: orderMatch } = await supabaseAdmin
          .from('orders')
          .select('id')
          .eq('id', orderId)
          .eq('customer_phone', ownerPhone)
          .neq('status', 'cancelled')
          .maybeSingle();
        resolvedOrderId = orderMatch?.id || null;
      }

      if (!resolvedOrderId) {
        resolvedOrderId = await getFirstEligibleOrderId(ownerPhone);
      }

      if (!resolvedOrderId) {
        return NextResponse.json(
          { error: 'Vennerabattkoden blir aktiv etter at du har lagt inn din første bestilling.' },
          { status: 400 }
        );
      }

      const { data: existingCode, error: existingCodeError } = await supabaseAdmin
        .from('referral_codes')
        .select('id, code, order_id')
        .eq('owner_phone', ownerPhone)
        .eq('is_active', true)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (existingCodeError) throw existingCodeError;
      if (existingCode?.code) {
        if (!existingCode.order_id) {
          await supabaseAdmin
            .from('referral_codes')
            .update({ order_id: resolvedOrderId })
            .eq('id', existingCode.id);
        }
        return NextResponse.json({ success: true, code: existingCode.code, created: false });
      }

      const autoCode = await createAutoCode({
        ownerPhone,
        ownerName: session.name as string | null | undefined,
        ownerEmail: session.email as string | null | undefined,
        orderId: resolvedOrderId,
      });

      if (!autoCode) {
        return NextResponse.json({ error: 'Could not create code' }, { status: 500 });
      }

      return NextResponse.json({ success: true, code: autoCode, created: true });
    }

    // ACTION: Create a new referral code
    if (action === 'create') {
      if (!code || typeof code !== 'string') {
        return NextResponse.json({ error: 'Code is required' }, { status: 400 });
      }

      // Validate code format (uppercase alphanumeric, 4-20 chars)
      const codeUpper = code.toUpperCase().trim();
      if (!/^[A-Z0-9]{4,20}$/.test(codeUpper)) {
        return NextResponse.json(
          { error: 'Koden må være 4-20 tegn (kun bokstaver og tall)' },
          { status: 400 }
        );
      }

      // Check if user already has a code
      const { data: existing } = await supabaseAdmin
        .from('referral_codes')
        .select('id')
        .eq('owner_phone', session.phoneNumber)
        .maybeSingle();

      if (existing) {
        return NextResponse.json({ error: 'Du har allerede en kode' }, { status: 400 });
      }

      // Get user's first order across all product types
      const userOrderId = await getFirstEligibleOrderId(session.phoneNumber || '');

      if (!userOrderId) {
        return NextResponse.json(
          { error: 'Vennerabattkoden blir aktiv etter at du har lagt inn din første bestilling.' },
          { status: 400 }
        );
      }

      // Create the referral code
      const { data: newCode, error: createError } = await supabaseAdmin
        .from('referral_codes')
        .insert({
          code: codeUpper,
          owner_phone: session.phoneNumber,
          owner_name: session.name,
          owner_email: session.email,
          order_id: userOrderId,
          max_uses: 5,
          is_active: true,
        })
        .select()
        .single();

      if (createError) {
        if (createError.code === '23505') {
          // Unique constraint violation
          return NextResponse.json({ error: 'Denne koden er allerede i bruk' }, { status: 400 });
        }
        throw createError;
      }

      return NextResponse.json({
        success: true,
        code: newCode.code,
      });
    }

    // ACTION: Increase max uses for existing code
    if (action === 'increase_limit') {
      if (!orderId) {
        return NextResponse.json({ error: 'Order ID is required' }, { status: 400 });
      }

      // Verify order belongs to user
      const { data: order } = await supabaseAdmin
        .from('orders')
        .select('id')
        .eq('id', orderId)
        .eq('customer_phone', session.phoneNumber)
        .maybeSingle();

      if (!order) {
        return NextResponse.json({ error: 'Order not found' }, { status: 404 });
      }

      // Get current referral code
      const { data: currentCode } = await supabaseAdmin
        .from('referral_codes')
        .select('max_uses')
        .eq('owner_phone', session.phoneNumber)
        .single();

      if (currentCode) {
        // Update referral code max uses
        const { error: updateError } = await supabaseAdmin
          .from('referral_codes')
          .update({
            max_uses: currentCode.max_uses + 5,
          })
          .eq('owner_phone', session.phoneNumber);

        if (updateError) throw updateError;
      }

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    logError('referrals-post', error);
    return NextResponse.json({ error: 'Failed to manage referral code' }, { status: 500 });
  }
}

