import React, { createContext, useContext, useState, useMemo } from 'react';
import {
  INITIAL_CAMPAIGNS,
  INITIAL_CAMPAIGN_GROUPS,
  INITIAL_AD_GROUPS,
  INITIAL_EXPERIMENTS,
} from '../data/mockCampaigns';
import { INITIAL_ADS, INITIAL_ASSETS } from '../data/mockAds';
import {
  INITIAL_KEYWORDS,
  INITIAL_NEGATIVE_KEYWORDS,
  INITIAL_SEARCH_TERMS,
  INITIAL_AUDIENCES,
} from '../data/mockTargeting';
import {
  INITIAL_CONVERSION_ACTIONS,
  INITIAL_WALLET,
  INITIAL_TRANSACTIONS,
  LEARNING_MODULES,
  PRACTICAL_EXERCISES,
  SIMULATION_HISTORY,
  INITIAL_CHANGE_HISTORY,
  TIME_SERIES_PERFORMANCE,
} from '../data/mockAnalyticsWalletLearning';
import { INITIAL_NOTIFICATIONS } from '../data/mockUsers';
import { computeCampaignTotals, runLiveAuctionSimulation } from '../services/simulationService';

const SimStateContext = createContext(null);

export function SimStateProvider({ children }) {
  const [campaigns, setCampaigns] = useState(INITIAL_CAMPAIGNS);
  const [campaignGroups, setCampaignGroups] = useState(INITIAL_CAMPAIGN_GROUPS);
  const [adGroups, setAdGroups] = useState(INITIAL_AD_GROUPS);
  const [experiments, setExperiments] = useState(INITIAL_EXPERIMENTS);
  const [ads, setAds] = useState(INITIAL_ADS);
  const [assets, setAssets] = useState(INITIAL_ASSETS);
  const [keywords, setKeywords] = useState(INITIAL_KEYWORDS);
  const [negativeKeywords, setNegativeKeywords] = useState(INITIAL_NEGATIVE_KEYWORDS);
  const [searchTerms, setSearchTerms] = useState(INITIAL_SEARCH_TERMS);
  const [audiences, setAudiences] = useState(INITIAL_AUDIENCES);
  const [conversionActions, setConversionActions] = useState(INITIAL_CONVERSION_ACTIONS);
  const [wallet, setWallet] = useState(INITIAL_WALLET);
  const [transactions, setTransactions] = useState(INITIAL_TRANSACTIONS);
  const [learningModules, setLearningModules] = useState(LEARNING_MODULES);
  const [exercises, setExercises] = useState(PRACTICAL_EXERCISES);
  const [simHistory, setSimHistory] = useState(SIMULATION_HISTORY);
  const [timeSeries, setTimeSeries] = useState(TIME_SERIES_PERFORMANCE);
  const [lastSimReport, setLastSimReport] = useState(null);
  const [changeHistory, setChangeHistory] = useState(INITIAL_CHANGE_HISTORY);
  const [notifications, setNotifications] = useState(INITIAL_NOTIFICATIONS);

  const walletBalance = useMemo(() => {
    return Number((wallet.totalFundsAdded - wallet.totalExpenditure).toFixed(2));
  }, [wallet]);

  const availableBalance = useMemo(() => {
    return Number(Math.max(0, walletBalance - wallet.reservedForActiveCampaigns).toFixed(2));
  }, [walletBalance, wallet.reservedForActiveCampaigns]);

  const campaignTotals = useMemo(() => computeCampaignTotals(campaigns), [campaigns]);

  const logChange = (entity, change, category = 'Campaign', user = '—') => {
    const entry = {
      id: `chg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
      user,
      entity,
      change,
      category,
    };
    setChangeHistory((prev) => [entry, ...prev]);
  };

  const addCampaign = (newCampaign) => {
    const item = {
      ...newCampaign,
      id: `cmp-${Date.now().toString().slice(-4)}`,
      spent: 0,
      impressions: 0,
      clicks: 0,
      ctr: 0,
      conversions: 0,
      cpa: 0,
      roas: 0,
      optimizationScore: null,
    };
    setCampaigns((prev) => [item, ...prev]);
    logChange(item.name, `Created ${item.type} campaign (${item.status})`, 'Campaign');
    return item;
  };

  const updateCampaign = (id, updates) => {
    setCampaigns((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const next = { ...c, ...updates };
        if (updates.status && updates.status !== c.status) {
          logChange(c.name, `Changed status from ${c.status} to ${updates.status}`, 'Status');
        } else {
          logChange(c.name, 'Updated campaign configuration / budget', 'Campaign');
        }
        return next;
      })
    );
  };

  const toggleCampaignStatus = (id) => {
    const target = campaigns.find((c) => c.id === id);
    if (!target) return null;
    const nextStatus = target.status === 'Active' ? 'Paused' : 'Active';
    updateCampaign(id, { status: nextStatus });
    return nextStatus;
  };

  const addAd = (adPayload) => {
    const created = {
      ...adPayload,
      id: `ad-${Date.now().toString().slice(-4)}`,
      impressions: 0,
      clicks: 0,
      ctr: 0,
      conversions: 0,
    };
    setAds((prev) => [created, ...prev]);
    logChange(created.name, `Created ${created.type} creative`, 'Creative');
    return created;
  };

  const addVirtualFunds = (amount, note = '') => {
    const val = Number(amount);
    if (Number.isNaN(val) || val <= 0) return;
    setWallet((prev) => ({
      ...prev,
      totalFundsAdded: Number((prev.totalFundsAdded + val).toFixed(2)),
    }));
    const newBal = Number((walletBalance + val).toFixed(2));
    setTransactions((prev) => [
      {
        id: `tx-${Date.now().toString().slice(-4)}`,
        date: new Date().toISOString().slice(0, 16).replace('T', ' '),
        type: 'Virtual Grant',
        description: note || 'Virtual Credit Allocation',
        amount: val,
        balanceAfter: newBal,
        status: 'Completed',
      },
      ...prev,
    ]);
  };

  const applySimulationResult = (result, currentWallet, currentTransactions) => {
    if (!result.ran) return;
    setCampaigns(result.campaigns);
    setAdGroups(result.adGroups);
    setAds(result.ads);
    setKeywords(result.keywords);
    setAudiences(result.audiences);
    setWallet(result.wallet);
    setTimeSeries(result.timeSeries);
    if (result.runRecord) {
      setSimHistory((prev) => [result.runRecord, ...prev]);
      setLastSimReport(result.runRecord);
    }
    if (result.addedSpend > 0) {
      const nextBal = Number(
        (
          (result.wallet.totalFundsAdded || 0) - (result.wallet.totalExpenditure || 0)
        ).toFixed(2)
      );
      setTransactions([
        {
          id: `tx-${Date.now().toString().slice(-5)}`,
          date: new Date().toISOString().slice(0, 16).replace('T', ' '),
          type: 'Simulation Spend',
          description: `Live Auction Cycle (${result.addedClicks} clicks, ${result.addedImpressions} impr.)`,
          amount: -result.addedSpend,
          balanceAfter: nextBal,
          status: 'Completed',
        },
        ...currentTransactions,
      ]);
    }
    logChange(
      'Live Auction Engine',
      `Simulated ${result.addedImpressions.toLocaleString()} impressions, ${result.addedClicks.toLocaleString()} clicks, ${result.addedConversions} conversions`,
      'Simulation'
    );
  };

  const runSimulationStep = (targetCampaignIds = null) => {
    const result = runLiveAuctionSimulation({
      campaigns,
      adGroups,
      ads,
      keywords,
      negativeKeywords,
      audiences,
      wallet,
      timeSeries,
      targetCampaignIds,
    });
    if (result.ran) {
      applySimulationResult(result, wallet, transactions);
    }
    return result;
  };

  /**
   * Publishes a full campaign flow (Campaign + Ad Group + Keywords + Negative Keywords + Ad Creative).
   * Starts the initial live auction simulation ONLY after publishing.
   */
  const publishFullCampaign = ({
    editingId = null,
    campaignPayload,
    adGroupPayload,
    keywordPayloads = [],
    negativeKeywordPayloads = [],
    adPayload,
    startSimulation = true,
  }) => {
    const stamp = Date.now().toString().slice(-5);
    const campaignId = editingId || `cmp-${stamp}`;

    const campaignItem = editingId
      ? {
          ...(campaigns.find((c) => c.id === editingId) || {}),
          ...campaignPayload,
          id: campaignId,
          status: campaignPayload.status || 'Active',
        }
      : {
          ...campaignPayload,
          id: campaignId,
          status: campaignPayload.status || 'Active',
          spent: 0,
          impressions: 0,
          clicks: 0,
          ctr: 0,
          conversions: 0,
          cpa: 0,
          roas: 0,
          optimizationScore: null,
        };

    const nextCampaigns = editingId
      ? campaigns.map((c) => (c.id === editingId ? campaignItem : c))
      : [campaignItem, ...campaigns];

    let nextAdGroups = adGroups;
    if (adGroupPayload && adGroupPayload.name) {
      const existingGroup = editingId
        ? adGroups.find((g) => g.campaignId === editingId)
        : null;
      if (existingGroup) {
        nextAdGroups = adGroups.map((g) =>
          g.id === existingGroup.id
            ? {
                ...g,
                ...adGroupPayload,
                campaignId,
                campaignName: campaignItem.name,
                keywordsCount: keywordPayloads.length,
              }
            : g
        );
      } else {
        nextAdGroups = [
          {
            id: `adg-${stamp}`,
            campaignId,
            campaignName: campaignItem.name,
            name: adGroupPayload.name,
            defaultBid: Number(adGroupPayload.defaultBid) || 0,
            status: 'Active',
            keywordsCount: keywordPayloads.length,
            impressions: 0,
            clicks: 0,
            ctr: 0,
            conversions: 0,
          },
          ...adGroups,
        ];
      }
    }

    let nextKeywords = keywords;
    if (keywordPayloads.length > 0) {
      const filtered = editingId
        ? keywords.filter((k) => k.campaignId !== editingId)
        : keywords;
      const createdKws = keywordPayloads.map((kw, idx) => ({
        id: `kw-${stamp}-${idx}`,
        campaignId,
        keyword: kw.keyword,
        matchType: kw.matchType || 'Phrase',
        campaign: campaignItem.name,
        maxCpc: Number(kw.maxCpc) || Number(adGroupPayload?.defaultBid) || 0,
        qualityScore: '—',
        impressions: 0,
        clicks: 0,
        ctr: 0,
        conversions: 0,
        status: 'Active',
      }));
      nextKeywords = [...createdKws, ...filtered];
    }

    let nextNegKeywords = negativeKeywords;
    if (negativeKeywordPayloads.length > 0) {
      const filteredNeg = editingId
        ? negativeKeywords.filter((n) => n.appliedTo !== campaignItem.name)
        : negativeKeywords;
      const createdNegs = negativeKeywordPayloads.map((term, idx) => ({
        id: `nkw-${stamp}-${idx}`,
        term,
        matchType: 'Phrase',
        level: 'Campaign',
        appliedTo: campaignItem.name,
        addedOn: new Date().toISOString().slice(0, 10),
      }));
      nextNegKeywords = [...createdNegs, ...filteredNeg];
    }

    let nextAds = ads;
    if (adPayload && adPayload.headline1) {
      const existingAd = editingId ? ads.find((a) => a.campaignId === editingId) : null;
      if (existingAd) {
        nextAds = ads.map((a) =>
          a.id === existingAd.id
            ? {
                ...a,
                ...adPayload,
                campaignId,
                campaignName: campaignItem.name,
                adGroupName: adGroupPayload?.name || a.adGroupName,
              }
            : a
        );
      } else {
        nextAds = [
          {
            ...adPayload,
            id: `ad-${stamp}`,
            campaignId,
            campaignName: campaignItem.name,
            adGroupName: adGroupPayload?.name || 'Default Ad Group',
            status: 'Active',
            impressions: 0,
            clicks: 0,
            ctr: 0,
            conversions: 0,
          },
          ...ads,
        ];
      }
    }

    setCampaigns(nextCampaigns);
    setAdGroups(nextAdGroups);
    setKeywords(nextKeywords);
    setNegativeKeywords(nextNegKeywords);
    setAds(nextAds);

    logChange(
      campaignItem.name,
      editingId
        ? `Updated & published campaign "${campaignItem.name}"`
        : `Published campaign "${campaignItem.name}" with Ad Group & Ad Creative`,
      'Campaign'
    );

    let simResult = null;
    if (startSimulation && campaignItem.status === 'Active') {
      simResult = runLiveAuctionSimulation({
        campaigns: nextCampaigns,
        adGroups: nextAdGroups,
        ads: nextAds,
        keywords: nextKeywords,
        negativeKeywords: nextNegKeywords,
        audiences,
        wallet,
        timeSeries,
        targetCampaignIds: [campaignId],
      });
      if (simResult.ran) {
        applySimulationResult(simResult, wallet, transactions);
      }
    }

    return { campaign: campaignItem, simResult };
  };

  const toggleLessonComplete = (moduleId, lessonId) => {
    setLearningModules((prev) =>
      prev.map((m) =>
        m.id !== moduleId
          ? m
          : {
              ...m,
              lessons: m.lessons.map((l) =>
                l.id === lessonId ? { ...l, completed: !l.completed } : l
              ),
            }
      )
    );
  };

  const submitExercise = (exerciseId, score) => {
    setExercises((prev) =>
      prev.map((ex) =>
        ex.id === exerciseId ? { ...ex, score, status: 'Completed' } : ex
      )
    );
  };

  const markNotificationRead = (id) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const markAllNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  return (
    <SimStateContext.Provider
      value={{
        campaigns,
        setCampaigns,
        campaignGroups,
        setCampaignGroups,
        adGroups,
        setAdGroups,
        experiments,
        setExperiments,
        ads,
        setAds,
        assets,
        setAssets,
        keywords,
        setKeywords,
        negativeKeywords,
        setNegativeKeywords,
        searchTerms,
        setSearchTerms,
        audiences,
        setAudiences,
        conversionActions,
        setConversionActions,
        wallet,
        setWallet,
        walletBalance,
        availableBalance,
        transactions,
        learningModules,
        toggleLessonComplete,
        exercises,
        submitExercise,
        simHistory,
        setSimHistory,
        timeSeries,
        setTimeSeries,
        lastSimReport,
        changeHistory,
        logChange,
        notifications,
        markNotificationRead,
        markAllNotificationsRead,
        campaignTotals,
        addCampaign,
        updateCampaign,
        toggleCampaignStatus,
        addAd,
        addVirtualFunds,
        runSimulationStep,
        publishFullCampaign,
      }}
    >
      {children}
    </SimStateContext.Provider>
  );
}

export function useSimState() {
  const ctx = useContext(SimStateContext);
  if (!ctx) throw new Error('useSimState must be used within SimStateProvider');
  return ctx;
}
