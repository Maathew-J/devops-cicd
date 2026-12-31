import React, { useState, useEffect, useMemo } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Rocket,
  Search,
  Pencil,
  X,
  DollarSign,
} from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button, FormField, inputClassName } from '../../components/ui/FormControls';
import { GOOGLE_AUDIENCE_CATEGORIES } from '../../data/mockTargeting';
import { INDIA_STATES, INDIA_STATES_DISTRICTS } from '../../data/indiaLocations';
import { AD_TYPES } from '../../data/mockAds';
import { useSimState } from '../../hooks/useSimState';
import { useToast } from '../../hooks/useToast';
import { validatePositiveNumber, validateRequired } from '../../utils/validators';
import { formatCurrency } from '../../utils/formatters';

const STEPS = [
  'Campaign Settings',
  'Ad Group Settings',
  'Ads Creation',
  'Review & Publish',
];

const OBJECTIVES = ['Sales', 'Leads', 'Website Traffic', 'Brand Awareness', 'App Promotion'];
const TYPES = ['Search', 'Display', 'Video', 'Shopping', 'App', 'Demand Gen', 'Performance Max'];
const LOCATION_OPTIONS = ['United States', 'Canada', 'United Kingdom', 'Germany', 'Australia', 'India'];
const BIDDING_OPTIONS = [
  'Target CPA ($24.00)',
  'Maximize Conversions',
  'Maximize Clicks',
  'Target ROAS (400%)',
  'Manual Bidding (Manual CPC)',
  'Target CPM ($8.50)',
];

const TYPE_TO_AD_FORMAT = {
  Search: 'Search Ads',
  Display: 'Display Ads',
  Video: 'Video Ads',
  Shopping: 'Shopping Ads',
  App: 'App Ads',
  'Demand Gen': 'Demand Gen Ads',
  'Performance Max': 'Performance Max Assets',
};

const INITIAL_FORM = {
  // Step 1: Campaign Settings
  name: '',
  group: '',
  objective: '',
  type: '',
  targetAudiences: [],
  locations: [],
  indiaState: '',
  indiaDistricts: [],
  budgetType: 'daily', // 'daily' | 'total' (mutually exclusive)
  budgetAmount: '',
  biddingStrategy: '',
  manualBidAmount: '',

  // Step 2: Ad Group Settings
  adGroupName: '',
  defaultBid: '',
  matchType: 'Phrase',
  keywordsText: '',
  negativeKeywordsText: '',

  // Step 3: Ads Creation
  adFormat: 'Search Ads',
  adName: '',
  headline1: '',
  headline2: '',
  description1: '',
  displayUrl: '',
  cta: 'Learn More',
};

function isManualBiddingSelected(strategy) {
  return String(strategy || '').toLowerCase().includes('manual');
}

export function CampaignWizardModal({ isOpen, onClose, editingCampaign = null }) {
  const {
    adGroups,
    ads,
    keywords,
    negativeKeywords,
    availableBalance,
    publishFullCampaign,
  } = useSimState();
  const { addToast } = useToast();

  const [step, setStep] = useState(0);
  const [form, setForm] = useState(INITIAL_FORM);
  const [error, setError] = useState('');
  const [audienceSearch, setAudienceSearch] = useState('');
  const [audienceFilter, setAudienceFilter] = useState('All');

  useEffect(() => {
    if (!isOpen) return;
    setStep(0);
    setError('');
    setAudienceSearch('');
    setAudienceFilter('All');

    if (editingCampaign) {
      const linkedGroup = adGroups.find(
        (g) => g.campaignId === editingCampaign.id || g.campaignName === editingCampaign.name
      );
      const linkedAd = ads.find(
        (a) => a.campaignId === editingCampaign.id || a.campaignName === editingCampaign.name
      );
      const linkedKws = keywords.filter(
        (k) => k.campaignId === editingCampaign.id || k.campaign === editingCampaign.name
      );
      const linkedNegs = negativeKeywords.filter(
        (n) => n.appliedTo === editingCampaign.name
      );

      const initialAudiences = Array.isArray(editingCampaign.targetAudiences)
        ? editingCampaign.targetAudiences
        : editingCampaign.targetAudience
        ? editingCampaign.targetAudience.split(',').map((s) => s.trim()).filter(Boolean)
        : [];

      const hasTotalOnly =
        editingCampaign.budgetType === 'total' ||
        (Number(editingCampaign.dailyBudget) <= 0 && Number(editingCampaign.totalBudget) > 0);
      const resolvedBudgetType = hasTotalOnly ? 'total' : 'daily';
      const resolvedBudgetAmount = hasTotalOnly
        ? editingCampaign.totalBudget ?? ''
        : editingCampaign.dailyBudget ?? '';

      const rawBidding = editingCampaign.biddingStrategy || '';
      const normalizedBidding =
        rawBidding === 'Manual CPC' ? 'Manual Bidding (Manual CPC)' : rawBidding;

      setForm({
        name: editingCampaign.name || '',
        group: editingCampaign.group || '',
        objective: editingCampaign.objective || '',
        type: editingCampaign.type || '',
        targetAudiences: initialAudiences,
        locations: editingCampaign.locations || [],
        indiaState: editingCampaign.indiaState || '',
        indiaDistricts: editingCampaign.indiaDistricts || [],
        budgetType: resolvedBudgetType,
        budgetAmount: resolvedBudgetAmount,
        biddingStrategy: normalizedBidding,
        manualBidAmount: editingCampaign.manualBidAmount ?? linkedGroup?.defaultBid ?? '',

        adGroupName: linkedGroup?.name || `${editingCampaign.name || 'Campaign'} — Ad Group 1`,
        defaultBid: linkedGroup?.defaultBid ?? editingCampaign.manualBidAmount ?? '1.50',
        matchType: linkedKws[0]?.matchType || 'Phrase',
        keywordsText:
          linkedKws.length > 0
            ? linkedKws.map((k) => k.keyword).join(', ')
            : (editingCampaign.keywords || []).join(', '),
        negativeKeywordsText: linkedNegs.map((n) => n.term).join(', '),

        adFormat: linkedAd?.type || TYPE_TO_AD_FORMAT[editingCampaign.type] || 'Search Ads',
        adName: linkedAd?.name || '',
        headline1: linkedAd?.headline1 || '',
        headline2: linkedAd?.headline2 || '',
        description1: linkedAd?.description1 || '',
        displayUrl: linkedAd?.displayUrl || '',
        cta: linkedAd?.cta || 'Learn More',
      });
    } else {
      setForm(INITIAL_FORM);
    }
  }, [isOpen, editingCampaign, adGroups, ads, keywords, negativeKeywords]);

  const filteredAudiences = useMemo(() => {
    return GOOGLE_AUDIENCE_CATEGORIES.filter((item) => {
      if (audienceFilter !== 'All' && item.category !== audienceFilter) return false;
      if (audienceSearch.trim()) {
        const q = audienceSearch.toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [audienceSearch, audienceFilter]);

  const validateCurrentStep = () => {
    if (step === 0) {
      const nameErr = validateRequired(form.name, 'Campaign name');
      if (nameErr) return nameErr;
      if (!form.objective) return 'Select a campaign objective.';
      if (!form.type) return 'Select a campaign type.';
      if (form.targetAudiences.length === 0) {
        return 'Select at least one target audience category.';
      }
      if (form.locations.length === 0) return 'Select at least one target location.';
      if (form.locations.includes('India') && !form.indiaState) {
        return 'Select an Indian state for India location targeting.';
      }
      const budgetLabel = form.budgetType === 'total' ? 'Total Budget' : 'Daily Budget';
      const budgetErr = validatePositiveNumber(form.budgetAmount, budgetLabel, 1);
      if (budgetErr) return budgetErr;
      if (!form.biddingStrategy) return 'Select a bidding strategy.';
      if (isManualBiddingSelected(form.biddingStrategy)) {
        const bidErr = validatePositiveNumber(form.manualBidAmount, 'Manual bid amount', 0.05);
        if (bidErr) return bidErr;
      }
    }

    if (step === 1) {
      const grpErr = validateRequired(form.adGroupName, 'Ad group name');
      if (grpErr) return grpErr;
      const bidErr = validatePositiveNumber(form.defaultBid, 'Default Max CPC bid', 0.05);
      if (bidErr) return bidErr;
      const kwErr = validateRequired(form.keywordsText, 'At least one target keyword');
      if (kwErr) return kwErr;
    }

    if (step === 2) {
      const hErr = validateRequired(form.headline1, 'Primary headline');
      if (hErr) return hErr;
      const dErr = validateRequired(form.description1, 'Ad description');
      if (dErr) return dErr;
    }

    return '';
  };

  const handleNext = () => {
    const err = validateCurrentStep();
    if (err) {
      setError(err);
      return;
    }
    setError('');

    // Auto-populate sensible defaults when advancing forward if blank
    if (step === 0) {
      setForm((prev) => ({
        ...prev,
        adGroupName: prev.adGroupName.trim() || `${prev.name.trim()} — Ad Group 1`,
        defaultBid:
          prev.defaultBid ||
          (isManualBiddingSelected(prev.biddingStrategy) && prev.manualBidAmount
            ? prev.manualBidAmount
            : '1.50'),
        adFormat: TYPE_TO_AD_FORMAT[prev.type] || prev.adFormat,
      }));
    }

    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  const handleBack = () => {
    setError('');
    setStep((s) => Math.max(0, s - 1));
  };

  const toggleAudience = (audienceName) => {
    setForm((prev) => {
      const exists = prev.targetAudiences.includes(audienceName);
      return {
        ...prev,
        targetAudiences: exists
          ? prev.targetAudiences.filter((a) => a !== audienceName)
          : [...prev.targetAudiences, audienceName],
      };
    });
  };

  const toggleLocation = (loc) => {
    setForm((prev) => {
      const removing = prev.locations.includes(loc);
      const nextLocations = removing
        ? prev.locations.filter((l) => l !== loc)
        : [...prev.locations, loc];
      return {
        ...prev,
        locations: nextLocations,
        ...(loc === 'India' && removing ? { indiaState: '', indiaDistricts: [] } : {}),
      };
    });
  };

  const availableIndiaDistricts = useMemo(() => {
    if (!form.indiaState) return [];
    return INDIA_STATES_DISTRICTS[form.indiaState] || [];
  }, [form.indiaState]);

  const toggleIndiaDistrict = (district) => {
    setForm((prev) => ({
      ...prev,
      indiaDistricts: prev.indiaDistricts.includes(district)
        ? prev.indiaDistricts.filter((d) => d !== district)
        : [...prev.indiaDistricts, district],
    }));
  };

  const handleSelectBudgetType = (nextType) => {
    setForm((prev) => ({
      ...prev,
      budgetType: nextType,
    }));
  };

  const parsedKeywords = useMemo(() => {
    return form.keywordsText
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
  }, [form.keywordsText]);

  const parsedNegatives = useMemo(() => {
    return form.negativeKeywordsText
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
  }, [form.negativeKeywordsText]);

  const handlePublish = () => {
    const budgetVal = Number(form.budgetAmount) || 0;
    const manualBidVal = isManualBiddingSelected(form.biddingStrategy)
      ? Number(form.manualBidAmount) || 0
      : 0;

    const campaignPayload = {
      name: form.name.trim(),
      group: form.group,
      objective: form.objective,
      type: form.type,
      targetAudiences: form.targetAudiences,
      targetAudience: form.targetAudiences.join(', '),
      locations: form.locations,
      indiaState: form.locations.includes('India') ? form.indiaState : '',
      indiaDistricts: form.locations.includes('India') ? form.indiaDistricts : [],
      keywords: parsedKeywords,
      budgetType: form.budgetType,
      dailyBudget: form.budgetType === 'daily' ? budgetVal : 0,
      totalBudget: form.budgetType === 'total' ? budgetVal : 0,
      biddingStrategy: form.biddingStrategy,
      manualBidAmount: manualBidVal,
      status: 'Active',
      startDate: new Date().toISOString().slice(0, 10),
      endDate: '2027-01-31',
    };

    const adGroupPayload = {
      name: form.adGroupName.trim(),
      defaultBid: Number(form.defaultBid) || manualBidVal || 1.5,
      status: 'Active',
    };

    const keywordPayloads = parsedKeywords.map((kw) => ({
      keyword: kw,
      matchType: form.matchType,
      maxCpc: Number(form.defaultBid) || manualBidVal || 1.5,
    }));

    const adPayload = {
      type: form.adFormat,
      name: form.adName.trim() || `${form.adFormat} — ${form.headline1.trim().slice(0, 28)}`,
      headline1: form.headline1.trim(),
      headline2: form.headline2.trim(),
      description1: form.description1.trim(),
      displayUrl: form.displayUrl.trim() || 'your-domain.example.com',
      cta: form.cta,
    };

    // Simulation only starts AFTER clicking Publish Campaign
    const { campaign, simResult } = publishFullCampaign({
      editingId: editingCampaign?.id || null,
      campaignPayload,
      adGroupPayload,
      keywordPayloads,
      negativeKeywordPayloads: parsedNegatives,
      adPayload,
      startSimulation: true,
    });

    if (simResult && simResult.ran) {
      addToast(
        `Campaign "${campaign.name}" published! Live auction started: ${simResult.addedImpressions.toLocaleString()} impressions, ${simResult.addedClicks.toLocaleString()} clicks.`
      );
    } else {
      addToast(`Campaign "${campaign.name}" published and ready for simulation!`);
    }
    onClose();
  };

  const nextButtonLabel =
    step === 2 ? 'Review' : step === STEPS.length - 1 ? 'Publish Campaign' : 'Next';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="xl"
      title={editingCampaign ? 'Edit & Republish Campaign' : 'Create & Publish Campaign'}
      subtitle={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}
      footer={
        <div className="flex w-full items-center justify-between">
          <Button
            variant="secondary"
            onClick={step === 0 ? onClose : handleBack}
            icon={step > 0 ? ChevronLeft : undefined}
          >
            {step === 0 ? 'Cancel' : 'Back'}
          </Button>
          <div className="flex items-center gap-2">
            {step === STEPS.length - 1 ? (
              <Button icon={Rocket} onClick={handlePublish}>
                Publish Campaign
              </Button>
            ) : (
              <Button onClick={handleNext}>
                {nextButtonLabel}
                <ChevronRight className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      }
    >
      {/* Guided Stepper */}
      <div className="mb-6 flex items-center gap-2 overflow-x-auto pb-2">
        {STEPS.map((label, idx) => {
          const done = idx < step;
          const active = idx === step;
          return (
            <button
              key={label}
              type="button"
              onClick={() => idx <= step && setStep(idx)}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'bg-blue-600 text-white'
                  : done
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-pointer'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              {done ? <Check className="h-3.5 w-3.5" /> : <span>{idx + 1}.</span>}
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}

      {/* STEP 1: CAMPAIGN SETTINGS */}
      {step === 0 && (
        <div className="space-y-6">
          {/* Name & Group */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField
              label="Campaign Name"
              required
              hint="e.g. Q1 SaaS — Search Capture"
            >
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputClassName}
                placeholder="e.g. Winter Growth — Search Lead Gen"
              />
            </FormField>
            <FormField label="Campaign Group">
              <select
                value={form.group}
                onChange={(e) => setForm({ ...form, group: e.target.value })}
                className={inputClassName}
              >
                <option value="">Select campaign group (optional)</option>
                <option>Core Lead Gen</option>
                <option>Retargeting Funnel</option>
                <option>Brand &amp; Awareness</option>
                <option>E-Commerce Catalog</option>
              </select>
            </FormField>
          </div>

          {/* Objective */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Campaign Objective <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {OBJECTIVES.map((obj) => (
                <button
                  key={obj}
                  type="button"
                  onClick={() => setForm({ ...form, objective: obj })}
                  className={`rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all cursor-pointer ${
                    form.objective === obj
                      ? 'border-blue-600 bg-blue-50 text-blue-800 ring-2 ring-blue-600/15'
                      : 'border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {obj}
                </button>
              ))}
            </div>
          </div>

          {/* Campaign Type */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Campaign Type <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() =>
                    setForm({
                      ...form,
                      type: t,
                      adFormat: TYPE_TO_AD_FORMAT[t] || form.adFormat,
                    })
                  }
                  className={`rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all cursor-pointer ${
                    form.type === t
                      ? 'border-blue-600 bg-blue-50 text-blue-800 ring-2 ring-blue-600/15'
                      : 'border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Module 1: Target Audience (50 Google Categories + Multi-Select) */}
          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-800">
                  Target Audience Segments ({GOOGLE_AUDIENCE_CATEGORIES.length} Google Categories){' '}
                  <span className="text-rose-500">*</span>
                </label>
                <p className="text-[11px] text-slate-500">
                  Select multiple audience categories/interests to target in the auction.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-semibold text-blue-800">
                  {form.targetAudiences.length} selected
                </span>
                {form.targetAudiences.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, targetAudiences: [] })}
                    className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                  >
                    Clear all
                  </button>
                )}
              </div>
            </div>

            {form.targetAudiences.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {form.targetAudiences.map((aud) => (
                  <span
                    key={aud}
                    className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-800"
                  >
                    {aud}
                    <button
                      type="button"
                      onClick={() => toggleAudience(aud)}
                      className="text-blue-500 hover:text-blue-900 cursor-pointer"
                      aria-label={`Remove ${aud}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={audienceSearch}
                  onChange={(e) => setAudienceSearch(e.target.value)}
                  placeholder="Search 50 audience categories (e.g. SaaS, Apparel, Travel)..."
                  className={`${inputClassName} pl-8 py-1.5 text-xs`}
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {['All', 'In-Market', 'Affinity', 'Detailed Demographics'].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setAudienceFilter(cat)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                      audienceFilter === cat
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-52 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
              {filteredAudiences.map((aud) => {
                const checked = form.targetAudiences.includes(aud.name);
                return (
                  <label
                    key={aud.id}
                    className={`flex items-center justify-between px-3 py-2 cursor-pointer transition-colors ${
                      checked ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAudience(aud.name)}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600"
                      />
                      <span className="text-xs font-medium text-slate-800 truncate">
                        {aud.name}
                      </span>
                    </div>
                    <span className="ml-2 shrink-0 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                      {aud.category}
                    </span>
                  </label>
                );
              })}
              {filteredAudiences.length === 0 && (
                <div className="p-4 text-center text-xs text-slate-500">
                  No audience categories match &ldquo;{audienceSearch}&rdquo;.
                </div>
              )}
            </div>
          </div>

          {/* Locations */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Target Locations <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {LOCATION_OPTIONS.map((loc) => {
                const selected = form.locations.includes(loc);
                return (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => toggleLocation(loc)}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-all cursor-pointer ${
                      selected
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {selected ? '✓ ' : ''}
                    {loc}
                  </button>
                );
              })}
            </div>

            {form.locations.includes('India') && (
              <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50/70 p-4 space-y-3">
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    India — State &amp; District Targeting
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Select the State and District(s) within India where your ads should run.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <FormField label="State / Union Territory" required>
                    <select
                      value={form.indiaState}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          indiaState: e.target.value,
                          indiaDistricts: [],
                        })
                      }
                      className={`${inputClassName} bg-white`}
                    >
                      <option value="">-- Select State --</option>
                      {INDIA_STATES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </FormField>

                  <FormField label="District">
                    <select
                      value={
                        form.indiaDistricts.length === 1
                          ? form.indiaDistricts[0]
                          : form.indiaDistricts.length === 0
                          ? '__ALL__'
                          : '__MULTI__'
                      }
                      disabled={!form.indiaState}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__ALL__') {
                          setForm({ ...form, indiaDistricts: [] });
                        } else if (val !== '__MULTI__') {
                          setForm({ ...form, indiaDistricts: [val] });
                        }
                      }}
                      className={`${inputClassName} bg-white disabled:bg-slate-100`}
                    >
                      <option value="__ALL__">
                        {form.indiaState ? `All Districts in ${form.indiaState}` : '-- Select State First --'}
                      </option>
                      {form.indiaDistricts.length > 1 && (
                        <option value="__MULTI__">
                          {form.indiaDistricts.length} Districts Selected
                        </option>
                      )}
                      {availableIndiaDistricts.map((dist) => (
                        <option key={dist} value={dist}>
                          {dist}
                        </option>
                      ))}
                    </select>
                  </FormField>
                </div>

                {form.indiaState && availableIndiaDistricts.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-slate-600">
                        Quick multi-select districts ({form.indiaDistricts.length || 'All'} selected):
                      </span>
                      {form.indiaDistricts.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, indiaDistricts: [] })}
                          className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                        >
                          Use All Districts
                        </button>
                      )}
                    </div>
                    <div className="max-h-28 overflow-y-auto flex flex-wrap gap-1.5 rounded-lg border border-blue-100 bg-white p-2">
                      {availableIndiaDistricts.map((dist) => {
                        const picked = form.indiaDistricts.includes(dist);
                        return (
                          <button
                            key={dist}
                            type="button"
                            onClick={() => toggleIndiaDistrict(dist)}
                            className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                              picked
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {picked ? '✓ ' : ''}
                            {dist}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Module 2: Budget Settings (Single mutually exclusive choice: Daily Budget OR Total Budget) */}
          <div className="space-y-3 rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-800">
                  Budget Settings <span className="text-rose-500">*</span>
                </label>
                <p className="text-[11px] text-slate-500">
                  Choose either Daily Budget or Total Budget (only one can be active).
                </p>
              </div>
              {availableBalance > 0 && (
                <span className="text-[11px] font-medium text-blue-700">
                  Available Wallet: {formatCurrency(availableBalance, true)}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label
                className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition-all ${
                  form.budgetType === 'daily'
                    ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/15'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <input
                  type="radio"
                  name="budgetType"
                  checked={form.budgetType === 'daily'}
                  onChange={() => handleSelectBudgetType('daily')}
                  className="mt-0.5 text-blue-600"
                />
                <div>
                  <p className="text-xs font-semibold text-slate-900">Daily Budget</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Average virtual amount to spend per day.
                  </p>
                </div>
              </label>

              <label
                className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition-all ${
                  form.budgetType === 'total'
                    ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/15'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <input
                  type="radio"
                  name="budgetType"
                  checked={form.budgetType === 'total'}
                  onChange={() => handleSelectBudgetType('total')}
                  className="mt-0.5 text-blue-600"
                />
                <div>
                  <p className="text-xs font-semibold text-slate-900">Total Budget</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Maximum total virtual spend for the entire campaign.
                  </p>
                </div>
              </label>
            </div>

            <FormField
              label={
                form.budgetType === 'total'
                  ? 'Total Budget Amount (VUSD)'
                  : 'Daily Budget Amount (VUSD)'
              }
              required
            >
              <div className="relative max-w-xs">
                <DollarSign className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={form.budgetAmount}
                  onChange={(e) => setForm({ ...form, budgetAmount: e.target.value })}
                  className={`${inputClassName} pl-8`}
                  placeholder={form.budgetType === 'total' ? 'e.g. 1500' : 'e.g. 100'}
                />
              </div>
            </FormField>
          </div>

          {/* Module 3: Bidding Strategy + Manual Bid Amount Input */}
          <div className="space-y-3 rounded-xl border border-slate-200 p-4">
            <label className="block text-xs font-semibold text-slate-800">
              Bidding Strategy <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {BIDDING_OPTIONS.map((bid) => {
                const selected = form.biddingStrategy === bid;
                return (
                  <label
                    key={bid}
                    className={`flex items-center justify-between rounded-xl border p-3 cursor-pointer transition-all ${
                      selected
                        ? 'border-blue-600 bg-blue-50/60 ring-2 ring-blue-600/15'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <span className="text-xs font-semibold text-slate-900">{bid}</span>
                    <input
                      type="radio"
                      name="bidding"
                      checked={selected}
                      onChange={() => setForm({ ...form, biddingStrategy: bid })}
                      className="text-blue-600"
                    />
                  </label>
                );
              })}
            </div>

            {isManualBiddingSelected(form.biddingStrategy) && (
              <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50/70 p-3.5">
                <FormField
                  label="Manual Bid Amount (Max CPC in VUSD)"
                  required
                  hint="Enter the maximum virtual amount you are willing to pay per click in the live auction."
                >
                  <div className="relative max-w-xs">
                    <DollarSign className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="number"
                      min="0.05"
                      step="0.05"
                      value={form.manualBidAmount}
                      onChange={(e) =>
                        setForm({ ...form, manualBidAmount: e.target.value })
                      }
                      className={`${inputClassName} pl-8 bg-white`}
                      placeholder="e.g. 2.50"
                    />
                  </div>
                </FormField>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STEP 2: AD GROUP SETTINGS */}
      {step === 1 && (
        <div className="space-y-4">
          <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-3.5 text-xs text-blue-900">
            Configure the Ad Group, bid ceiling, and keyword targeting for{' '}
            <strong>{form.name}</strong>.
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Ad Group Name" required>
              <input
                type="text"
                value={form.adGroupName}
                onChange={(e) => setForm({ ...form, adGroupName: e.target.value })}
                className={inputClassName}
                placeholder="e.g. Workflow Automation Exact"
              />
            </FormField>

            <FormField
              label="Default Max CPC Bid (VUSD)"
              required
              hint="Used as the default keyword bid for this ad group."
            >
              <div className="relative">
                <DollarSign className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="number"
                  min="0.05"
                  step="0.05"
                  value={form.defaultBid}
                  onChange={(e) => setForm({ ...form, defaultBid: e.target.value })}
                  className={`${inputClassName} pl-8`}
                  placeholder="e.g. 2.00"
                />
              </div>
            </FormField>
          </div>

          <FormField label="Default Keyword Match Type">
            <select
              value={form.matchType}
              onChange={(e) => setForm({ ...form, matchType: e.target.value })}
              className={inputClassName}
            >
              <option value="Exact">Exact Match (Highest intent &amp; relevance)</option>
              <option value="Phrase">Phrase Match (Balanced reach &amp; intent)</option>
              <option value="Broad">Broad Match (Widest reach)</option>
            </select>
          </FormField>

          <FormField
            label="Target Keywords / Topics (comma-separated)"
            required
            hint="Enter 3–10 focused keywords aligned with your selected audiences for better Quality Score."
          >
            <textarea
              rows={3}
              value={form.keywordsText}
              onChange={(e) => setForm({ ...form, keywordsText: e.target.value })}
              className={inputClassName}
              placeholder="cloud workflow software, b2b automation tool, saas analytics platform"
            />
          </FormField>

          <FormField
            label="Negative Keywords (comma-separated, optional)"
            hint="Exclude irrelevant terms (e.g., free template, jobs) to protect CTR and Quality Score."
          >
            <input
              type="text"
              value={form.negativeKeywordsText}
              onChange={(e) => setForm({ ...form, negativeKeywordsText: e.target.value })}
              className={inputClassName}
              placeholder="free pdf, cracked, jobs hiring"
            />
          </FormField>
        </div>
      )}

      {/* STEP 3: ADS CREATION */}
      {step === 2 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="Ad Format">
                <select
                  value={form.adFormat}
                  onChange={(e) => setForm({ ...form, adFormat: e.target.value })}
                  className={inputClassName}
                >
                  {AD_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Ad Internal Name">
                <input
                  type="text"
                  value={form.adName}
                  onChange={(e) => setForm({ ...form, adName: e.target.value })}
                  className={inputClassName}
                  placeholder="e.g. Primary Search RSA v1"
                />
              </FormField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="Primary Headline" required>
                <input
                  type="text"
                  maxLength={50}
                  value={form.headline1}
                  onChange={(e) => setForm({ ...form, headline1: e.target.value })}
                  className={inputClassName}
                  placeholder="e.g. Automate B2B Workflows Fast"
                />
              </FormField>
              <FormField label="Secondary Headline">
                <input
                  type="text"
                  maxLength={50}
                  value={form.headline2}
                  onChange={(e) => setForm({ ...form, headline2: e.target.value })}
                  className={inputClassName}
                  placeholder="e.g. Start Your 14-Day Free Trial"
                />
              </FormField>
            </div>

            <FormField label="Ad Description" required>
              <textarea
                rows={3}
                maxLength={140}
                value={form.description1}
                onChange={(e) => setForm({ ...form, description1: e.target.value })}
                className={inputClassName}
                placeholder="Describe your value proposition, offer, and why users should click..."
              />
            </FormField>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="Display URL">
                <input
                  type="text"
                  value={form.displayUrl}
                  onChange={(e) => setForm({ ...form, displayUrl: e.target.value })}
                  className={inputClassName}
                  placeholder="example.com/solutions"
                />
              </FormField>
              <FormField label="Call to Action (CTA)">
                <select
                  value={form.cta}
                  onChange={(e) => setForm({ ...form, cta: e.target.value })}
                  className={inputClassName}
                >
                  <option>Learn More</option>
                  <option>Start Free Trial</option>
                  <option>Shop Now</option>
                  <option>Get Quote</option>
                  <option>Install App</option>
                  <option>Watch Full Demo</option>
                </select>
              </FormField>
            </div>
          </div>

          {/* Live Preview */}
          <div className="lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <p className="text-xs font-semibold text-slate-700">
                Live Ad Preview ({form.adFormat})
              </p>
              <div className="rounded-xl bg-white p-4 border border-slate-200 shadow-2xs space-y-1.5">
                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                  <span className="font-bold text-slate-900">Sponsored</span>
                  <span>•</span>
                  <span className="truncate">
                    {form.displayUrl || 'your-domain.example.com'}
                  </span>
                </div>
                <p className="text-sm font-semibold text-blue-700 leading-snug">
                  {form.headline1 || 'Primary Ad Headline'}
                  {form.headline2 ? ` | ${form.headline2}` : ''}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {form.description1 ||
                    'Your ad description copy will preview here as you type.'}
                </p>
                <div className="pt-2 flex items-center justify-between">
                  <span className="rounded-md bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700">
                    {form.cta}
                  </span>
                  <span className="text-[10px] text-slate-400">{form.adGroupName}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STEP 4: REVIEW & PUBLISH */}
      {step === 3 && (
        <div className="space-y-4">
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-950">
            Review every configuration below before publishing. Click <strong>Edit</strong> on any
            section to jump back and fix a mistake. The simulation will start only after you click{' '}
            <strong>Publish Campaign</strong>.
          </div>

          {/* Section 1: Campaign Settings Summary */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-900">1. Campaign Settings</h4>
              <Button
                size="sm"
                variant="secondary"
                icon={Pencil}
                onClick={() => {
                  setError('');
                  setStep(0);
                }}
              >
                Edit
              </Button>
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div>
                <dt className="text-slate-500">Campaign Name</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">{form.name}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Objective &amp; Type</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">
                  {form.objective} • {form.type}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">
                  {form.budgetType === 'total' ? 'Total Budget' : 'Daily Budget'}
                </dt>
                <dd className="font-semibold text-slate-900 mt-0.5">
                  {formatCurrency(form.budgetAmount)}{' '}
                  {form.budgetType === 'total' ? '(Total Budget)' : '/ day'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Bidding Strategy</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">
                  {form.biddingStrategy}
                  {isManualBiddingSelected(form.biddingStrategy) && form.manualBidAmount
                    ? ` — ${formatCurrency(form.manualBidAmount)} Max CPC`
                    : ''}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Target Locations</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">
                  {form.locations
                    .map((loc) => {
                      if (loc !== 'India' || !form.indiaState) return loc;
                      const distLabel =
                        form.indiaDistricts.length > 0
                          ? form.indiaDistricts.join(', ')
                          : 'All Districts';
                      return `India (${form.indiaState}: ${distLabel})`;
                    })
                    .join(' • ')}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Campaign Group</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">
                  {form.group || 'None'}
                </dd>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <dt className="text-slate-500 mb-1">
                  Target Audiences ({form.targetAudiences.length})
                </dt>
                <dd className="flex flex-wrap gap-1.5">
                  {form.targetAudiences.map((aud) => (
                    <span
                      key={aud}
                      className="rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-[11px] font-medium text-slate-800"
                    >
                      {aud}
                    </span>
                  ))}
                </dd>
              </div>
            </dl>
          </div>

          {/* Section 2: Ad Group & Keywords Summary */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-900">
                2. Ad Group &amp; Keywords
              </h4>
              <Button
                size="sm"
                variant="secondary"
                icon={Pencil}
                onClick={() => {
                  setError('');
                  setStep(1);
                }}
              >
                Edit
              </Button>
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <dt className="text-slate-500">Ad Group Name</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">{form.adGroupName}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Default Max CPC Bid</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">
                  {formatCurrency(form.defaultBid)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Match Type</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">{form.matchType}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-slate-500">Keywords ({parsedKeywords.length})</dt>
                <dd className="font-medium text-slate-800 mt-0.5">
                  {parsedKeywords.join(', ')}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Negative Keywords</dt>
                <dd className="font-medium text-slate-800 mt-0.5">
                  {parsedNegatives.length > 0 ? parsedNegatives.join(', ') : 'None'}
                </dd>
              </div>
            </dl>
          </div>

          {/* Section 3: Ad Creative Summary */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-900">3. Ad Creative</h4>
              <Button
                size="sm"
                variant="secondary"
                icon={Pencil}
                onClick={() => {
                  setError('');
                  setStep(2);
                }}
              >
                Edit
              </Button>
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-slate-500">Ad Format &amp; Name</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">
                  {form.adFormat} • {form.adName || 'Auto-named'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Display URL &amp; CTA</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">
                  {form.displayUrl || 'your-domain.example.com'} ({form.cta})
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-slate-500">Ad Copy</dt>
                <dd className="mt-1 rounded-lg border border-slate-200 bg-white p-3">
                  <p className="font-semibold text-blue-700">
                    {form.headline1}
                    {form.headline2 ? ` | ${form.headline2}` : ''}
                  </p>
                  <p className="text-slate-600 mt-1">{form.description1}</p>
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </Modal>
  );
}
