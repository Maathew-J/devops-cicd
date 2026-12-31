import { db, runInTransaction } from '../db/database.js';
import {
  formatCampaignRow,
  formatStamp,
  formatWalletResponse,
  makeId,
  nowIso,
  round2,
  todayDate,
} from '../utils/helpers.js';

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

const AUDIENCE_COMPETITION = {
  'apparel & accessories': 1.2,
  'arts & theater enthusiasts': 0.78,
  'auto & vehicles': 1.28,
  'avid investors & personal finance': 1.3,
  'b2b software & saas buyers': 1.32,
  'banking & financial services': 1.35,
  'beauty & personal care': 1.15,
  'book lovers & literature': 0.75,
  'business & industrial services': 1.12,
  'business professionals & executives': 1.18,
  'career & employment seekers': 0.95,
  'cloud computing & it decision makers': 1.34,
  'coffee shop regulars & foodies': 0.88,
  'consumer electronics shoppers': 1.24,
  'cooking & culinary enthusiasts': 0.82,
  'credit & lending services': 1.38,
  'crm & marketing automation buyers': 1.3,
  'cybersecurity & enterprise software': 1.33,
  'digital marketing & advertising pros': 1.25,
  'diyers & home improvement': 0.94,
  'e-commerce & online shoppers': 1.22,
  'education & online courses': 0.92,
  'entertainment & movie buffs': 0.84,
  'entrepreneurship & small business owners': 1.16,
  'fashion & luxury shoppers': 1.2,
  'fitness & wellness buffs': 1.05,
  'gaming & esports enthusiasts': 1.02,
  'green living & sustainability': 0.8,
  'health & medical services': 1.22,
  'home & garden shoppers': 1.04,
  'hr, recruiting & payroll solutions': 1.24,
  'insurance buyers (auto, home & life)': 1.4,
  'luxury travelers & frequent flyers': 1.18,
  'mobile app & productivity users': 1.06,
  'music & live concert fans': 0.85,
  'news & current affairs readers': 0.86,
  'outdoor & adventure enthusiasts': 0.9,
  'parents & family shoppers': 1.05,
  'pet lovers & pet care buyers': 0.98,
  'photography & creative creators': 0.87,
  'real estate & home buyers': 1.34,
  'restaurants & dining out': 0.95,
  'retail & bargain hunters': 1.14,
  'smartphones & mobile devices': 1.26,
  'software & web development tools': 1.22,
  'sports & athletics fans': 0.96,
  'startup founders & venture ecosystem': 1.15,
  'tech early adopters': 1.12,
  'telecommunications & internet services': 1.25,
  'travel & hotel bookings': 1.27,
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

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function hashSeed(str) {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function evaluateCampaignAuction(campaign, { adGroups, ads, keywords, negativeKeywords }) {
  const bench = CHANNEL_BENCHMARKS[campaign.type] || CHANNEL_BENCHMARKS.Search;
  const selectedAudiences = Array.isArray(campaign.targetAudiences) ? campaign.targetAudiences : [];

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

  const uniqueKeywords = Array.from(
    new Set(
      [...(campaign.keywords || []), ...linkedKeywords.map((k) => k.keyword)]
        .map((k) => String(k || '').trim().toLowerCase())
        .filter(Boolean)
    )
  );

  // 1. Industry competition share
  const audComps = selectedAudiences.map((a) => AUDIENCE_COMPETITION[a.toLowerCase()] ?? 1.0);
  const avgAudComp = audComps.length ? audComps.reduce((s, v) => s + v, 0) / audComps.length : 1.0;

  const locs = Array.isArray(campaign.locations) ? campaign.locations : [];
  const locComps = locs.map((l) => LOCATION_COMPETITION[l] ?? 1.0);
  const avgLocComp = locComps.length ? locComps.reduce((s, v) => s + v, 0) / locComps.length : 1.0;

  const highHits = uniqueKeywords.filter((kw) =>
    HIGH_COMPETITION_TOKENS.some((tok) => kw.includes(tok))
  ).length;
  const kwCompBoost = uniqueKeywords.length ? 1 + Math.min(0.28, (highHits / uniqueKeywords.length) * 0.28) : 1.0;

  const competitionIndex = clamp(avgAudComp * 0.55 + avgLocComp * 0.25 + kwCompBoost * 0.2, 0.7, 1.48);
  const competitionSharePct = Math.round(clamp((competitionIndex - 0.5) * 82, 22, 92));
  const competitionLevel =
    competitionIndex >= 1.15 ? 'High' : competitionIndex >= 0.92 ? 'Medium' : 'Low';

  // 2. Targeting & settings quality
  const objectiveFit = OBJECTIVE_FIT[campaign.objective]?.[campaign.type] ?? 0.95;

  let audienceScore = 0.55;
  if (selectedAudiences.length >= 2 && selectedAudiences.length <= 6) audienceScore = 1.32;
  else if (selectedAudiences.length === 1) audienceScore = 1.02;
  else if (selectedAudiences.length <= 12) audienceScore = 1.12;
  else if (selectedAudiences.length > 12) audienceScore = 0.82;

  const audWords = new Set(
    selectedAudiences.join(' ').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3)
  );
  const alignedCount = uniqueKeywords.filter((kw) =>
    kw.split(/\s+/).some((tok) => audWords.has(tok))
  ).length;
  const alignmentBonus = alignedCount > 0 ? 1.15 : 1.0;

  let keywordScore = 0.78;
  if (uniqueKeywords.length >= 3 && uniqueKeywords.length <= 10) keywordScore = 1.18;
  else if (uniqueKeywords.length >= 1 && uniqueKeywords.length < 3) keywordScore = 0.98;
  else if (uniqueKeywords.length > 10) keywordScore = 0.92;

  const hasTightMatch = linkedKeywords.some((k) => k.matchType === 'Exact' || k.matchType === 'Phrase');
  const matchMultiplier = hasTightMatch ? 1.1 : 0.96;
  const negativeBonus = linkedNegatives.length > 0 ? 1.08 : 1.0;

  let creativeScore = 0.82;
  if (linkedAds.length > 0) {
    const ad = linkedAds[0];
    const completeness =
      (ad.headline1 ? 1 : 0) +
      (ad.headline2 ? 1 : 0) +
      (ad.description1 && ad.description1.length >= 20 ? 1 : 0) +
      (ad.displayUrl ? 1 : 0) +
      (ad.cta ? 1 : 0);
    creativeScore = completeness >= 4 ? 1.24 : completeness >= 2 ? 1.04 : 0.86;
  }

  const locMultiplier = locs.length >= 1 && locs.length <= 4 ? 1.08 : locs.length > 4 ? 0.96 : 0.72;
  const grpMultiplier = linkedAdGroups.length > 0 ? 1.08 : 0.92;

  const targetingScore = clamp(
    objectiveFit *
      audienceScore *
      alignmentBonus *
      keywordScore *
      matchMultiplier *
      negativeBonus *
      creativeScore *
      locMultiplier *
      grpMultiplier,
    0.42,
    2.15
  );
  const qualityScore = Math.round(clamp(4.2 + (targetingScore - 0.5) * 3.8, 2, 10));

  // 3. Bidding & Ad Rank
  const marketClearingCpc = round2(bench.baseCpc * competitionIndex);
  const strategy = String(campaign.biddingStrategy || '');
  const isManual = strategy.toLowerCase().includes('manual');
  const manualBid = Number(campaign.manualBidAmount) || Number(linkedAdGroups[0]?.defaultBid) || 0;

  let effectiveBid = marketClearingCpc * 1.1;
  let strategyCtrBoost = 1.0;
  let strategyCvrBoost = 1.0;
  let strategyImprBoost = 1.0;

  if (isManual) {
    effectiveBid = manualBid > 0 ? manualBid : marketClearingCpc * 0.75;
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

  const userAdRank = effectiveBid * qualityScore;
  const competitorAdRank = marketClearingCpc * 6.5 * competitionIndex;
  const winRate = clamp(userAdRank / (userAdRank + competitorAdRank), 0.12, 0.92);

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
    actualCpc,
    winRate,
    strategyCtrBoost,
    strategyCvrBoost,
    strategyImprBoost,
    linkedAdGroups,
    linkedAds,
    linkedKeywords,
  };
}

export function executeUserSimulation(userId, targetCampaignIds = null) {
  const rawCampaigns = db
    .prepare("SELECT * FROM campaigns WHERE userId = ? AND status = 'Active' ORDER BY createdAt DESC")
    .all(userId)
    .map((r) => formatCampaignRow(r));

  const activeCampaigns =
    Array.isArray(targetCampaignIds) && targetCampaignIds.length > 0
      ? rawCampaigns.filter((c) => targetCampaignIds.includes(c.id))
      : rawCampaigns;

  if (activeCampaigns.length === 0) {
    return {
      ran: false,
      reason: 'no_active_campaigns',
      addedImpressions: 0,
      addedClicks: 0,
      addedConversions: 0,
      addedSpend: 0,
      breakdowns: [],
    };
  }

  const adGroups = db.prepare('SELECT * FROM ad_groups WHERE userId = ?').all(userId);
  const ads = db.prepare('SELECT * FROM ads WHERE userId = ?').all(userId);
  const keywords = db.prepare('SELECT * FROM keywords WHERE userId = ?').all(userId);
  const negativeKeywords = db.prepare('SELECT * FROM negative_keywords WHERE userId = ?').all(userId);
  const walletRow = db.prepare('SELECT * FROM wallets WHERE userId = ?').get(userId);

  const hasWalletFunds = walletRow && Number(walletRow.totalFundsAdded) > 0;
  let remainingWallet = hasWalletFunds
    ? Math.max(0, Number(walletRow.totalFundsAdded) - Number(walletRow.totalExpenditure || 0))
    : Infinity;

  const ts = nowIso();
  const stamp = formatStamp();
  const breakdowns = [];
  let totalAddedSpend = 0;
  let totalAddedImpressions = 0;
  let totalAddedClicks = 0;
  let totalAddedConversions = 0;

  runInTransaction(() => {
    const updateCampaignStmt = db.prepare(`
      UPDATE campaigns
      SET spent = ?, impressions = ?, clicks = ?, ctr = ?, conversions = ?, cpa = ?, roas = ?,
          competitionLevel = ?, qualityScore = ?, optimizationScore = ?, updatedAt = ?
      WHERE id = ? AND userId = ?
    `);

    const updateGroupStmt = db.prepare(`
      UPDATE ad_groups SET impressions = ?, clicks = ?, ctr = ?, conversions = ? WHERE id = ? AND userId = ?
    `);
    const updateAdStmt = db.prepare(`
      UPDATE ads SET impressions = ?, clicks = ?, ctr = ?, conversions = ? WHERE id = ? AND userId = ?
    `);
    const updateKwStmt = db.prepare(`
      UPDATE keywords SET qualityScore = ?, impressions = ?, clicks = ?, ctr = ?, conversions = ? WHERE id = ? AND userId = ?
    `);

    for (const cmp of activeCampaigns) {
      const profile = evaluateCampaignAuction(cmp, {
        adGroups,
        ads,
        keywords,
        negativeKeywords,
      });

      const isTotal = cmp.budgetType === 'total' || (cmp.dailyBudget <= 0 && cmp.totalBudget > 0);
      let tickBudget = isTotal
        ? Math.min(Math.max(0, cmp.totalBudget - cmp.spent), Math.max(25, cmp.totalBudget * 0.25))
        : cmp.dailyBudget > 0
        ? cmp.dailyBudget
        : 50;

      if (!isTotal && cmp.totalBudget > 0) {
        tickBudget = Math.min(tickBudget, Math.max(0, cmp.totalBudget - cmp.spent));
      }
      if (hasWalletFunds) {
        tickBudget = Math.min(tickBudget, remainingWallet);
      }

      if (tickBudget <= 0.1) {
        breakdowns.push({
          campaignId: cmp.id,
          name: cmp.name,
          impressions: 0,
          clicks: 0,
          conversions: 0,
          spend: 0,
          qualityScore: profile.qualityScore,
          competitionLevel: profile.competitionLevel,
          competitionSharePct: profile.competitionSharePct,
        });
        continue;
      }

      const seed = hashSeed(`${cmp.id}-${cmp.clicks}-${stamp}`);
      const jitter = 0.94 + (seed % 13) * 0.01;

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
      const addedConversions = Math.max(0, Math.round((addedClicks * effectiveCvrPct) / 100));

      if (hasWalletFunds) {
        remainingWallet = Math.max(0, round2(remainingWallet - addedSpend));
      }

      totalAddedSpend = round2(totalAddedSpend + addedSpend);
      totalAddedImpressions += addedImpressions;
      totalAddedClicks += addedClicks;
      totalAddedConversions += addedConversions;

      const nextSpent = round2(cmp.spent + addedSpend);
      const nextImpressions = cmp.impressions + addedImpressions;
      const nextClicks = cmp.clicks + addedClicks;
      const nextConversions = cmp.conversions + addedConversions;
      const nextCtr = nextImpressions > 0 ? round2((nextClicks / nextImpressions) * 100) : 0;
      const nextCpa = nextConversions > 0 ? round2(nextSpent / nextConversions) : 0;
      const nextRoas = nextSpent > 0 ? round2((nextConversions * profile.bench.avgOrderValue) / nextSpent) : 0;
      const optScore = Math.min(99, Math.max(45, profile.qualityScore * 9 + 6));

      updateCampaignStmt.run(
        nextSpent,
        nextImpressions,
        nextClicks,
        nextCtr,
        nextConversions,
        nextCpa,
        nextRoas,
        profile.competitionLevel,
        profile.qualityScore,
        optScore,
        ts,
        cmp.id,
        userId
      );

      for (const grp of profile.linkedAdGroups) {
        if (grp.status !== 'Active') continue;
        const impr = (grp.impressions || 0) + addedImpressions;
        const clk = (grp.clicks || 0) + addedClicks;
        updateGroupStmt.run(
          impr,
          clk,
          impr > 0 ? round2((clk / impr) * 100) : 0,
          (grp.conversions || 0) + addedConversions,
          grp.id,
          userId
        );
      }

      for (const ad of profile.linkedAds) {
        if (ad.status !== 'Active') continue;
        const impr = (ad.impressions || 0) + addedImpressions;
        const clk = (ad.clicks || 0) + addedClicks;
        updateAdStmt.run(
          impr,
          clk,
          impr > 0 ? round2((clk / impr) * 100) : 0,
          (ad.conversions || 0) + addedConversions,
          ad.id,
          userId
        );
      }

      const kwCount = Math.max(1, profile.linkedKeywords.length);
      for (const kw of profile.linkedKeywords) {
        if (kw.status !== 'Active') continue;
        const impr = (kw.impressions || 0) + Math.max(1, Math.round(addedImpressions / kwCount));
        const clk = (kw.clicks || 0) + Math.max(0, Math.round(addedClicks / kwCount));
        updateKwStmt.run(
          profile.qualityScore,
          impr,
          clk,
          impr > 0 ? round2((clk / impr) * 100) : 0,
          (kw.conversions || 0) + Math.max(0, Math.round(addedConversions / kwCount)),
          kw.id,
          userId
        );
      }

      breakdowns.push({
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
      });
    }

    const runId = makeId('sim');
    db.prepare(`
      INSERT INTO simulation_runs
        (id, userId, runAt, engineVersion, activeCampaigns, impressionsSimulated, clicksSimulated, conversionsSimulated, virtualSpend, status)
      VALUES (?, ?, ?, 'DM-Auction Live v2.0', ?, ?, ?, ?, ?, 'Completed')
    `).run(
      runId,
      userId,
      stamp,
      activeCampaigns.length,
      totalAddedImpressions,
      totalAddedClicks,
      totalAddedConversions,
      totalAddedSpend
    );

    // Upsert today's time series bucket
    const dateKey = todayDate();
    const existingTs = db
      .prepare('SELECT * FROM time_series_metrics WHERE userId = ? AND date = ?')
      .get(userId, dateKey);

    const tsImpr = (existingTs?.impressions || 0) + totalAddedImpressions;
    const tsClicks = (existingTs?.clicks || 0) + totalAddedClicks;
    const tsConv = (existingTs?.conversions || 0) + totalAddedConversions;
    const tsSpend = round2((existingTs?.spend || 0) + totalAddedSpend);
    const tsCtr = tsImpr > 0 ? round2((tsClicks / tsImpr) * 100) : 0;
    const tsCpa = tsConv > 0 ? round2(tsSpend / tsConv) : 0;
    const tsRoas = tsSpend > 0 ? round2((tsConv * 85) / tsSpend) : 0;

    db.prepare(`
      INSERT INTO time_series_metrics (id, userId, date, impressions, clicks, ctr, conversions, spend, cpa, roas)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(userId, date) DO UPDATE SET
        impressions = excluded.impressions,
        clicks = excluded.clicks,
        ctr = excluded.ctr,
        conversions = excluded.conversions,
        spend = excluded.spend,
        cpa = excluded.cpa,
        roas = excluded.roas
    `).run(
      existingTs?.id || makeId('ts'),
      userId,
      dateKey,
      tsImpr,
      tsClicks,
      tsCtr,
      tsConv,
      tsSpend,
      tsCpa,
      tsRoas
    );

    if (hasWalletFunds && totalAddedSpend > 0) {
      const nextExp = round2(Number(walletRow.totalExpenditure || 0) + totalAddedSpend);
      db.prepare('UPDATE wallets SET totalExpenditure = ?, updatedAt = ? WHERE userId = ?').run(
        nextExp,
        ts,
        userId
      );
      const nextBal = round2(Number(walletRow.totalFundsAdded) - nextExp);
      db.prepare(`
        INSERT INTO transactions (id, userId, date, type, description, amount, balanceAfter, status, createdAt)
        VALUES (?, ?, ?, 'Simulation Spend', ?, ?, ?, 'Completed', ?)
      `).run(
        makeId('tx'),
        userId,
        stamp,
        `Live Auction Cycle (${totalAddedClicks} clicks, ${totalAddedImpressions} impr.)`,
        -totalAddedSpend,
        nextBal,
        ts
      );
    }

    db.prepare(`
      INSERT INTO change_history (id, userId, timestamp, user, entity, change, category)
      VALUES (?, ?, ?, 'System', 'Live Auction Engine', ?, 'Simulation')
    `).run(
      makeId('chg'),
      userId,
      stamp,
      `Simulated ${totalAddedImpressions} impressions, ${totalAddedClicks} clicks, ${totalAddedConversions} conversions`
    );
  });

  const updatedWallet = formatWalletResponse(
    db.prepare('SELECT * FROM wallets WHERE userId = ?').get(userId)
  );

  return {
    ran: true,
    addedImpressions: totalAddedImpressions,
    addedClicks: totalAddedClicks,
    addedConversions: totalAddedConversions,
    addedSpend: totalAddedSpend,
    breakdowns,
    wallet: updatedWallet,
  };
}
