/**
 * Passador pace: skewers served per gaucho per hour, and how often each cut goes around the room.
 *
 * The skewer counts are SAMPLE data derived from the guest model (guests in the room x a typical
 * rodizio appetite), with a deterministic drift that makes premium cuts run hot while the room fills
 * on weekends. A real install would take counts from a skewer tally or a scanner at the pass.
 *
 * Vocabulary:
 * - "skewer" = one skewer trip out to the floor (about 10 oz of cooked meat carved across a few tables).
 * - "rotation" = skewers of a cut per hour per 100 guests in the room, so busy and slow hours compare.
 * - "plan" = the rotation a cut should have given its share of the mix; premium cuts are capped lower
 *   while the room is still filling, so value cuts lead.
 */
import * as C from "./churrasco";
import type { PaceSnapshot } from "./shift-summary";

export type Tier = "premium" | "core" | "value";
export const TIER_LABEL: Record<Tier, string> = { premium: "Premium", core: "Core", value: "Value" };

export type Cut = {
  id: string;
  name: string;
  tier: Tier;
  /** Share of skewer trips, in percent (sums to 100 across CUTS). Same mix as the Meat Cost demo, renormalized. */
  share: number;
  /** Delivered $/lb and cooked yield, copied from the Meat Cost demo's sample prices. */
  pricePerLb: number;
  yieldPct: number;
};

/** The 14 cuts that ride the skewers (the Meat Cost demo's 16 meats minus parmesan beef and shrimp). */
export const CUTS: Cut[] = [
  { id: "picanha", name: "Picanha", tier: "premium", share: 14, pricePerLb: 12, yieldPct: 67 },
  { id: "filet", name: "Filet Mignon", tier: "premium", share: 6, pricePerLb: 18.5, yieldPct: 62 },
  { id: "ancho", name: "Beef Ancho", tier: "premium", share: 6, pricePerLb: 17.75, yieldPct: 64 },
  { id: "lambchops", name: "Costela de Cordeiro", tier: "premium", share: 3, pricePerLb: 19, yieldPct: 48 },
  { id: "fraldinha", name: "Fraldinha", tier: "core", share: 8, pricePerLb: 8.25, yieldPct: 66 },
  { id: "alcatra", name: "Alcatra", tier: "core", share: 9, pricePerLb: 5.5, yieldPct: 67 },
  { id: "garlic", name: "Carne com Alho", tier: "core", share: 7, pricePerLb: 5.5, yieldPct: 67 },
  { id: "beefribs", name: "Beef Ribs", tier: "core", share: 8, pricePerLb: 7.75, yieldPct: 38 },
  { id: "leglamb", name: "Perna de Cordeiro", tier: "core", share: 4, pricePerLb: 11.5, yieldPct: 61 },
  { id: "linguica", name: "Linguica", tier: "value", share: 6, pricePerLb: 6.5, yieldPct: 63 },
  { id: "lombo", name: "Lombo com Queijo", tier: "value", share: 5, pricePerLb: 2.4, yieldPct: 62 },
  { id: "frango", name: "Frango com Bacon", tier: "value", share: 6, pricePerLb: 3.1, yieldPct: 70 },
  { id: "coxa", name: "Coxa de Frango", tier: "value", share: 5, pricePerLb: 1.25, yieldPct: 46 },
  { id: "porkribs", name: "Pork Ribs", tier: "value", share: 5, pricePerLb: 2.6, yieldPct: 45 },
].map((c) => ({ ...c, tier: c.tier as Tier }));

const SHARE_TOTAL = CUTS.reduce((a, c) => a + c.share, 0);
/** Cooked oz a guest eats over a full stay, and cooked oz carved per skewer trip. */
export const COOKED_OZ_PER_GUEST = 16;
export const OZ_PER_SKEWER = 10;
/** A premium cut running more than this far over plan is "hot". */
export const HOT_OVER = 0.2;
/** ...and by at least this many skewers, so a handful of skewers on a small cut isn't noise-flagged. */
export const HOT_MIN_EXTRA = 2;
/** A cut running this far under plan is "slow". */
export const SLOW_UNDER = 0.3;
/** While the room is still filling, premium cuts are planned at this fraction of their normal rotation. */
export const FILLING_PREMIUM_CAP = 0.7;

/** Raw cost of the meat carved on one skewer trip. */
export const costPerSkewer = (c: Cut) => (OZ_PER_SKEWER * c.pricePerLb) / (16 * (c.yieldPct / 100));
export const cutShare = (c: Cut) => c.share / SHARE_TOTAL;
export const premiumShare = () => CUTS.filter((c) => c.tier === "premium").reduce((a, c) => a + cutShare(c), 0);
/** Average cost of a skewer trip across a tier at the standard mix. */
export function tierCostPerSkewer(t: Tier): number {
  const list = CUTS.filter((c) => c.tier === t);
  const w = list.reduce((a, c) => a + c.share, 0);
  return list.reduce((a, c) => a + costPerSkewer(c) * c.share, 0) / w;
}

/** Skewer trips per guest per hour in the room: appetite spread over the stay. */
export const skewersPerGuestHour = (dwellMinutes: number) => (COOKED_OZ_PER_GUEST / OZ_PER_SKEWER) * (60 / Math.max(1, dwellMinutes));

/** The room is filling when more guests are seated this hour than last. */
export const isFilling = (house: number[], h: number) => h >= C.SETUP_HOURS && house[h] > (house[h - 1] ?? 0);

/** Whole numbers that add up exactly (largest remainder). */
function splitWhole(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0 || total <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => ({ i, f: r - Math.floor(r) })).sort((a, b) => b.f - a.f);
  for (let k = 0; left > 0 && k < order.length; k++, left--) out[order[k].i] += 1;
  return out;
}

/**
 * Deterministic sample drift for one cut in one hour: a little noise, and while the room fills the
 * weekday crew holds premium cuts to about plan but the weekend crew doesn't (picanha and filet go
 * out at or above their full rotation, so they run well over the filling-hour plan).
 */
function drift(day: number, h: number, i: number, filling: boolean): number {
  const noise = 1 + 0.08 * Math.sin((day + 1) * 7.3 + h * 3.1 + i * 1.7);
  if (!filling) return noise;
  const c = CUTS[i];
  if (c.tier !== "premium") return noise * (C.isWeekend(day) ? 0.93 : 1);
  if (!C.isWeekend(day)) return noise * FILLING_PREMIUM_CAP * 1.05;
  const held = c.id === "picanha" ? 1.25 : c.id === "filet" ? 1.1 : c.id === "ancho" ? 0.9 : 0.7;
  return noise * held;
}

export type PaceHour = {
  hour: number;
  label: string;
  filling: boolean;
  house: number;
  gauchos: number;
  skewers: number;
  perGauchoHour: number;
  /** Skewers by cut, in CUTS order. */
  byCut: number[];
  /** Plan by cut (skewers this hour at the planned rotation), in CUTS order. */
  planByCut: number[];
  premiumShare: number;
  /** Premium share the plan allows this hour. */
  premiumPlanShare: number;
  tone: "success" | "warning" | "danger" | undefined;
};

/**
 * Skewers served in each closed hour. `house` is guests in the room by hour; `gauchos` is gauchos on
 * the floor by hour (actual schedule, trainees excluded). Hours with nobody seated have no pace.
 */
export function paceByHour(S: C.Settings, day: number, house: number[], gauchos: number[], upTo: number): PaceHour[] {
  const spg = skewersPerGuestHour(S.dwellMinutes);
  const rows: PaceHour[] = [];
  for (let h = 0; h < Math.min(upTo, house.length); h++) {
    const filling = isFilling(house, h);
    const total = Math.round(house[h] * spg);
    const byCut = splitWhole(total, CUTS.map((c, i) => c.share * drift(day, h, i, filling)));
    const planWeights = CUTS.map((c) => c.share * (filling && c.tier === "premium" ? FILLING_PREMIUM_CAP : 1));
    const planByCut = planWeights.map((w) => (total * w) / planWeights.reduce((a, b) => a + b, 0));
    const prem = (list: number[]) => CUTS.reduce((a, c, i) => (c.tier === "premium" ? a + list[i] : a), 0);
    const perGauchoHour = gauchos[h] > 0 ? total / gauchos[h] : 0;
    rows.push({
      hour: h,
      label: C.hourName(h),
      filling,
      house: house[h],
      gauchos: gauchos[h],
      skewers: total,
      perGauchoHour,
      byCut,
      planByCut,
      premiumShare: total > 0 ? prem(byCut) / total : 0,
      premiumPlanShare: total > 0 ? prem(planByCut) / total : 0,
      tone: total === 0 ? undefined : perGauchoHour > S.paceMax * 1.15 ? "danger" : perGauchoHour > S.paceMax ? "warning" : undefined,
    });
  }
  return rows;
}

export type CutStatus = "hot" | "slow" | "on";
export type CutRow = {
  cut: Cut;
  skewers: number;
  plan: number;
  /** Rotation: skewers per hour per 100 guests in the room, actual and plan. */
  per100: number;
  plan100: number;
  status: CutStatus;
};

export type PaceSummary = {
  skewers: number;
  /** Gaucho hours with guests in the room. */
  gauchoHours: number;
  perGauchoHour: number;
  premiumShare: number;
  premiumPlanShare: number;
  guestHours: number;
  cuts: CutRow[];
};

/** Roll the closed hours up into per-cut rotation and the overall pace. */
export function summarizePace(S: C.Settings, hours: PaceHour[]): PaceSummary {
  const live = hours.filter((r) => r.skewers > 0 && r.house > 0);
  const guestHours = live.reduce((a, r) => a + r.house, 0);
  const skewers = live.reduce((a, r) => a + r.skewers, 0);
  const gauchoHours = live.reduce((a, r) => a + r.gauchos, 0);
  const cuts: CutRow[] = CUTS.map((cut, i) => {
    const n = live.reduce((a, r) => a + r.byCut[i], 0);
    const plan = live.reduce((a, r) => a + r.planByCut[i], 0);
    const per100 = guestHours > 0 ? (n / guestHours) * 100 : 0;
    const plan100 = guestHours > 0 ? (plan / guestHours) * 100 : 0;
    const status: CutStatus = plan > 0 && n > plan * (1 + HOT_OVER) && n - plan >= HOT_MIN_EXTRA ? "hot" : plan > 0 && n < plan * (1 - SLOW_UNDER) ? "slow" : "on";
    return { cut, skewers: n, plan, per100, plan100, status };
  });
  const prem = (f: (r: CutRow) => number) => cuts.reduce((a, r) => (r.cut.tier === "premium" ? a + f(r) : a), 0);
  const planTotal = cuts.reduce((a, r) => a + r.plan, 0);
  return {
    skewers,
    gauchoHours,
    perGauchoHour: gauchoHours > 0 ? skewers / gauchoHours : 0,
    premiumShare: skewers > 0 ? prem((r) => r.skewers) / skewers : 0,
    premiumPlanShare: planTotal > 0 ? prem((r) => r.plan) / planTotal : 0,
    guestHours,
    cuts,
  };
}

/** hot = a premium cut over plan, fill = lead with value cuts, tempo = per-gaucho pace outside the band, ok = nothing to flag. */
export type Guidance = { kind: "hot" | "fill" | "tempo" | "ok"; title: string; detail: string; meta: string; tone: "success" | "warning" | "danger" };

const money2 = (n: number) => "$" + n.toFixed(2).replace(/\.00$/, "");
const money0 = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : xs.length === 2 ? xs.join(" and ") : xs.slice(0, -1).join(", ") + ", and " + xs[xs.length - 1]);

/**
 * Plain-English guidance for the manager at `now`: lead with value cuts while the room fills, pace
 * premium cuts that run hot, and read the per-gaucho tempo against the healthy band.
 * `house` covers every hour (actual so far, re-forecast after); `hours` are the closed hours.
 */
export function paceGuidance(S: C.Settings, hours: PaceHour[], house: number[], now: number): Guidance[] {
  const out: Guidance[] = [];
  if (hours.length === 0 || now <= 0 || now >= C.CLOSE) return out;
  const last = hours[hours.length - 1];

  // 1. Premium cuts running hot in the hour just closed.
  const hot: { cut: Cut; over: number; actual: number; plan: number }[] = [];
  CUTS.forEach((cut, i) => {
    if (cut.tier !== "premium") return;
    const actual = last.byCut[i];
    const plan = last.planByCut[i];
    if (plan > 0 && actual > plan * (1 + HOT_OVER) && actual - plan >= HOT_MIN_EXTRA) hot.push({ cut, over: actual - plan, actual, plan });
  });
  if (hot.length) {
    const extra = hot.reduce((a, x) => a + x.over * (costPerSkewer(x.cut) - tierCostPerSkewer("core")), 0);
    const worst = [...hot].sort((a, b) => b.over - a.over)[0];
    out.push({
      kind: "hot",
      title: `Premium cuts running hot: ${list(hot.map((x) => x.cut.name))}`,
      detail: `${last.label}: ${worst.cut.name} went out ${worst.actual} times against about ${Math.round(worst.plan)} planned. Each extra premium skewer costs ${money2(costPerSkewer(worst.cut))} against ${money2(tierCostPerSkewer("core"))} for an average core cut, about ${money0(extra)} extra this hour. Hold ${list(hot.map((x) => x.cut.name))} to one pass at a time and send core and value cuts out between.`,
      meta: `+${Math.round((worst.actual / worst.plan - 1) * 100)}% ${worst.cut.name}`,
      tone: worst.actual > worst.plan * 1.4 ? "danger" : "warning",
    });
  }

  // 1b. Not hot in the last hour, but running over plan across the shift so far.
  if (hot.length === 0) {
    const sum = summarizePace(S, hours);
    const over = sum.cuts.filter((r) => r.cut.tier === "premium" && r.status === "hot");
    if (over.length) {
      const worst = [...over].sort((a, b) => b.skewers - b.plan - (a.skewers - a.plan))[0];
      const extra = over.reduce((a, r) => a + (r.skewers - r.plan) * (costPerSkewer(r.cut) - tierCostPerSkewer("core")), 0);
      out.push({
        kind: "hot",
        title: `Premium cuts running hot: ${list(over.map((r) => r.cut.name))}`,
        detail: `So far today ${worst.cut.name} has gone out ${worst.skewers} times against about ${Math.round(worst.plan)} planned (rotation ${worst.per100.toFixed(1)} vs ${worst.plan100.toFixed(1)} per 100 guests an hour), about ${money0(extra)} more than the plan across ${list(over.map((r) => r.cut.name))}. Pace ${list(over.map((r) => r.cut.name))} and fill the gaps with core and value cuts.`,
        meta: `+${Math.round((worst.skewers / worst.plan - 1) * 100)}% ${worst.cut.name}`,
        tone: "warning",
      });
    }
  }

  // 2. Room filling next hour: lead with lower-cost cuts.
  const nextFilling = now < C.CLOSE && house[now] > (house[now - 1] ?? 0) && house[now] > 0;
  if (nextFilling) {
    const lead = CUTS.filter((c) => c.tier === "value").slice(0, 4).map((c) => c.name);
    out.push({
      kind: "fill",
      title: `Room is filling at ${C.hourName(now)}: lead with lower-cost cuts`,
      detail: `${house[now]} guests expected in the room, up from ${house[now - 1] ?? 0}. Send ${list(lead)} and the core cuts on the first passes, and start ${list(CUTS.filter((c) => c.tier === "premium").slice(0, 2).map((c) => c.name))} once tables have been served a couple of times. Premium is planned at ${Math.round(FILLING_PREMIUM_CAP * 100)}% of its usual rotation until the room settles.`,
      meta: "Push value early",
      tone: "warning",
    });
  }

  // 3. Tempo per gaucho against the band.
  const tempo = last.perGauchoHour;
  if (last.skewers > 0 && tempo > S.paceMax) {
    out.push({
      kind: "tempo",
      title: "Gauchos are stretched",
      detail: `${last.label}: ${tempo.toFixed(1)} skewers per gaucho-hour against a ${S.paceMin}\u2013${S.paceMax} band with ${last.gauchos} gauchos for ${last.house} guests. Slow service shows up as guests waiting between passes; a call-in (see Alerts) fixes it faster than asking gauchos to speed up.`,
      meta: `${tempo.toFixed(1)}/gaucho-hr`,
      tone: tempo > S.paceMax * 1.15 ? "danger" : "warning",
    });
  } else if (last.skewers > 0 && tempo < S.paceMin && last.gauchos > S.minGauchos && !(now < C.CLOSE && house[now] > last.house * 1.25)) {
    out.push({
      kind: "tempo",
      title: "Rotation is light for the gauchos on the floor",
      detail: `${last.label}: only ${tempo.toFixed(1)} skewers per gaucho-hour (band ${S.paceMin}\u2013${S.paceMax}) with ${last.gauchos} gauchos. If the room stays this light, this is where a send-home saves the most.`,
      meta: `${tempo.toFixed(1)}/gaucho-hr`,
      tone: "warning",
    });
  }

  if (out.length === 0) {
    const s = summarizePace(S, hours);
    out.push({
      kind: "ok",
      title: "Pace is on plan",
      detail: `${s.perGauchoHour.toFixed(1)} skewers per gaucho-hour and premium cuts at ${(s.premiumShare * 100).toFixed(0)}% of skewers against a ${(s.premiumPlanShare * 100).toFixed(0)}% plan. Keep leading with value cuts as the next wave fills the room.`,
      meta: `${s.perGauchoHour.toFixed(1)}/gaucho-hr`,
      tone: "success",
    });
  }
  return out;
}

/** The compact version of a pace summary that rides in the shareable shift-summary link. */
export function paceSnapshot(S: C.Settings, p: PaceSummary): PaceSnapshot {
  return {
    skewers: p.skewers,
    gauchoHours: p.gauchoHours,
    premiumShare: Math.round(p.premiumShare * 1000) / 1000,
    premiumPlanShare: Math.round(p.premiumPlanShare * 1000) / 1000,
    bandMin: S.paceMin,
    bandMax: S.paceMax,
    cuts: p.cuts.map((r) => ({ name: r.cut.name, tier: r.cut.tier, skewers: r.skewers, per100: Math.round(r.per100 * 10) / 10, plan100: Math.round(r.plan100 * 10) / 10, status: r.status })),
  };
}
