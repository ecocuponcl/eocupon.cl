// Keep the campaign closed unless an operator deliberately sets a finite cap.
export function trialCampaignLimit() {
  const raw = process.env.TRIAL_CAMPAIGN_LIMIT ?? ""
  if (process.env.TRIAL_REFERRAL_ENABLED !== "true" || !/^[1-9]\d{0,3}$/.test(raw)) return null
  return Number(raw)
}
