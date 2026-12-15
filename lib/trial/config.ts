// Keep the campaign closed unless an operator deliberately sets a finite cap.
export function trialCampaignLimit() {
  const raw = process.env.TRIAL_CAMPAIGN_LIMIT ?? ""
  if (process.env.TRIAL_REFERRAL_ENABLED !== "true" || !/^[1-9]\d{0,3}$/.test(raw)) return null
  if (process.env.TRIAL_PUBLIC_ENABLED !== "true" && !trialPilotRestricted()) return null
  return Number(raw)
}

// A closed delivery check never makes the promotion visible on public pages.
export function trialPilotRestricted() {
  return process.env.TRIAL_PUBLIC_ENABLED !== "true" && Boolean(process.env.TRIAL_PILOT_EMAIL?.trim())
}

export function trialAllowsEmail(email?: string | null) {
  if (!trialPilotRestricted()) return true
  return email?.trim().toLowerCase() === process.env.TRIAL_PILOT_EMAIL?.trim().toLowerCase()
}
