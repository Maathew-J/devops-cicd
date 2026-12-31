import { GOOGLE_AUDIENCE_CATEGORIES } from '../data/mockTargeting.js';

const CHANNEL_BENCHMARKS = {
  Search: { baseCtr: 4.4, baseCvr: 4.8, baseCpc: 2.15, baseDemand: 4800, avgOrderValue: 85 },
  Shopping: { baseCtr: 3.6, baseCvr: 4.5, baseCpc: 1.65, baseDemand: 5400, avgOrderValue: 95 },
  Display: { baseCtr: 1.45, baseCvr: 2.4, baseCpc: 0.78, baseDemand: 11500, avgOrderValue: 70 },
  Video: { baseCtr: 1.9, baseCvr: 2.8, baseCpc: 0.92, baseDemand: 9800, avgOrderValue: 75 },
  App: { baseCtr: 2.4, baseCvr: 5.2, baseCpc: 1.15, baseDemand: 7600, avgOrderValue: 45 },
  'Demand Gen': { baseCtr: 2.1, baseCvr: 3.2, baseCpc: 1.05, baseDemand: 8400, avgOrderValue: 78 },
  'Performance Max': { baseCtr: 3.2, baseCvr: 4.2, baseCpc: 1.48, baseDemand: 7200, avgOrderValue: 88 },
};

const OBJECTIVE_FIT = {
  Sales: { Shopping: 1.25, Search: 1.2, 'Performance Max': 1.22, Display: 0.95, Video: 0.88, App: 0.8, 'Demand Gen': 0.95 },
  Leads: { Search: 1.25, 'Demand Gen': 1.18, 'Performance Max': 1.15, Display: 0.95, Video: 0.92, Shopping: 0.82, App: 0.78 },
  'Website Traffic': { Search: 1.2, Display: 1.12, 'Demand Gen': 1.15, Video: 1.02, 'Performance Max': 1.1, Shopping: 1.0, App: 0.85 },
  'Brand Awareness': { Video: 1.28, Display: 1.22, 'Demand Gen': 1.18, 'Performance Max': 1.0, Search: 0.82, Shopping: 0.78, App: 0.8 },
  'App Promotion': { App: 1.32, Video: 1.05, Display: 0.98, 'Demand Gen': 1.0, Search: 0.88, 'Performance Max': 0.95, Shopping: 0.7 },
};

const LOCATION_COMPETITION = {
  'United States': 1.18,
  'United Kingdom': 1.1,
  Australia: 1.06,
  Canada: 1.04,
  Germany: 1.02,
  India: 0.78,
};

const HIGH_COMPETITION_TOKENS = [
  'software', 'saas', 'insurance', 'loan', 'credit', 'crm', 'cloud',
  'enterprise', 'automation', 'analytics', 'cybersecurity', 'real estate',
  'finance', 'banking', 'legal', 'b2b', 'pricing', 'buy',
];

const AUDIENCE_MAP = new Map(
  GOOGLE_AUDIENCE_CATEGORIES.map((item) => [item.name.toLowerCase(), item])
);

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function round2(val) {
  return Number((Number(val) || 0).toFixed(2));
}

function hashSeed(str) {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function computeCampaignTotals(campaigns) {
  const totalCampaigns = campaigns.length;
  const activeCampaigns = campaigns.filter((c) => c.status === 'Active').length;
  const totalImpressions = campaigns.reduce((sum, c) => sum + (c.impressions || 0), 0);
  const totalClicks = campaigns.reduce((sum, c) => sum + (c.clicks || 0), 0);
  const totalConversions = campaigns.reduce((sum, c) => sum + (c.conversions || 0), 0);
  const totalSpent = round2(campaigns.reduce((sum, c) => sum + (c.spent || 0), 0));
  const ctr = totalImpressions > 0 ? round2((totalClicks / totalImpressions) * 100) : 0;
  const avgCpa = totalConversions > 0 ? round2(totalSpent / totalConversions) : 0;

  return {
    totalCampaigns,
    activeCampaigns,
    totalImpressions,
    totalClicks,
    ctr,
    totalConversions,
    totalSpent,
    avgCpa,
  };
}

export function getSelectedAudiences(campaign) {
  if (Array.isArray(campaign.targetAudiences) && campaign.targetAudiences.length > 0) {
    return campaign.targetAudiences;
  }
  if (typeof campaign.targetAudience === 'string' && campaign.targetAudience.trim()) {
    return campaign.targetAudience
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Evaluates targeting quality, industry competition share, and ad-rank auction fit
 * for a single campaign.
 */
export function evaluateCampaignAuctionProfile(campaign, context = {}) {
  const { adGroups = [], ads = [], keywords = [], negativeKeywords = [] } = context;
  const bench = CHANNEL_BENCHMARKS[campaign.type] || CHANNEL_BENCHMARKS.Search;

  const selectedAudiences = getSelectedAudiences(campaign);
  const campaignKeywords = [
    ...(Array.isArray(campaign.keywords) ? campaign.keywords : []),
    ...keywords
      .filter((k) => k.campaignId === campaign.id || k.campaign === campaign.name)
      .map((k) => k.keyword),
  ]
    .map((k) => String(k || '').trim())
    .filter(Boolean);

  const uniqueKeywords = Array.from(new Set(campaignKeywords.map((k) => k.toLowerCase())));
  const linkedAdGroups = adGroups.filter(
    (g) => g.campaignId === campaign.id || g.campaignName === campaign.name
  );
  const linkedAds = ads.filter(
    (a) => a.campaignId === campaign.id || a.campaignName === campaign.name
  );
  const linkedKeywords = keywords.filter(
    (k) => k.campaignId === campaign.id || k.campaign === campaign.name
  );
  const linkedNegatives = negativeKeywords.filter(
    (n) => n.appliedTo === campaign.name || n.appliedTo === 'All Search Campaigns'
  );

  // 1. Industry & Market Competition Share
  const audCompetitions = selectedAudiences.map(
    (name) => AUDIENCE_MAP.get(name.toLowerCase())?.competition ?? 1.0
  );
  const avgAudComp =
    audCompetitions.length > 0
      ? audCompetitions.reduce((a, b) => a + b, 0) / audCompetitions.length
      : 1.0;

  const locations = Array.isArray(campaign.locations) ? campaign.locations : [];
  const locFactors = locations.map((loc) => LOCATION_COMPETITION[loc] ?? 1.0);
  const avgLocComp =
    locFactors.length > 0
      ? locFactors.reduce((a, b) => a + b, 0) / locFactors.length
      : 1.0;

  const highCompHits = uniqueKeywords.filter((kw) =>
    HIGH_COMPETITION_TOKENS.some((tok) => kw.includes(tok))
  ).length;
  const keywordCompBoost = uniqueKeywords.length > 0
    ? 1 + Math.min(0.28, (highCompHits / uniqueKeywords.length) * 0.28)
    : 1.0;

  // Competition index: ~0.72 (low) to ~1.45 (very high)
  const competitionIndex = clamp(
    avgAudComp * 0.55 + avgLocComp * 0.25 + keywordCompBoost * 0.2,
    0.7,
    1.48
  );
  const competitionSharePct = Math.round(clamp((competitionIndex - 0.5) * 82, 22, 92));
  const competitionLevel =
    competitionIndex >= 1.15 ? 'High' : competitionIndex >= 0.92 ? 'Medium' : 'Low';

  // 2. Targeting & Settings Quality Score (rewards good options, penalizes poor ones)
  const objectiveFit = OBJECTIVE_FIT[campaign.objective]?.[campaign.type] ?? 0.95;

  let audienceScore = 0.55;
  if (selectedAudiences.length >= 2 && selectedAudiences.length <= 6) {
    audienceScore = 1.32;
  } else if (selectedAudiences.length === 1) {
    audienceScore = 1.02;
  } else if (selectedAudiences.length <= 12) {
    audienceScore = 1.12;
  } else if (selectedAudiences.length > 12) {
    audienceScore = 0.82; // overly broad targeting dilutes relevance
  }

  // Audience <-> keyword semantic alignment bonus
  const audienceWords = new Set(
    selectedAudiences
      .join(' ')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3)
  );
  const alignedKeywords = uniqueKeywords.filter((kw) =>
    kw.split(/\s+/).some((tok) => audienceWords.has(tok))
  ).length;
  const alignmentBonus = alignedKeywords > 0 ? 1.15 : 1.0;

  // Keyword & match-type quality
  let keywordScore = 0.78;
  if (uniqueKeywords.length >= 3 && uniqueKeywords.length <= 10) {
    keywordScore = 1.18;
  } else if (uniqueKeywords.length >= 1 && uniqueKeywords.length < 3) {
    keywordScore = 0.98;
  } else if (uniqueKeywords.length > 10) {
    keywordScore = 0.92;
  }

  const hasExactOrPhrase = linkedKeywords.some(
    (k) => k.matchType === 'Exact' || k.matchType === 'Phrase'
  );
  const matchMultiplier = hasExactOrPhrase ? 1.1 : 0.96;
  const negativeBonus = linkedNegatives.length > 0 ? 1.08 : 1.0;

  // Ad creative completeness bonus
  let creativeScore = 0.82;
  if (linkedAds.length > 0) {
    const bestAd = linkedAds[0];
    const completeness =
      (bestAd.headline1 ? 1 : 0) +
      (bestAd.headline2 ? 1 : 0) +
      (bestAd.description1 && bestAd.description1.length >= 20 ? 1 : 0) +
      (bestAd.displayUrl ? 1 : 0) +
      (bestAd.cta ? 1 : 0);
    creativeScore = completeness >= 4 ? 1.24 : completeness >= 2 ? 1.04 : 0.86;
  }

  // Location & Ad Group setup
  const hasIndiaRegion = locations.includes('India') && Boolean(campaign.indiaState);
  const locationMultiplier =
    hasIndiaRegion && Array.isArray(campaign.indiaDistricts) && campaign.indiaDistricts.length > 0
      ? 1.12 // hyper-local state/district targeting improves relevance
      : locations.length >= 1 && locations.length <= 4
      ? 1.08
      : locations.length > 4
      ? 0.96
      : 0.72;
  const adGroupMultiplier = linkedAdGroups.length > 0 ? 1.08 : 0.92;

  const targetingScore = clamp(
    objectiveFit *
      audienceScore *
      alignmentBonus *
      keywordScore *
      matchMultiplier *
      negativeBonus *
      creativeScore *
      locationMultiplier *
      adGroupMultiplier,
    0.42,
    2.15
  );

  // Google Ads style 1-10 Quality Score
  const qualityScore = Math.round(clamp(4.2 + (targetingScore - 0.5) * 3.8, 2, 10));

  // 3. Bidding Strategy & Live Auction Clearing CPC
  const marketClearingCpc = round2(bench.baseCpc * competitionIndex);
  const strategy = String(campaign.biddingStrategy || '');
  const isManual = strategy.toLowerCase().includes('manual');
  const adGroupBid = Number(linkedAdGroups[0]?.defaultBid) || 0;
  const rawManualBid = Number(campaign.manualBidAmount) || adGroupBid || 0;

  let effectiveBid = marketClearingCpc * 1.1;
  let strategyCtrBoost = 1.0;
  let strategyCvrBoost = 1.0;
  let strategyImprBoost = 1.0;

  if (isManual) {
    effectiveBid = rawManualBid > 0 ? rawManualBid : marketClearingCpc * 0.75;
  } else if (strategy.includes('Maximize Clicks')) {
    effectiveBid = marketClearingCpc * 1.15;
    strategyCtrBoost = 1.12;
    strategyImprBoost = 1.15;
  } else if (strategy.includes('Maximize Conversions') || strategy.includes('Target CPA')) {
    effectiveBid = marketClearingCpc * 1.22;
    strategyCvrBoost = 1.18;
  } else if (strategy.includes('Target ROAS')) {
    effectiveBid = marketClearingCpc * 1.18;
    strategyCvrBoost = 1.14;
  } else if (strategy.includes('Target CPM')) {
    effectiveBid = marketClearingCpc * 0.95;
    strategyImprBoost = 1.25;
  }

  // Ad Rank = Effective Bid * Quality Score
  const userAdRank = effectiveBid * qualityScore;
  const competitorAdRank = marketClearingCpc * 6.5 * competitionIndex;

  // Higher competition raises competitorAdRank and drops winRate
  const winRate = clamp(userAdRank / (userAdRank + competitorAdRank), 0.12, 0.92);

  // Second-price actual CPC
  const secondPriceCpc = (competitorAdRank / Math.max(qualityScore, 2)) * 0.78 + 0.14;
  const actualCpc = isManual
    ? round2(clamp(Math.min(effectiveBid, secondPriceCpc), 0.15, Math.max(effectiveBid, 0.15)))
    : round2(clamp(secondPriceCpc, 0.25, marketClearingCpc * 1.65));

  return {
    bench,
    competitionIndex,
    competitionSharePct,
    competitionLevel,
    targetingScore,
    qualityScore,
    marketClearingCpc,
    effectiveBid,
    actualCpc,
    winRate,
    strategyCtrBoost,
    strategyCvrBoost,
    strategyImprBoost,
    selectedAudiences,
  };
}

/**
 * Executes one live auction simulation tick across all Active campaigns.
 * Never throws on empty wallet; factors in industry competition, targeting settings,
 * manual/smart bidding, and Daily vs Total budget caps.
 */
export function runLiveAuctionSimulation({
  campaigns = [],
  adGroups = [],
  ads = [],
  keywords = [],
  negativeKeywords = [],
  audiences = [],
  wallet = {},
  timeSeries = [],
  targetCampaignIds = null,
}) {
  const activeCampaigns = campaigns.filter((c) => {
    if (c.status !== 'Active') return false;
    if (Array.isArray(targetCampaignIds) && targetCampaignIds.length > 0) {
      return targetCampaignIds.includes(c.id);
    }
    return true;
  });

  if (activeCampaigns.length === 0) {
    return {
      ran: false,
      reason: 'no_active_campaigns',
      campaigns,
      adGroups,
      ads,
      keywords,
      audiences,
      wallet,
      timeSeries,
      addedSpend: 0,
      addedImpressions: 0,
      addedClicks: 0,
      addedConversions: 0,
      runRecord: null,
      campaignBreakdowns: [],
    };
  }

  const hasConfiguredWallet = Number(wallet.totalFundsAdded) > 0;
  let remainingWalletBudget = hasConfiguredWallet
    ? Math.max(0, Number(wallet.totalFundsAdded) - Number(wallet.totalExpenditure || 0))
    : Infinity;

  // If wallet had funds added previously but was depleted, allow virtual sandbox floor or warn cleanly
  if (hasConfiguredWallet && remainingWalletBudget <= 0) {
    remainingWalletBudget = 0;
  }

  const tickIndex = timeSeries.length + 1;
  const campaignDeltas = new Map();
  const campaignBreakdowns = [];

  let totalAddedSpend = 0;
  let totalAddedImpressions = 0;
  let totalAddedClicks = 0;
  let totalAddedConversions = 0;

  const updatedCampaigns = campaigns.map((cmp) => {
    if (cmp.status !== 'Active') return cmp;
    if (Array.isArray(targetCampaignIds) && targetCampaignIds.length > 0 && !targetCampaignIds.includes(cmp.id)) {
      return cmp;
    }

    const profile = evaluateCampaignAuctionProfile(cmp, {
      adGroups,
      ads,
      keywords,
      negativeKeywords,
    });

    // Determine tick budget from Daily Budget OR Total Budget
    const isTotalBudget =
      cmp.budgetType === 'total' || (Number(cmp.dailyBudget) <= 0 && Number(cmp.totalBudget) > 0);
    const totalCap = Number(cmp.totalBudget) || 0;
    const dailyCap = Number(cmp.dailyBudget) || 0;

    let tickBudget = isTotalBudget
      ? Math.min(Math.max(0, totalCap - (cmp.spent || 0)), Math.max(25, totalCap * 0.25))
      : dailyCap > 0
      ? dailyCap
      : 50;

    if (!isTotalBudget && totalCap > 0) {
      tickBudget = Math.min(tickBudget, Math.max(0, totalCap - (cmp.spent || 0)));
    }
    if (hasConfiguredWallet) {
      tickBudget = Math.min(tickBudget, remainingWalletBudget);
    }

    if (tickBudget <= 0.1) {
      campaignBreakdowns.push({
        campaignId: cmp.id,
        name: cmp.name,
        impressions: 0,
        clicks: 0,
        conversions: 0,
        spend: 0,
        qualityScore: profile.qualityScore,
        competitionLevel: profile.competitionLevel,
        competitionSharePct: profile.competitionSharePct,
        note: 'Budget cap reached',
      });
      return cmp;
    }

    // Subtle live auction jitter (0.94 to 1.06) deterministic per tick + campaign
    const seed = hashSeed(`${cmp.id}-${tickIndex}-${cmp.clicks || 0}`);
    const jitter = 0.94 + (seed % 13) * 0.01;

    // Effective CTR & CVR reward good targeting and drop under high competition
    const effectiveCtrPct = clamp(
      profile.bench.baseCtr *
        (0.68 + profile.targetingScore * 0.45) *
        profile.strategyCtrBoost *
        (1 / Math.pow(profile.competitionIndex, 0.35)),
      0.45,
      14.0
    );

    const effectiveCvrPct = clamp(
      profile.bench.baseCvr *
        (0.65 + profile.targetingScore * 0.42) *
        profile.strategyCvrBoost *
        (1 / Math.pow(profile.competitionIndex, 0.25)),
      0.5,
      16.0
    );

    // Market demand scaled by winRate and targeting quality
    const marketDemand =
      profile.bench.baseDemand *
      profile.strategyImprBoost *
      (0.7 + profile.targetingScore * 0.45) *
      jitter;

    const rawImpressions = Math.max(60, Math.round(marketDemand * profile.winRate));
    const maxAffordableClicks = Math.max(1, Math.floor(tickBudget / profile.actualCpc));
    const uncappedClicks = Math.max(1, Math.round((rawImpressions * effectiveCtrPct) / 100));

    const addedClicks = Math.min(uncappedClicks, maxAffordableClicks);
    const addedSpend = round2(Math.min(tickBudget, addedClicks * profile.actualCpc));
    const addedImpressions = Math.max(
      addedClicks,
      Math.round((addedClicks / Math.max(effectiveCtrPct, 0.4)) * 100)
    );
    const addedConversions = Math.max(
      0,
      Math.round((addedClicks * effectiveCvrPct) / 100)
    );

    if (hasConfiguredWallet) {
      remainingWalletBudget = Math.max(0, round2(remainingWalletBudget - addedSpend));
    }

    totalAddedSpend = round2(totalAddedSpend + addedSpend);
    totalAddedImpressions += addedImpressions;
    totalAddedClicks += addedClicks;
    totalAddedConversions += addedConversions;

    const nextSpent = round2((cmp.spent || 0) + addedSpend);
    const nextImpressions = (cmp.impressions || 0) + addedImpressions;
    const nextClicks = (cmp.clicks || 0) + addedClicks;
    const nextConversions = (cmp.conversions || 0) + addedConversions;
    const nextCtr = nextImpressions > 0 ? round2((nextClicks / nextImpressions) * 100) : 0;
    const nextCpa = nextConversions > 0 ? round2(nextSpent / nextConversions) : 0;
    const estRevenue = nextConversions * profile.bench.avgOrderValue;
    const nextRoas = nextSpent > 0 ? round2(estRevenue / nextSpent) : 0;

    campaignDeltas.set(cmp.id, {
      name: cmp.name,
      addedImpressions,
      addedClicks,
      addedConversions,
      addedSpend,
      qualityScore: profile.qualityScore,
      effectiveCtrPct: round2(effectiveCtrPct),
      effectiveCvrPct: round2(effectiveCvrPct),
      audiences: profile.selectedAudiences,
    });

    campaignBreakdowns.push({
      campaignId: cmp.id,
      name: cmp.name,
      impressions: addedImpressions,
      clicks: addedClicks,
      conversions: addedConversions,
      spend: addedSpend,
      cpc: profile.actualCpc,
      ctr: round2((addedClicks / Math.max(1, addedImpressions)) * 100),
      qualityScore: profile.qualityScore,
      winRatePct: Math.round(profile.winRate * 100),
      competitionLevel: profile.competitionLevel,
      competitionSharePct: profile.competitionSharePct,
      targetingScore: round2(profile.targetingScore),
    });

    return {
      ...cmp,
      spent: nextSpent,
      impressions: nextImpressions,
      clicks: nextClicks,
      ctr: nextCtr,
      conversions: nextConversions,
      cpa: nextCpa,
      roas: nextRoas,
      qualityScore: profile.qualityScore,
      competitionLevel: profile.competitionLevel,
      optimizationScore: Math.min(99, Math.max(45, profile.qualityScore * 9 + 6)),
    };
  });

  // Propagate metrics to Ad Groups
  const updatedAdGroups = adGroups.map((grp) => {
    const delta =
      campaignDeltas.get(grp.campaignId) ||
      Array.from(campaignDeltas.values()).find((d) => d.name === grp.campaignName);
    if (!delta || grp.status !== 'Active') return grp;
    const impr = (grp.impressions || 0) + delta.addedImpressions;
    const clk = (grp.clicks || 0) + delta.addedClicks;
    const conv = (grp.conversions || 0) + delta.addedConversions;
    return {
      ...grp,
      impressions: impr,
      clicks: clk,
      ctr: impr > 0 ? round2((clk / impr) * 100) : 0,
      conversions: conv,
    };
  });

  // Propagate metrics to Ads
  const updatedAds = ads.map((ad) => {
    const delta =
      campaignDeltas.get(ad.campaignId) ||
      Array.from(campaignDeltas.values()).find((d) => d.name === ad.campaignName);
    if (!delta || ad.status !== 'Active') return ad;
    const impr = (ad.impressions || 0) + delta.addedImpressions;
    const clk = (ad.clicks || 0) + delta.addedClicks;
    const conv = (ad.conversions || 0) + delta.addedConversions;
    return {
      ...ad,
      impressions: impr,
      clicks: clk,
      ctr: impr > 0 ? round2((clk / impr) * 100) : 0,
      conversions: conv,
    };
  });

  // Propagate metrics to Keywords
  const kwCountByCampaign = new Map();
  keywords.forEach((k) => {
    const key = k.campaignId || k.campaign;
    kwCountByCampaign.set(key, (kwCountByCampaign.get(key) || 0) + 1);
  });

  const updatedKeywords = keywords.map((kw) => {
    const delta =
      campaignDeltas.get(kw.campaignId) ||
      Array.from(campaignDeltas.values()).find((d) => d.name === kw.campaign);
    if (!delta || kw.status !== 'Active') return kw;
    const share = Math.max(1, kwCountByCampaign.get(kw.campaignId) || kwCountByCampaign.get(kw.campaign) || 1);
    const imprAdd = Math.max(1, Math.round(delta.addedImpressions / share));
    const clkAdd = Math.max(0, Math.round(delta.addedClicks / share));
    const convAdd = Math.max(0, Math.round(delta.addedConversions / share));
    const impr = (kw.impressions || 0) + imprAdd;
    const clk = (kw.clicks || 0) + clkAdd;
    return {
      ...kw,
      qualityScore: delta.qualityScore,
      impressions: impr,
      clicks: clk,
      ctr: impr > 0 ? round2((clk / impr) * 100) : 0,
      conversions: (kw.conversions || 0) + convAdd,
    };
  });

  // Sync / update Audiences table entries
  const audMap = new Map(audiences.map((a) => [a.name, { ...a }]));
  for (const delta of campaignDeltas.values()) {
    for (const audName of delta.audiences) {
      const cat = AUDIENCE_MAP.get(audName.toLowerCase());
      const existing = audMap.get(audName);
      if (existing) {
        existing.ctr = round2((existing.ctr + delta.effectiveCtrPct) / (existing.ctr > 0 ? 2 : 1));
        existing.convRate = round2((existing.convRate + delta.effectiveCvrPct) / (existing.convRate > 0 ? 2 : 1));
        audMap.set(audName, existing);
      } else {
        audMap.set(audName, {
          id: `aud-${hashSeed(audName).toString(36)}`,
          name: audName,
          type: cat?.category || 'In-Market',
          size: cat && cat.competition > 1.15 ? '500K – 1.2M' : '150K – 450K',
          ctr: delta.effectiveCtrPct,
          convRate: delta.effectiveCvrPct,
          status: 'Active',
        });
      }
    }
  }
  const updatedAudiences = Array.from(audMap.values());

  // Append Time Series point for charts
  const dateLabel = `Tick #${tickIndex}`;
  const tickCtr =
    totalAddedImpressions > 0 ? round2((totalAddedClicks / totalAddedImpressions) * 100) : 0;
  const tickCpa =
    totalAddedConversions > 0 ? round2(totalAddedSpend / totalAddedConversions) : 0;
  const tickRoas =
    totalAddedSpend > 0 ? round2((totalAddedConversions * 85) / totalAddedSpend) : 0;

  const updatedTimeSeries = [
    ...timeSeries,
    {
      date: dateLabel,
      impressions: totalAddedImpressions,
      clicks: totalAddedClicks,
      ctr: tickCtr,
      conversions: totalAddedConversions,
      spend: totalAddedSpend,
      cpa: tickCpa,
      roas: tickRoas,
    },
  ];

  // Update Wallet
  const updatedWallet = {
    ...wallet,
    totalExpenditure: round2((wallet.totalExpenditure || 0) + totalAddedSpend),
  };

  const avgCompShare = campaignBreakdowns.length
    ? Math.round(
        campaignBreakdowns.reduce((s, b) => s + (b.competitionSharePct || 0), 0) /
          campaignBreakdowns.length
      )
    : 0;

  const runRecord = {
    id: `sim-${Date.now().toString().slice(-5)}`,
    runAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
    engineVersion: 'DM-Auction Live v2.0',
    activeCampaigns: activeCampaigns.length,
    impressionsSimulated: totalAddedImpressions,
    clicksSimulated: totalAddedClicks,
    conversionsSimulated: totalAddedConversions,
    virtualSpend: totalAddedSpend,
    competitionShare: `${avgCompShare}%`,
    status: 'Completed',
    breakdowns: campaignBreakdowns,
  };

  return {
    ran: true,
    campaigns: updatedCampaigns,
    adGroups: updatedAdGroups,
    ads: updatedAds,
    keywords: updatedKeywords,
    audiences: updatedAudiences,
    wallet: updatedWallet,
    timeSeries: updatedTimeSeries,
    addedSpend: totalAddedSpend,
    addedImpressions: totalAddedImpressions,
    addedClicks: totalAddedClicks,
    addedConversions: totalAddedConversions,
    runRecord,
    campaignBreakdowns,
  };
}
